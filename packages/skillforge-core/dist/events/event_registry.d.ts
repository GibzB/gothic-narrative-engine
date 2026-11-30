/**
 * Event Registry
 *
 * Stores hook definitions registered for pipeline phase events. A hook is
 * registered for one event type (`phase:complete` or `phase:failure`) and one
 * phase (or `"*"` for any phase). The registry only stores and looks up hooks.
 * Running them is the job of the event dispatcher.
 *
 * **Validates: Requirements 7.3**
 */
/** Pipeline phases that emit events. */
export type PhaseName = "synthesis" | "pbt" | "diagnostics" | "compilation";
/** Events a hook can subscribe to. */
export type PhaseEventType = "phase:complete" | "phase:failure";
/** Valid phase names, in pipeline order. */
export declare const PHASE_NAMES: readonly PhaseName[];
/** Valid event types. */
export declare const PHASE_EVENT_TYPES: readonly PhaseEventType[];
/** Data passed to a hook handler when its event fires. */
export interface PhaseEventPayload {
    phase: PhaseName;
    event: PhaseEventType;
    skillId?: string;
    result?: unknown;
    error?: {
        code?: string;
        message: string;
    };
    /** ISO 8601 timestamp. */
    timestamp: string;
}
/** A hook stored in the registry. */
export interface RegisteredHook {
    id: string;
    event: PhaseEventType;
    /** Phase the hook listens to. `"*"` matches any phase. */
    phase: PhaseName | "*";
    handler: (payload: PhaseEventPayload) => void | Promise<void>;
    /** When true, the dispatcher queues the hook for background execution. */
    async: boolean;
    /** Lower runs first. Ties keep registration order. */
    priority: number;
    name?: string;
}
/** Options accepted by the `onPhaseComplete` and `onPhaseFailure` helpers. */
export interface HookOptions {
    id?: string;
    async?: boolean;
    priority?: number;
    name?: string;
}
/** Thrown when a hook definition is invalid or its id is already in use. */
export declare class HookRegistrationError extends Error {
    constructor(message: string);
}
export declare class EventRegistry {
    private readonly entries;
    private seq;
    /**
     * Register a hook. Returns its id (generated when not supplied).
     * @throws HookRegistrationError if the definition is invalid or the id is taken.
     */
    register(hook: Omit<RegisteredHook, "id"> & {
        id?: string;
    }): string;
    /** Register a hook for `phase:complete`. */
    onPhaseComplete(phase: PhaseName | "*", handler: RegisteredHook["handler"], opts?: HookOptions): string;
    /** Register a hook for `phase:failure`. */
    onPhaseFailure(phase: PhaseName | "*", handler: RegisteredHook["handler"], opts?: HookOptions): string;
    /** Remove a hook. Returns true if it existed. */
    unregister(id: string): boolean;
    /**
     * Hooks for an event and phase, including `"*"` hooks, ordered by priority
     * (lowest first) then registration order.
     */
    getHooks(event: PhaseEventType, phase: PhaseName): RegisteredHook[];
    /** Remove all hooks. */
    clear(): void;
    /** Number of registered hooks. */
    size(): number;
    private registerFor;
    private generateId;
}
//# sourceMappingURL=event_registry.d.ts.map