/**
 * Async Hook Queue
 *
 * Runs hooks flagged `async: true` in the background so they never block the
 * pipeline.
 *
 * - `enqueue` returns immediately and never throws. The hook handler is started
 *   from a microtask, never inline.
 * - Hooks start in FIFO order. At most `concurrency` hooks run at once (default 1).
 *   With the default of 1, hooks also finish in FIFO order.
 * - A hook that throws or rejects is logged and recorded. The queue keeps going
 *   (Requirement 7.5).
 * - `drain()` resolves once every hook queued before the call has finished.
 * - `shutdown()` stops accepting new hooks. Hooks already queued still run.
 *
 * Requirements: 7.5, 7.6
 *
 * @module skillforge-core/events/async_queue
 */
import { Logger } from "../utils/index.js";
/** Default number of hooks that may run at the same time. */
export const DEFAULT_ASYNC_QUEUE_CONCURRENCY = 1;
/** Default number of failure records kept in memory. */
export const DEFAULT_MAX_RECORDED_FAILURES = 100;
function describeError(err) {
    if (err instanceof Error) {
        return { message: err.message, name: err.name };
    }
    if (typeof err === "string") {
        return { message: err };
    }
    try {
        return { message: JSON.stringify(err) ?? String(err) };
    }
    catch {
        return { message: String(err) };
    }
}
function describeHook(hook) {
    return hook.name ? `"${hook.name}" (${hook.id})` : hook.id;
}
function assertPositiveInteger(value, label) {
    if (!Number.isInteger(value) || value < 1) {
        throw new RangeError(`${label} must be a positive integer, got ${String(value)}`);
    }
}
/**
 * In-memory background queue for async hooks. Implements {@link AsyncHookQueue}
 * so it can be passed to the `EventDispatcher` as `asyncQueue`.
 */
