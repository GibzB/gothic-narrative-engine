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
import type {
  EventRegistry,
  PhaseEventPayload,
  PhaseEventType,
  PhaseName,
  RegisteredHook,
} from "./event_registry.js";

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
export type PhaseFailureError = Error | string | { code?: string; message: string };

/** Constructor options for {@link EventDispatcher}. */
export interface EventDispatcherOptions {
  /** Receives hooks flagged `async: true`. */
  asyncQueue?: AsyncHookQueue;
  /** Logger used to report failing hooks. Defaults to a `Logger("EventDispatcher")`. */
  logger?: Logger;
}

function describeError(err: unknown): HookFailure {
  if (err instanceof Error) {
    return { message: err.message, name: err.name };
  }
  if (typeof err === "string") {
    return { message: err };
  }
  try {
    return { message: JSON.stringify(err) ?? String(err) };
  } catch {
    return { message: String(err) };
  }
}

function normalizeFailureError(error: PhaseFailureError): { code?: string; message: string } {
  if (typeof error === "string") {
    return { message: error };
  }
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code;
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
  private readonly registry: EventRegistry;
  private readonly asyncQueue: AsyncHookQueue | undefined;
  private readonly logger: Logger;

  constructor(registry: EventRegistry, options: EventDispatcherOptions = {}) {
    this.registry = registry;
    this.asyncQueue = options.asyncQueue;
    this.logger = options.logger ?? new Logger("EventDispatcher");
  }

  /** Trigger `phase:complete` hooks for a phase that finished successfully. */
  async dispatchPhaseComplete(
    phase: PhaseName,
    details: PhaseEventDetails = {}
  ): Promise<DispatchResult> {
    return this.dispatch(this.buildPayload("phase:complete", phase, details));
  }

  /** Trigger `phase:failure` hooks for a phase that failed. */
  async dispatchPhaseFailure(
    phase: PhaseName,
    error: PhaseFailureError,
    details: PhaseEventDetails = {}
  ): Promise<DispatchResult> {
    const payload = this.buildPayload("phase:failure", phase, details);
    payload.error = normalizeFailureError(error);
    return this.dispatch(payload);
  }

  /**
   * Run every hook registered for `payload.event` and `payload.phase`.
   * Never rejects because of a hook.
   */
  async dispatch(payload: PhaseEventPayload): Promise<DispatchResult> {
    const outcomes: HookOutcome[] = [];

    let hooks: RegisteredHook[];
    try {
      hooks = this.registry.getHooks(payload.event, payload.phase);
    } catch (err) {
      this.logger.error(
        `Could not look up hooks for ${payload.event} (${payload.phase})`,
        describeError(err)
      );
      hooks = [];
    }

    for (const hook of hooks) {
      outcomes.push(
        hook.async ? this.queueHook(hook, payload) : await this.runHook(hook, payload)
      );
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

  private buildPayload(
    event: PhaseEventType,
    phase: PhaseName,
    details: PhaseEventDetails
  ): PhaseEventPayload {
    const payload: PhaseEventPayload = {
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

  private async runHook(hook: RegisteredHook, payload: PhaseEventPayload): Promise<HookOutcome> {
    const started = Date.now();
    try {
      await hook.handler(payload);
      return { ...identify(hook), status: "ran", durationMs: Date.now() - started };
    } catch (err) {
      return this.recordFailure(hook, payload, err, Date.now() - started);
    }
  }

  private queueHook(hook: RegisteredHook, payload: PhaseEventPayload): HookOutcome {
    if (!this.asyncQueue) {
      this.logger.warn(
        `Async hook ${describeHook(hook)} skipped for ${payload.event} (${payload.phase}): no async queue configured`
      );
      return { ...identify(hook), status: "skipped_no_queue" };
    }
    try {
      this.asyncQueue.enqueue(hook, payload);
      return { ...identify(hook), status: "queued" };
    } catch (err) {
      return this.recordFailure(hook, payload, err);
    }
  }

  private recordFailure(
    hook: RegisteredHook,
    payload: PhaseEventPayload,
    err: unknown,
    durationMs?: number
  ): HookOutcome {
    const error = describeError(err);
    this.logger.error(
      `Hook ${describeHook(hook)} failed for ${payload.event} (${payload.phase}): ${error.message}`,
      err
    );
    const outcome: HookOutcome = { ...identify(hook), status: "failed", error };
    if (durationMs !== undefined) {
      outcome.durationMs = durationMs;
    }
    return outcome;
  }
}

function identify(hook: RegisteredHook): Pick<HookOutcome, "hookId" | "hookName"> {
  return hook.name === undefined
    ? { hookId: hook.id }
    : { hookId: hook.id, hookName: hook.name };
}

function describeHook(hook: RegisteredHook): string {
  return hook.name ? `"${hook.name}" (${hook.id})` : hook.id;
}

function count(outcomes: HookOutcome[], status: HookOutcomeStatus): number {
  return outcomes.filter((o) => o.status === status).length;
}
