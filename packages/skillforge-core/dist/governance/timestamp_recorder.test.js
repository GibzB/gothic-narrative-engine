/**
 * Tests for the governance timestamp recorder.
 *
 * **Validates: Requirements 14.1, 14.2, 14.3, 14.6**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { Logger, LogLevel } from "../utils/index.js";
import { EventRegistry } from "../events/event_registry.js";
import { EventDispatcher } from "../events/event_dispatcher.js";
import { InMemoryTimestampStore, TimestampRecorder, } from "./timestamp_recorder.js";
import { attachTimestampRecorder } from "./timestamp_event_adapter.js";
/** Logger that collects messages instead of printing them. */
function capturingLogger() {
    const lines = [];
    const stream = { write: (chunk) => (lines.push(chunk), true) };
    const logger = new Logger("test", {
        level: LogLevel.DEBUG,
        colors: false,
        outputStream: stream,
    });
    return { logger, lines };
}
/** Clock that returns one second later on every call, starting at 2025-01-01T00:00:00Z. */
function steppingClock() {
    let n = 0;
    return () => new Date(Date.UTC(2025, 0, 1, 0, 0, n++));
}
const iso = (second) => new Date(Date.UTC(2025, 0, 1, 0, 0, second)).toISOString();
function setup() {
    const { logger, lines } = capturingLogger();
    const recorder = new TimestampRecorder({ clock: steppingClock(), logger });
    return { recorder, lines };
}
/** Store whose operations fail on demand. */
class FailingStore {
    attempts = 0;
    get() {
        this.attempts++;
        throw new Error("disk full");
    }
    set() {
        this.attempts++;
        throw new Error("disk full");
    }
    list() {
        this.attempts++;
        throw new Error("disk full");
    }
}
test("recordCreated - stores the creation timestamp from the clock (14.1)", () => {
    const { recorder } = setup();
    const result = recorder.recordCreated("skill-a");
    assert.equal(result, { ok: true, skillId: "skill-a", kind: "created", timestamp: iso(0) });
    assert.equal(recorder.getLineage("skill-a"), {
        skillId: "skill-a",
        createdAt: iso(0),
        modifiedAt: [],
        compiledAt: [],
    });
});
test("recordCreated - second call is a no-op that returns the original and warns", () => {
    const { recorder, lines } = setup();
    recorder.recordCreated("skill-a");
    const second = recorder.recordCreated("skill-a");
    assert.is(second.ok, true);
    assert.is(second.alreadyRecorded, true);
    assert.is(second.timestamp, iso(0));
    assert.is(recorder.getLineage("skill-a")?.createdAt, iso(0));
    assert.ok(lines.some((l) => l.includes("[WARN]") && l.includes("already recorded")));
});
test("recordModified and recordCompiled - append in call order (14.2, 14.3)", () => {
    const { recorder } = setup();
    recorder.recordCreated("s"); // t0
    assert.is(recorder.recordModified("s").timestamp, iso(1));
    assert.is(recorder.recordCompiled("s").timestamp, iso(2));
    assert.is(recorder.recordModified("s").timestamp, iso(3));
    assert.is(recorder.recordCompiled("s").timestamp, iso(4));
    assert.equal(recorder.getLineage("s"), {
        skillId: "s",
        createdAt: iso(0),
        modifiedAt: [iso(1), iso(3)],
        compiledAt: [iso(2), iso(4)],
    });
});
test("recordModified - works without a prior creation record (createdAt is null)", () => {
    const { recorder } = setup();
    assert.is(recorder.recordModified("legacy").ok, true);
    assert.is(recorder.getLineage("legacy")?.createdAt, null);
    // creation can still be recorded afterwards
    assert.is(recorder.recordCreated("legacy").alreadyRecorded, undefined);
    assert.is(recorder.getLineage("legacy")?.createdAt, iso(1));
});
test("getLineage - undefined for unknown skill; result is a copy", () => {
    const { recorder } = setup();
    assert.is(recorder.getLineage("nope"), undefined);
    recorder.recordModified("s");
    recorder.getLineage("s").modifiedAt.push("tampered");
    assert.equal(recorder.getLineage("s")?.modifiedAt, [iso(0)]);
});
test("getAll - returns all lineages in insertion order", () => {
    const { recorder } = setup();
    recorder.recordCreated("a");
    recorder.recordCreated("b");
    recorder.recordCompiled("a");
    assert.equal(recorder.getAll().map((l) => l.skillId), ["a", "b"]);
    assert.equal(new TimestampRecorder().getAll(), []);
});
test("skills are tracked independently", () => {
    const { recorder } = setup();
    recorder.recordCreated("a");
    recorder.recordModified("b");
    assert.equal(recorder.getLineage("a")?.modifiedAt, []);
    assert.is(recorder.getLineage("b")?.createdAt, null);
});
test("invalid skillId throws a descriptive error", () => {
    const { recorder } = setup();
    for (const bad of ["", "   ", undefined, null, 42, {}]) {
        for (const call of [
            () => recorder.recordCreated(bad),
            () => recorder.recordModified(bad),
            () => recorder.recordCompiled(bad),
            () => recorder.getLineage(bad),
        ]) {
            assert.throws(call, /skillId must be a non-empty string/);
        }
    }
});
test("store failure is logged and reported, never thrown (14.6)", () => {
    const { logger, lines } = capturingLogger();
    const store = new FailingStore();
    const recorder = new TimestampRecorder({ store, logger });
    for (const [call, kind] of [
        [() => recorder.recordCreated("s"), "created"],
        [() => recorder.recordModified("s"), "modified"],
        [() => recorder.recordCompiled("s"), "compiled"],
    ]) {
        const result = call();
        assert.is(result.ok, false);
        assert.is(result.kind, kind);
        assert.is(result.error, "disk full");
        assert.is(result.timestamp, undefined);
    }
    assert.is(recorder.getLineage("s"), undefined);
    assert.equal(recorder.getAll(), []);
    assert.ok(store.attempts >= 5);
    assert.ok(lines.filter((l) => l.includes("[ERROR]")).length >= 5);
});
test("clock failure or invalid date is logged and reported, never thrown (14.6)", () => {
    const { logger, lines } = capturingLogger();
    const bad = new TimestampRecorder({ clock: () => new Date(NaN), logger });
    assert.is(bad.recordCreated("s").ok, false);
    const throwing = new TimestampRecorder({
        clock: () => {
            throw new Error("clock broken");
        },
        logger,
    });
    const result = throwing.recordModified("s");
    assert.is(result.ok, false);
    assert.is(result.error, "clock broken");
    assert.is(lines.filter((l) => l.includes("[ERROR]")).length, 2);
});
test("accepts an injected store and writes through it", () => {
    const store = new InMemoryTimestampStore();
    const recorder = new TimestampRecorder({ store, clock: steppingClock() });
    recorder.recordCreated("s");
    assert.is(store.get("s")?.createdAt, iso(0));
});
test("property: histories keep call order and creation stays first-write-wins", () => {
    fc.assert(fc.property(fc.array(fc.constantFrom("created", "modified", "compiled"), { maxLength: 40 }), (ops) => {
        const { logger } = capturingLogger();
        const recorder = new TimestampRecorder({ clock: steppingClock(), logger });
        const expected = { createdAt: null, modifiedAt: [], compiledAt: [] };
        for (const op of ops) {
            const result = op === "created"
                ? recorder.recordCreated("s")
                : op === "modified"
                    ? recorder.recordModified("s")
                    : recorder.recordCompiled("s");
            assert.is(result.ok, true);
            if (op === "created") {
                // A repeated create never reads the clock, so later timestamps shift down.
                if (expected.createdAt === null)
                    expected.createdAt = result.timestamp;
                assert.is(result.timestamp, expected.createdAt);
            }
            else {
                (op === "modified" ? expected.modifiedAt : expected.compiledAt).push(result.timestamp);
            }
        }
        const lineage = recorder.getLineage("s");
        if (ops.length === 0) {
            assert.is(lineage, undefined);
            return;
        }
        assert.is(lineage.createdAt, expected.createdAt);
        assert.equal(lineage.modifiedAt, expected.modifiedAt);
        assert.equal(lineage.compiledAt, expected.compiledAt);
        for (const list of [lineage.modifiedAt, lineage.compiledAt]) {
            assert.equal([...list].sort(), list); // ISO strings from a stepping clock sort chronologically
        }
    }), { numRuns: 100 });
});
test("adapter - synthesis complete records creation, compilation complete records compilation", async () => {
    const { recorder } = setup();
    const registry = new EventRegistry();
    const { logger } = capturingLogger();
    const dispatcher = new EventDispatcher(registry, { logger });
    const detach = attachTimestampRecorder(registry, recorder, { logger });
    assert.is(registry.size(), 2);
    await dispatcher.dispatchPhaseComplete("synthesis", { skillId: "s" });
    await dispatcher.dispatchPhaseComplete("pbt", { skillId: "s" });
    await dispatcher.dispatchPhaseComplete("compilation", { skillId: "s" });
    const lineage = recorder.getLineage("s");
    assert.is(lineage?.createdAt, iso(0));
    assert.equal(lineage?.compiledAt, [iso(1)]);
    assert.equal(lineage?.modifiedAt, []);
    detach();
    assert.is(registry.size(), 0);
});
test("adapter - events without skillId are skipped with a warning", async () => {
    const { recorder } = setup();
    const registry = new EventRegistry();
    const { logger, lines } = capturingLogger();
    const dispatcher = new EventDispatcher(registry, { logger });
    attachTimestampRecorder(registry, recorder, { logger });
    const result = await dispatcher.dispatchPhaseComplete("synthesis", {});
    assert.is(result.failed, 0);
    assert.equal(recorder.getAll(), []);
    assert.ok(lines.some((l) => l.includes("no skillId")));
});
test.run();
//# sourceMappingURL=timestamp_recorder.test.js.map