export class AsyncHookQueueImpl {
    concurrency;
    logger;
    maxRecordedFailures;
    waiting = [];
    /** Sequence numbers of items accepted but not finished (waiting or running). */
    unfinished = new Set();
    waiters = [];
    failureLog = [];
    seq = 0;
    runningCount = 0;
    completedCount = 0;
    failedCount = 0;
    rejectedCount = 0;
    closed = false;
    pumpScheduled = false;
    /** @throws RangeError if `concurrency` or `maxRecordedFailures` is not a positive integer. */
    constructor(options = {}) {
        this.concurrency = options.concurrency ?? DEFAULT_ASYNC_QUEUE_CONCURRENCY;
        this.maxRecordedFailures = options.maxRecordedFailures ?? DEFAULT_MAX_RECORDED_FAILURES;
        assertPositiveInteger(this.concurrency, "concurrency");
        assertPositiveInteger(this.maxRecordedFailures, "maxRecordedFailures");
        this.logger = options.logger ?? new Logger("AsyncHookQueue");
    }
    /**
     * Accept a hook for background execution. Returns immediately and never throws.
     * After `shutdown()` the hook is dropped and a warning is logged.
     */
    enqueue(hook, payload) {
        try {
            if (this.closed) {
                this.reject(`queue is shut down`, hook);
                return;
            }
            if (hook === null || typeof hook !== "object" || typeof hook.handler !== "function") {
                this.reject(`hook has no handler function`, hook);
                return;
            }
            const item = { seq: this.seq++, hook, payload };
            this.waiting.push(item);
            this.unfinished.add(item.seq);
            this.schedulePump();
        }
        catch (err) {
            // Defensive: enqueue must never throw into the dispatcher.
            this.rejectedCount++;
            this.safeLog("error", "Failed to enqueue async hook", err);
        }
    }
    /**
     * Resolve once every hook queued before this call has finished (succeeded or failed).
     * Hooks queued afterwards are not waited for. Never rejects.
     */
    drain() {
        if (this.unfinished.size === 0) {
            return Promise.resolve();
        }
        const upTo = this.seq - 1;
        return new Promise((resolve) => {
            this.waiters.push({ upTo, resolve });
        });
    }
    /** Number of hooks accepted but not yet started. */
    pending() {
        return this.waiting.length;
    }
    /** Number of hooks currently running. */
    running() {
        return this.runningCount;
    }
    /** Snapshot of the queue counters. */
    stats() {
        return {
            completed: this.completedCount,
            failed: this.failedCount,
            pending: this.waiting.length,
            running: this.runningCount,
            rejected: this.rejectedCount,
            shutdown: this.closed,
        };
    }
    /** The most recent hook failures, oldest first. Returns a copy. */
    failures() {
        return this.failureLog.map((f) => ({ ...f }));
    }
    /** True once `shutdown()` has been called. */
    isShutdown() {
        return this.closed;
    }
    /**
     * Stop accepting new hooks. Hooks already queued or running still finish.
     * The returned promise resolves once they have. Safe to call more than once.
     */
    shutdown() {
        this.closed = true;
        return this.drain();
    }
    reject(reason, hook) {
        this.rejectedCount++;
        const label = hook && typeof hook === "object" && typeof hook.id === "string" ? describeHook(hook) : "(invalid hook)";
        this.safeLog("warn", `Async hook ${label} not queued: ${reason}`);
    }
    schedulePump() {
        if (this.pumpScheduled) {
            return;
        }
        this.pumpScheduled = true;
        queueMicrotask(() => {
            this.pumpScheduled = false;
            this.pump();
        });
    }
    /** Start waiting items until the concurrency limit is reached. */
    pump() {
        while (this.runningCount < this.concurrency) {
            const item = this.waiting.shift();
            if (item === undefined) {
                return;
            }
            this.runningCount++;
            void this.execute(item);
        }
    }
    async execute(item) {
        const { hook, payload } = item;
        try {
            // Wrapping in an async call also converts a synchronous throw into a rejection.
            await (async () => hook.handler(payload))();
            this.completedCount++;
        }
        catch (err) {
            this.failedCount++;
            this.recordFailure(hook, payload, err);
        }
        finally {
            this.runningCount--;
            this.unfinished.delete(item.seq);
            this.notifyWaiters();
            this.pump();
        }
    }
    recordFailure(hook, payload, err) {
        const info = describeError(err);
        this.safeLog("error", `Async hook ${describeHook(hook)} failed for ${payload.event} (${payload.phase}): ${info.message}`, err);
        const record = {
            hookId: hook.id,
            event: payload.event,
            phase: payload.phase,
            message: info.message,
            failedAt: new Date().toISOString(),
        };
        if (hook.name !== undefined)
            record.hookName = hook.name;
        if (info.name !== undefined)
            record.errorName = info.name;
        this.failureLog.push(record);
        if (this.failureLog.length > this.maxRecordedFailures) {
            this.failureLog = this.failureLog.slice(this.failureLog.length - this.maxRecordedFailures);
        }
    }
    /** Resolve drain waiters whose items have all finished. */
    notifyWaiters() {
        if (this.waiters.length === 0) {
            return;
        }
        let oldest = Infinity;
        for (const seq of this.unfinished) {
            if (seq < oldest)
                oldest = seq;
        }
        for (let i = this.waiters.length - 1; i >= 0; i--) {
            const waiter = this.waiters[i];
            if (waiter !== undefined && waiter.upTo < oldest) {
                this.waiters.splice(i, 1);
                waiter.resolve();
            }
        }
    }
    /** Logging must not break the queue, even if the logger itself throws. */
    safeLog(level, message, data) {
        try {
            this.logger[level](message, data);
        }
        catch {
            // ignore
        }
    }
}
/** Create an {@link AsyncHookQueueImpl}. */
export function createAsyncHookQueue(options = {}) {
    return new AsyncHookQueueImpl(options);
}
//# sourceMappingURL=async_queue.js.map