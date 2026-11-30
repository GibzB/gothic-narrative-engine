/**
 * Tests for the Event Dispatcher.
 *
 * Covers completion and failure dispatch, ordering, failure isolation (7.5),
 * and handling of async hooks with and without a queue.
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { Logger, LogLevel } from "../utils/index.js";
import { EventRegistry } from "./event_registry.js";
import type { PhaseEventPayload, RegisteredHook } from "./event_registry.js";
import { EventDispatcher } from "./event_dispatcher.js";
import type { AsyncHookQueue } from "./event_dispatcher.js";

function quietLogger(): Logger {
  return new Logger("test", { level: LogLevel.NONE });
}

function setup(asyncQueue?: AsyncHookQueue) {
  const registry = new EventRegistry();
  const dispatcher = new EventDispatcher(
    registry,
    asyncQueue ? { logger: quietLogger(), asyncQueue } : { logger: quietLogger() }
  );
  return { registry, dispatcher };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

test("dispatchPhaseComplete - runs only phase:complete hooks for the phase", async () => {
  const { registry, dispatcher } = setup();
  const calls: string[] = [];
  registry.onPhaseComplete("synthesis", () => void calls.push("synthesis-complete"));
  registry.onPhaseComplete("pbt", () => void calls.push("pbt-complete"));
  registry.onPhaseFailure("synthesis", () => void calls.push("synthesis-failure"));
  registry.onPhaseComplete("*", () => void calls.push("any-complete"));

  const result = await dispatcher.dispatchPhaseComplete("synthesis", {
    skillId: "s1",
    result: { ok: true },
  });

  assert.equal(calls, ["synthesis-complete", "any-complete"]);
  assert.is(result.event, "phase:complete");
  assert.is(result.phase, "synthesis");
  assert.is(result.ran, 2);
  assert.is(result.failed, 0);
  assert.equal(result.payload.skillId, "s1");
  assert.equal(result.payload.result, { ok: true });
  assert.is(result.payload.error, undefined);
  assert.ok(!Number.isNaN(Date.parse(result.payload.timestamp)));
});

test("dispatchPhaseFailure - runs phase:failure hooks with the error in the payload", async () => {
  const { registry, dispatcher } = setup();
  const seen: PhaseEventPayload[] = [];
  registry.onPhaseFailure("pbt", (p) => void seen.push(p));
  registry.onPhaseComplete("pbt", () => void seen.push({} as PhaseEventPayload));

  const result = await dispatcher.dispatchPhaseFailure(
    "pbt",
    { code: "E_PBT", message: "property failed" },
    { skillId: "s2" }
  );

  assert.is(seen.length, 1);
  assert.is(seen[0]?.event, "phase:failure");
  assert.equal(seen[0]?.error, { code: "E_PBT", message: "property failed" });
  assert.is(seen[0]?.skillId, "s2");
  assert.is(result.ran, 1);
});

test("dispatchPhaseFailure - accepts Error and string errors", async () => {
  const { registry, dispatcher } = setup();
  const errors: Array<PhaseEventPayload["error"]> = [];
  registry.onPhaseFailure("*", (p) => void errors.push(p.error));

  await dispatcher.dispatchPhaseFailure("diagnostics", new Error("boom"));
  await dispatcher.dispatchPhaseFailure("diagnostics", "plain text");

  assert.equal(errors, [{ message: "boom" }, { message: "plain text" }]);
});

test("dispatch - runs hooks in registry order and awaits each one", async () => {
  const { registry, dispatcher } = setup();
  const log: string[] = [];
  registry.onPhaseComplete(
    "compilation",
    async () => {
      log.push("slow:start");
      await tick();
      log.push("slow:end");
    },
    { priority: 1 }
  );
  registry.onPhaseComplete("compilation", () => void log.push("fast"), { priority: 2 });
  registry.onPhaseComplete("compilation", () => void log.push("first"), { priority: 0 });

  const result = await dispatcher.dispatchPhaseComplete("compilation");

  assert.equal(log, ["first", "slow:start", "slow:end", "fast"]);
  assert.is(result.outcomes.length, 3);
  assert.ok(result.outcomes.every((o) => o.status === "ran"));
});

test("dispatch - a throwing hook is recorded and the remaining hooks still run", async () => {
  const { registry, dispatcher } = setup();
  const calls: string[] = [];
  registry.onPhaseComplete("synthesis", () => void calls.push("a"), { name: "a" });
  const badId = registry.onPhaseComplete(
    "synthesis",
    () => {
      throw new Error("sync failure");
    },
    { name: "bad-sync" }
  );
  registry.onPhaseComplete(
    "synthesis",
    async () => {
      await tick();
      throw new Error("async failure");
    },
    { name: "bad-async" }
  );
  registry.onPhaseComplete("synthesis", () => void calls.push("d"), { name: "d" });

  const result = await dispatcher.dispatchPhaseComplete("synthesis");

  assert.equal(calls, ["a", "d"]);
  assert.equal(
    result.outcomes.map((o) => o.status),
    ["ran", "failed", "failed", "ran"]
  );
  assert.is(result.ran, 2);
  assert.is(result.failed, 2);
  const bad = result.outcomes[1];
  assert.is(bad?.hookId, badId);
  assert.is(bad?.hookName, "bad-sync");
  assert.is(bad?.error?.message, "sync failure");
  assert.is(result.outcomes[2]?.error?.message, "async failure");
});

test("dispatch - non-Error throws are recorded as failures", async () => {
  const { registry, dispatcher } = setup();
  registry.onPhaseComplete("pbt", () => {
    throw "just a string";
  });

  const result = await dispatcher.dispatchPhaseComplete("pbt");

  assert.is(result.failed, 1);
  assert.is(result.outcomes[0]?.error?.message, "just a string");
});

test("dispatch - failing hooks are logged through the Logger", async () => {
  const writes: string[] = [];
  const stream = { write: (s: string) => (writes.push(s), true) } as unknown as NodeJS.WriteStream;
  const registry = new EventRegistry();
  const logger = new Logger("dispatcher-test", {
    level: LogLevel.ERROR,
    colors: false,
    outputStream: stream,
  });
  const dispatcher = new EventDispatcher(registry, { logger });
  registry.onPhaseComplete(
    "synthesis",
    () => {
      throw new Error("logged failure");
    },
    { name: "noisy" }
  );

  await dispatcher.dispatchPhaseComplete("synthesis");

  assert.is(writes.length, 1);
  assert.match(writes[0] ?? "", /noisy/);
  assert.match(writes[0] ?? "", /logged failure/);
});

test("dispatch - with no matching hooks returns an empty result", async () => {
  const { dispatcher } = setup();

  const result = await dispatcher.dispatchPhaseComplete("diagnostics");

  assert.equal(result.outcomes, []);
  assert.is(result.ran + result.failed + result.queued + result.skipped, 0);
});

test("dispatch - async hooks are queued, not run inline", async () => {
  const queued: Array<{ hook: RegisteredHook; payload: PhaseEventPayload }> = [];
  const { registry, dispatcher } = setup({
    enqueue: (hook, payload) => void queued.push({ hook, payload }),
  });
  const calls: string[] = [];
  registry.onPhaseComplete("synthesis", () => void calls.push("sync-1"), { priority: 0 });
  const asyncId = registry.onPhaseComplete("synthesis", () => void calls.push("async"), {
    async: true,
    priority: 1,
  });
  registry.onPhaseComplete("synthesis", () => void calls.push("sync-2"), { priority: 2 });

  const result = await dispatcher.dispatchPhaseComplete("synthesis", { skillId: "s3" });

  assert.equal(calls, ["sync-1", "sync-2"]);
  assert.equal(
    result.outcomes.map((o) => o.status),
    ["ran", "queued", "ran"]
  );
  assert.is(result.queued, 1);
  assert.is(queued.length, 1);
  assert.is(queued[0]?.hook.id, asyncId);
  assert.is(queued[0]?.payload, result.payload);
});

test("dispatch - async hooks are reported as skipped_no_queue without a queue", async () => {
  const { registry, dispatcher } = setup();
  const calls: string[] = [];
  registry.onPhaseFailure("pbt", () => void calls.push("async"), { async: true });
  registry.onPhaseFailure("pbt", () => void calls.push("sync"));

  const result = await dispatcher.dispatchPhaseFailure("pbt", "bad");

  assert.equal(calls, ["sync"]);
  assert.equal(
    result.outcomes.map((o) => o.status),
    ["skipped_no_queue", "ran"]
  );
  assert.is(result.skipped, 1);
});

test("dispatch - a queue that throws is recorded as a failure and dispatch continues", async () => {
  const { registry, dispatcher } = setup({
    enqueue: () => {
      throw new Error("queue full");
    },
  });
  const calls: string[] = [];
  registry.onPhaseComplete("synthesis", () => void calls.push("async"), { async: true });
  registry.onPhaseComplete("synthesis", () => void calls.push("sync"));

  const result = await dispatcher.dispatchPhaseComplete("synthesis");

  assert.equal(calls, ["sync"]);
  assert.equal(
    result.outcomes.map((o) => o.status),
    ["failed", "ran"]
  );
  assert.is(result.outcomes[0]?.error?.message, "queue full");
});

test("dispatch - accepts a prebuilt payload", async () => {
  const { registry, dispatcher } = setup();
  const seen: PhaseEventPayload[] = [];
  registry.onPhaseComplete("compilation", (p) => void seen.push(p));
  const payload: PhaseEventPayload = {
    phase: "compilation",
    event: "phase:complete",
    timestamp: "2025-01-01T00:00:00.000Z",
  };

  await dispatcher.dispatch(payload);

  assert.is(seen[0], payload);
});

test.run();
