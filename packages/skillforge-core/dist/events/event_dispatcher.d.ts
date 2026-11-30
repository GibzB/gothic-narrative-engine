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
import type { EventRegistry, PhaseEventPayload, PhaseEventType, PhaseName, RegisteredHook } from "./event_registry.js";
/**
 * Queue that executes hooks flagged `async: true` outside the dispatch call.
 * Implemented by the async hook queue (task 2.8.3).
 */
export interface AsyncHookQueue {
    /** Accept a hook for later execution. Must not run the hook inline. */
    enqueue(hook: RegisteredHook, payload: PhaseEventPayload): void;
}
/** What happened to a single hook during a dispatch. */
export type HookOutcomeStatus = "ran" | "failed" | "queued" | "skipped_no_queue";
/** Error information captured from a failing hook. */
export interface HookFailure {
    message: string;
    name?: string;
}
/** Outcome of one hook in a dispatch. */
export interface HookOutcome {
    hookId: string;
    hookName?: string;
    status: HookOutcomeStatus;
    /** Present when `status` is `failed`. */
    error?: HookFailure;
    /** Wall-clock time spent in the hook handler. Only set for hooks run inline. */
    durationMs?: number;
}
/** Result of dispatching one event. */
export interface DispatchResult {
    event: PhaseEventType;
    phase: PhaseName;
    payload: PhaseEventPayload;
    /** One entry per matching hook, in registry order. */
    outcomes: HookOutcome[];
    ran: number;
    failed: number;
    queued: number;
    skipped: number;
}
/** Optional details attached to a phase event. */
export interface PhaseEventDetails {
    skillId?: string;
    result?: unknown;
}
/** Error accepted by {@link EventDispatcher.dispatchPhaseFailure}. */
export type PhaseFailureError = Error | string | {
    code?: string;
    message: string;
};
/** Constructor options for {@link EventDispatcher}. */
export interface EventDispatcherOptions {
    /** Receives hooks flagged `async: true`. */
    asyncQueue?: AsyncHookQueue;
    /** Logger used to report failing hooks. Defaults to a `Logger("EventDispatcher")`. */
    logger?: Logger;
}
/**
 * Dispatches phase events to the hooks held by an {@link EventRegistry}.
 */
export declare class EventDispatcher {
    private readonly registry;
    private readonly asyncQueue;
    private readonly logger;
    constructor(registry: EventRegistry, options?: EventDispatcherOptions);
    /** Trigger `phase:complete` hooks for a phase that finished successfully. */
    dispatchPhaseComplete(phase: PhaseName, details?: PhaseEventDetails): Promise<DispatchResult>;
    /** Trigger `phase:failure` hooks for a phase that failed. */
    dispatchPhaseFailure(phase: PhaseName, error: PhaseFailureError, details?: PhaseEventDetails): Promise<DispatchResult>;
    /**
     * Run every hook registered for `payload.event` and `payload.phase`.
     * Never rejects because of a hook.
     */
    dispatch(payload: PhaseEventPayload): Promise<DispatchResult>;
    private buildPayload;
    private runHook;
    private queueHook;
    private recordFailure;
}
//# sourceMappingURL=event_dispatcher.d.ts.map