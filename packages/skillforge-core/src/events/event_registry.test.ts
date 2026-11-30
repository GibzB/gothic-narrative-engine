/**
 * Tests for the Event Registry.
 *
 * **Validates: Requirements 7.3**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import {
  EventRegistry,
  HookRegistrationError,
  PHASE_NAMES,
  type PhaseEventType,
  type PhaseName,
  type RegisteredHook,
} from "./event_registry.js";

const noop = (): void => {};

function base(over: Partial<RegisteredHook> = {}): Omit<RegisteredHook, "id"> {
  return { event: "phase:complete", phase: "synthesis", handler: noop, async: false, priority: 0, ...over };
}

test("registers a phase completion hook and returns its id", () => {
  const r = new EventRegistry();
  const id = r.onPhaseComplete("synthesis", noop);
  assert.is(r.size(), 1);
  const hooks = r.getHooks("phase:complete", "synthesis");
  assert.is(hooks.length, 1);
  assert.is(hooks[0]?.id, id);
  assert.is(hooks[0]?.event, "phase:complete");
  assert.is(hooks[0]?.async, false);
  assert.is(hooks[0]?.priority, 0);
});

test("registers a phase failure hook, separate from completion hooks", () => {
  const r = new EventRegistry();
  r.onPhaseComplete("pbt", noop);
  const failId = r.onPhaseFailure("pbt", noop, { name: "alert", async: true });
  const fails = r.getHooks("phase:failure", "pbt");
  assert.is(fails.length, 1);
  assert.is(fails[0]?.id, failId);
  assert.is(fails[0]?.name, "alert");
  assert.is(fails[0]?.async, true);
  assert.is(r.getHooks("phase:complete", "pbt").length, 1);
});

test("hooks only match their own phase, and '*' matches every phase", () => {
  const r = new EventRegistry();
  const a = r.onPhaseComplete("synthesis", noop);
  const any = r.onPhaseComplete("*", noop);
  assert.equal(r.getHooks("phase:complete", "synthesis").map((h) => h.id), [a, any]);
  assert.equal(r.getHooks("phase:complete", "compilation").map((h) => h.id), [any]);
});

test("orders by priority, then registration order", () => {
  const r = new EventRegistry();
  const late = r.onPhaseComplete("pbt", noop, { priority: 10 });
  const first = r.onPhaseComplete("*", noop, { priority: -1 });
  const tie1 = r.onPhaseComplete("pbt", noop, { priority: 5 });
  const tie2 = r.onPhaseComplete("*", noop, { priority: 5 });
  assert.equal(r.getHooks("phase:complete", "pbt").map((h) => h.id), [first, tie1, tie2, late]);
});

test("uses a supplied id and rejects duplicates", () => {
  const r = new EventRegistry();
  assert.is(r.register(base({}) as never), r.getHooks("phase:complete", "synthesis")[0]?.id);
  assert.is(r.register({ ...base(), id: "mine" }), "mine");
  assert.throws(() => r.register({ ...base(), id: "mine" }), /already registered: mine/);
  assert.is(r.size(), 2);
});

test("generated ids never collide with supplied ids", () => {
  const r = new EventRegistry();
  r.register({ ...base(), id: "hook-1" });
  const id = r.register(base());
  assert.is.not(id, "hook-1");
  assert.is(r.size(), 2);
});

test("unregister removes a hook and reports whether it existed", () => {
  const r = new EventRegistry();
  const id = r.onPhaseFailure("*", noop);
  assert.is(r.unregister(id), true);
  assert.is(r.unregister(id), false);
  assert.is(r.size(), 0);
  assert.equal(r.getHooks("phase:failure", "synthesis"), []);
});

test("clear removes everything", () => {
  const r = new EventRegistry();
  r.onPhaseComplete("pbt", noop);
  r.onPhaseFailure("pbt", noop);
  r.clear();
  assert.is(r.size(), 0);
});

test("rejects a non-function handler with a descriptive error", () => {
  const r = new EventRegistry();
  const bad = { ...base(), handler: "nope" } as unknown as Omit<RegisteredHook, "id">;
  assert.throws(() => r.register(bad), (e: unknown) => e instanceof HookRegistrationError && /handler must be a function, got "nope"/.test(e.message));
  assert.is(r.size(), 0);
});

test("rejects an invalid event, phase, async, priority, name and id", () => {
  const r = new EventRegistry();
  const cases: Array<[Record<string, unknown>, RegExp]> = [
    [{ event: "phase:start" }, /event must be one of phase:complete, phase:failure, got "phase:start"/],
    [{ phase: "deploy" }, /phase must be "\*" or one of/],
    [{ async: "yes" }, /async must be a boolean/],
    [{ priority: NaN }, /priority must be a finite number/],
    [{ name: 5 }, /name must be a string/],
    [{ id: "" }, /id must be a non-empty string/],
  ];
  for (const [over, re] of cases) {
    assert.throws(() => r.register({ ...base(), ...over } as never), re);
  }
  assert.throws(() => r.register(null as never), /expected an object/);
  assert.is(r.size(), 0);
});

test("convenience helpers also validate", () => {
  const r = new EventRegistry();
  assert.throws(() => r.onPhaseComplete("synthesis", 42 as never), /handler must be a function/);
  assert.throws(() => r.onPhaseFailure("bogus" as never, noop), /phase must be/);
});

test("mutating the input object after registration does not change the stored hook", () => {
  const r = new EventRegistry();
  const input = { ...base(), id: "x" };
  r.register(input);
  input.priority = 99;
  assert.is(r.getHooks("phase:complete", "synthesis")[0]?.priority, 0);
});

test("property: getHooks returns exactly the matching hooks, sorted by (priority, registration order)", () => {
  const phaseArb = fc.constantFrom<PhaseName | "*">(...PHASE_NAMES, "*");
  const eventArb = fc.constantFrom<PhaseEventType>("phase:complete", "phase:failure");
  const hookArb = fc.record({ event: eventArb, phase: phaseArb, priority: fc.integer({ min: -5, max: 5 }) });
  fc.assert(
    fc.property(fc.array(hookArb, { maxLength: 30 }), eventArb, fc.constantFrom(...PHASE_NAMES), (hooks, event, phase) => {
      const r = new EventRegistry();
      const ids = hooks.map((h) => r.register({ ...h, handler: noop, async: false }));
      const expected = hooks
        .map((h, i) => ({ ...h, i }))
        .filter((h) => h.event === event && (h.phase === phase || h.phase === "*"))
        .sort((a, b) => a.priority - b.priority || a.i - b.i)
        .map((h) => ids[h.i]);
      assert.equal(r.getHooks(event, phase).map((h) => h.id), expected);
    }),
    { numRuns: 100 },
  );
});

test.run();
