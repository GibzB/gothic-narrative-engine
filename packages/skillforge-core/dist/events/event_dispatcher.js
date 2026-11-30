/**
 * Event Dispatcher
 *
 * Triggers registered hooks when a pipeline phase completes or fails.
 *
 * - Hooks are looked up in the {@link EventRegistry}, which returns them already ordered.
 * - Synchronous hooks run one after another, in registry order, and each is awaited.
 * - Hooks flagged `async: true` are not run inline. They are handed to an optional
 *   {@link AsyncHookQueue}. Without a queue they are reported as `skipped_no_queue`.
 * - A hook that throws or rejects is logged and recorded in the result. The remaining
 *   hooks still run (Requirement 7.5). `dispatch` never throws because of a hook.
 *
 * Requirements: 7.1, 7.2, 7.4, 7.5
 *
 * @module skillforge-core/events/event_dispatcher
 */
import { Logger } from "../utils/index.js";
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
function normalizeFailureError(error) {
    if (typeof error === "string") {
        return { message: error };
    }
    if (error instanceof Error) {
        const code = error.code;
        return typeof code === "string"
            ? { code, message: error.message }
            : { message: error.message };
    }
    return error.code === undefined
        ? { message: error.message }
        : { code: error.code, message: error.message };
}
/**
 * Dispatches phase events to the hooks held by an {@link EventRegistry}.
 */
export class EventDispatcher {
    registry;
    asyncQueue;
    logger;
    constructor(registry, options = {}) {
        this.registry = registry;
        this.asyncQueue = options.asyncQueue;
        this.logger = options.logger ?? new Logger("EventDispatcher");
    }
    /** Trigger `phase:complete` hooks for a phase that finished successfully. */
    async dispatchPhaseComplete(phase, details = {}) {
        return this.dispatch(this.buildPayload("phase:complete", phase, details));
    }
    /** Trigger `phase:failure` hooks for a phase that failed. */
    async dispatchPhaseFailure(phase, error, details = {}) {
        const payload = this.buildPayload("phase:failure", phase, details);
        payload.error = normalizeFailureError(error);
        return this.dispatch(payload);
    }
    /**
     * Run every hook registered for `payload.event` and `payload.phase`.
     * Never rejects because of a hook.
     */
    async dispatch(payload) {
        const outcomes = [];
        let hooks;
        try {
            hooks = this.registry.getHooks(payload.event, payload.phase);
        }
        catch (err) {
            this.logger.error(`Could not look up hooks for ${payload.event} (${payload.phase})`, describeError(err));
            hooks = [];
        }
        for (const hook of hooks) {
            outcomes.push(hook.async ? this.queueHook(hook, payload) : await this.runHook(hook, payload));
        }
        return {
            event: payload.event,
            phase: payload.phase,
            payload,
            outcomes,
            ran: count(outcomes, "ran"),
            failed: count(outcomes, "failed"),
            queued: count(outcomes, "queued"),
            skipped: count(outcomes, "skipped_no_queue"),
        };
    }
    buildPayload(event, phase, details) {
        const payload = {
            phase,
            event,
            timestamp: new Date().toISOString(),
        };
        if (details.skillId !== undefined) {
            payload.skillId = details.skillId;
        }
        if (details.result !== undefined) {
            payload.result = details.result;
        }
        return payload;
    }
    async runHook(hook, payload) {
        const started = Date.now();
        try {
            await hook.handler(payload);
            return { ...identify(hook), status: "ran", durationMs: Date.now() - started };
        }
        catch (err) {
            return this.recordFailure(hook, payload, err, Date.now() - started);
        }
    }
    queueHook(hook, payload) {
        if (!this.asyncQueue) {
            this.logger.warn(`Async hook ${describeHook(hook)} skipped for ${payload.event} (${payload.phase}): no async queue configured`);
            return { ...identify(hook), status: "skipped_no_queue" };
        }
        try {
            this.asyncQueue.enqueue(hook, payload);
            return { ...identify(hook), status: "queued" };
        }
        catch (err) {
            return this.recordFailure(hook, payload, err);
        }
    }
    recordFailure(hook, payload, err, durationMs) {
        const error = describeError(err);
        this.logger.error(`Hook ${describeHook(hook)} failed for ${payload.event} (${payload.phase}): ${error.message}`, err);
        const outcome = { ...identify(hook), status: "failed", error };
        if (durationMs !== undefined) {
            outcome.durationMs = durationMs;
        }
        return outcome;
    }
}
function identify(hook) {
    return hook.name === undefined
        ? { hookId: hook.id }
        : { hookId: hook.id, hookName: hook.name };
}
function describeHook(hook) {
    return hook.name ? `"${hook.name}" (${hook.id})` : hook.id;
}
function count(outcomes, status) {
    return outcomes.filter((o) => o.status === status).length;
}
//# sourceMappingURL=event_dispatcher.js.map