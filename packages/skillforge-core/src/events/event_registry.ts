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
export const PHASE_NAMES: readonly PhaseName[] = ["synthesis", "pbt", "diagnostics", "compilation"];

/** Valid event types. */
export const PHASE_EVENT_TYPES: readonly PhaseEventType[] = ["phase:complete", "phase:failure"];

/** Data passed to a hook handler when its event fires. */
export interface PhaseEventPayload {
  phase: PhaseName;
  event: PhaseEventType;
  skillId?: string;
  result?: unknown;
  error?: { code?: string; message: string };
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
export class HookRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HookRegistrationError";
  }
}

interface Entry {
  hook: RegisteredHook;
  seq: number;
}

export class EventRegistry {
  private readonly entries = new Map<string, Entry>();
  private seq = 0;

  /**
   * Register a hook. Returns its id (generated when not supplied).
   * @throws HookRegistrationError if the definition is invalid or the id is taken.
   */
  register(hook: Omit<RegisteredHook, "id"> & { id?: string }): string {
    if (hook === null || typeof hook !== "object") {
      throw new HookRegistrationError("Invalid hook: expected an object");
    }
    if (typeof hook.handler !== "function") {
      throw new HookRegistrationError(
        `Invalid hook: handler must be a function, got ${describe(hook.handler)}`,
      );
    }
    if (!PHASE_EVENT_TYPES.includes(hook.event)) {
      throw new HookRegistrationError(
        `Invalid hook: event must be one of ${PHASE_EVENT_TYPES.join(", ")}, got ${describe(hook.event)}`,
      );
    }
    if (hook.phase !== "*" && !PHASE_NAMES.includes(hook.phase)) {
      throw new HookRegistrationError(
        `Invalid hook: phase must be "*" or one of ${PHASE_NAMES.join(", ")}, got ${describe(hook.phase)}`,
      );
    }
    if (typeof hook.async !== "boolean") {
      throw new HookRegistrationError(`Invalid hook: async must be a boolean, got ${describe(hook.async)}`);
    }
    if (typeof hook.priority !== "number" || !Number.isFinite(hook.priority)) {
      throw new HookRegistrationError(
        `Invalid hook: priority must be a finite number, got ${describe(hook.priority)}`,
      );
    }
    if (hook.name !== undefined && typeof hook.name !== "string") {
      throw new HookRegistrationError(`Invalid hook: name must be a string, got ${describe(hook.name)}`);
    }
    if (hook.id !== undefined && (typeof hook.id !== "string" || hook.id.length === 0)) {
      throw new HookRegistrationError(`Invalid hook: id must be a non-empty string, got ${describe(hook.id)}`);
    }

    const seq = this.seq++;
    const id = hook.id ?? this.generateId(seq);
    if (this.entries.has(id)) {
      throw new HookRegistrationError(`Hook id already registered: ${id}`);
    }

    const stored: RegisteredHook = {
      id,
      event: hook.event,
      phase: hook.phase,
      handler: hook.handler,
      async: hook.async,
      priority: hook.priority,
    };
    if (hook.name !== undefined) stored.name = hook.name;
    this.entries.set(id, { hook: stored, seq });
    return id;
  }

  /** Register a hook for `phase:complete`. */
  onPhaseComplete(
    phase: PhaseName | "*",
    handler: RegisteredHook["handler"],
    opts: HookOptions = {},
  ): string {
    return this.registerFor("phase:complete", phase, handler, opts);
  }

  /** Register a hook for `phase:failure`. */
  onPhaseFailure(
    phase: PhaseName | "*",
    handler: RegisteredHook["handler"],
    opts: HookOptions = {},
  ): string {
    return this.registerFor("phase:failure", phase, handler, opts);
  }

  /** Remove a hook. Returns true if it existed. */
  unregister(id: string): boolean {
    return this.entries.delete(id);
  }

  /**
   * Hooks for an event and phase, including `"*"` hooks, ordered by priority
   * (lowest first) then registration order.
   */
  getHooks(event: PhaseEventType, phase: PhaseName): RegisteredHook[] {
    return [...this.entries.values()]
      .filter((e) => e.hook.event === event && (e.hook.phase === phase || e.hook.phase === "*"))
      .sort((a, b) => a.hook.priority - b.hook.priority || a.seq - b.seq)
      .map((e) => e.hook);
  }

  /** Remove all hooks. */
  clear(): void {
    this.entries.clear();
  }

  /** Number of registered hooks. */
  size(): number {
    return this.entries.size;
  }

  private registerFor(
    event: PhaseEventType,
    phase: PhaseName | "*",
    handler: RegisteredHook["handler"],
    opts: HookOptions,
  ): string {
    const hook: Omit<RegisteredHook, "id"> & { id?: string } = {
      event,
      phase,
      handler,
      async: opts.async ?? false,
      priority: opts.priority ?? 0,
    };
    if (opts.id !== undefined) hook.id = opts.id;
    if (opts.name !== undefined) hook.name = opts.name;
    return this.register(hook);
  }

  private generateId(seq: number): string {
    let id = `hook-${seq + 1}`;
    while (this.entries.has(id)) id = `${id}_`;
    return id;
  }
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  return typeof value;
}
