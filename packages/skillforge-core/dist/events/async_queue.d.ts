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
import type { AsyncHookQueue } from "./event_dispatcher.js";
import type { PhaseEventPayload, RegisteredHook } from "./event_registry.js";
/** Default number of hooks that may run at the same time. */
export declare const DEFAULT_ASYNC_QUEUE_CONCURRENCY = 1;
/** Default number of failure records kept in memory. */
export declare const DEFAULT_MAX_RECORDED_FAILURES = 100;
/** Constructor options for {@link AsyncHookQueueImpl}. */
export interface AsyncHookQueueOptions {
    /** Maximum hooks running at once. Positive integer. Defaults to 1. */
    concurrency?: number;
    /** Logger used to report failing hooks. Defaults to a `Logger("AsyncHookQueue")`. */
    logger?: Logger;
    /** Maximum failure records kept, oldest dropped first. Defaults to 100. */
    maxRecordedFailures?: number;
}
/** A hook failure recorded by the queue. */
export interface AsyncHookFailure {
    hookId: string;
    hookName?: string;
    event: PhaseEventPayload["event"];
    phase: PhaseEventPayload["phase"];
    message: string;
    errorName?: string;
    /** ISO 8601 timestamp of when the failure was recorded. */
    failedAt: string;
}
/** Snapshot of the queue counters. */
export interface AsyncHookQueueStats {
    /** Hooks that finished without error. */
    completed: number;
    /** Hooks that threw or rejected. */
    failed: number;
    /** Hooks accepted but not yet started. */
    pending: number;
    /** Hooks currently running. */
    running: number;
    /** Hooks refused because the queue was shut down or the input was invalid. */
    rejected: number;
    /** True once `shutdown()` has been called. */
    shutdown: boolean;
}
/**
 * In-memory background queue for async hooks. Implements {@link AsyncHookQueue}
 * so it can be passed to the `EventDispatcher` as `asyncQueue`.
 */
export declare class AsyncHookQueueImpl implements AsyncHookQueue {
    private readonly concurrency;
    private readonly logger;
    private readonly maxRecordedFailures;
    private readonly waiting;
    /** Sequence numbers of items accepted but not finished (waiting or running). */
    private readonly unfinished;
    private readonly waiters;
    private failureLog;
    private seq;
    private runningCount;
    private completedCount;
    private failedCount;
    private rejectedCount;
    private closed;
    private pumpScheduled;
    /** @throws RangeError if `concurrency` or `maxRecordedFailures` is not a positive integer. */
    constructor(options?: AsyncHookQueueOptions);
    /**
     * Accept a hook for background execution. Returns immediately and never throws.
     * After `shutdown()` the hook is dropped and a warning is logged.
     */
    enqueue(hook: RegisteredHook, payload: PhaseEventPayload): void;
    /**
     * Resolve once every hook queued before this call has finished (succeeded or failed).
     * Hooks queued afterwards are not waited for. Never rejects.
     */
    drain(): Promise<void>;
    /** Number of hooks accepted but not yet started. */
    pending(): number;
    /** Number of hooks currently running. */
    running(): number;
    /** Snapshot of the queue counters. */
    stats(): AsyncHookQueueStats;
    /** The most recent hook failures, oldest first. Returns a copy. */
    failures(): AsyncHookFailure[];
    /** True once `shutdown()` has been called. */
    isShutdown(): boolean;
    /**
     * Stop accepting new hooks. Hooks already queued or running still finish.
     * The returned promise resolves once they have. Safe to call more than once.
     */
    shutdown(): Promise<void>;
    private reject;
    private schedulePump;
    /** Start waiting items until the concurrency limit is reached. */
    private pump;
    private execute;
    private recordFailure;
    /** Resolve drain waiters whose items have all finished. */
    private notifyWaiters;
    /** Logging must not break the queue, even if the logger itself throws. */
    private safeLog;
}
/** Create an {@link AsyncHookQueueImpl}. */
export declare function createAsyncHookQueue(options?: AsyncHookQueueOptions): AsyncHookQueueImpl;
//# sourceMappingURL=async_queue.d.ts.map