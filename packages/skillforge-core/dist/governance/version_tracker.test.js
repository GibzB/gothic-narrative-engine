/**
 * Tests for the governance version tracker.
 *
 * **Validates: Requirements 14.4, 14.6**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { createHash } from "node:crypto";
import { Logger, LogLevel } from "../utils/index.js";
import { InMemoryVersionStore, VersionTracker, diffSkillStates, } from "./version_tracker.js";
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
function setup(options = {}) {
    const { logger, lines } = capturingLogger();
    const tracker = new VersionTracker({ clock: steppingClock(), logger, ...options });
    return { tracker, lines };
}
/** Store whose operations fail on demand. */
class FailingStore {
    attempts = 0;
    list() {
        this.attempts++;
        throw new Error("disk full");
    }
    append() {
        this.attempts++;
        throw new Error("disk full");
    }
}
test("snapshot - first state becomes version 1 with timestamp, hash, reason and author (14.4)", () => {
    const { tracker } = setup();
    const state = { name: "S3 Auditor", parameters: [{ name: "bucket", type: "string" }] };
    const result = tracker.snapshot("skill-a", state, { reason: "created", author: "alice" });
    assert.is(result.ok, true);
    assert.is(result.version, 1);
    const snap = result.snapshot;
    assert.is(snap.skillId, "skill-a");
    assert.is(snap.timestamp, iso(0));
    assert.is(snap.reason, "created");
    assert.is(snap.author, "alice");
    assert.equal(snap.state, state);
    assert.match(snap.hash, /^[0-9a-f]{64}$/);
    assert.is(snap.hash, createHash("sha256")
        .update('{"name":"S3 Auditor","parameters":[{"name":"bucket","type":"string"}]}')
        .digest("hex"));
    assert.equal(tracker.getHistory("skill-a"), [snap]);
});
test("snapshot - changed state increments the version; versions are per skill", () => {
    const { tracker } = setup();
    assert.is(tracker.snapshot("a", { v: 1 }).version, 1);
    assert.is(tracker.snapshot("a", { v: 2 }).version, 2);
    assert.is(tracker.snapshot("b", { v: 1 }).version, 1);
    assert.is(tracker.snapshot("a", { v: 3 }).version, 3);
    assert.equal(tracker.getHistory("a").map((s) => s.version), [1, 2, 3]);
    assert.equal(tracker.getHistory("b").map((s) => s.version), [1]);
});
test("snapshot - same state as the latest returns unchanged and reads no clock tick", () => {
    const { tracker } = setup();
    tracker.snapshot("a", { x: 1, y: [1, 2] });
    // Same content with a different key order hashes the same.
    const again = tracker.snapshot("a", { y: [1, 2], x: 1 });
    assert.equal(again, { ok: true, skillId: "a", unchanged: true, version: 1 });
    assert.is(tracker.getHistory("a").length, 1);
    assert.is(tracker.snapshot("a", { x: 2 }).snapshot?.timestamp, iso(1));
});
test("snapshot - returning to an older state creates a new version", () => {
    const { tracker } = setup();
    tracker.snapshot("a", { v: 1 });
    tracker.snapshot("a", { v: 2 });
    const back = tracker.snapshot("a", { v: 1 });
    assert.is(back.version, 3);
    assert.is(back.snapshot?.hash, tracker.getVersion("a", 1)?.hash);
});
test("snapshot - disabled tracker is a no-op (14.4 WHERE clause)", () => {
    const { tracker, lines } = setup({ enabled: false });
    assert.is(tracker.isEnabled(), false);
    const result = tracker.snapshot("a", { v: 1 });
    assert.is(result.ok, true);
    assert.is(result.skipped, true);
    assert.is(result.version, undefined);
    assert.equal(tracker.getHistory("a"), []);
    assert.is(tracker.getLatest("a"), undefined);
    assert.equal(lines, []);
});
test("snapshot - stored state is a deep copy and the snapshot is frozen", () => {
    const { tracker } = setup();
    const state = { list: [1, { deep: "a" }] };
    tracker.snapshot("a", state);
    state.list[1].deep = "mutated";
    state.list.push(3);
    const snap = tracker.getLatest("a");
    assert.equal(snap.state, { list: [1, { deep: "a" }] });
    assert.throws(() => {
        snap.version = 99;
    });
    assert.throws(() => {
        snap.state.list[1].deep = "x";
    });
    assert.throws(() => snap.state.list.push(1));
    assert.is(tracker.getLatest("a")?.version, 1);
    // Mutating the returned history array does not change the stored history.
    tracker.getHistory("a").pop();
    assert.is(tracker.getHistory("a").length, 1);
});
test("snapshot - Dates become ISO strings and undefined properties are ignored", () => {
    const { tracker } = setup();
    const result = tracker.snapshot("a", { at: new Date(Date.UTC(2020, 0, 1)), skip: undefined });
    assert.equal(result.snapshot?.state, { at: "2020-01-01T00:00:00.000Z" });
    assert.is(tracker.snapshot("a", { at: "2020-01-01T00:00:00.000Z" }).unchanged, true);
});
test("snapshot - unsupported states fail with ok:false, are logged and never thrown (14.6)", () => {
    const { tracker, lines } = setup();
    const cyclic = {};
    cyclic["self"] = cyclic;
    const cases = [
        [cyclic, /circular reference/],
        [{ n: NaN }, /not a finite number/],
        [{ f: () => 1 }, /unsupported type: function/],
        [{ m: new Map() }, /unsupported object type: Map/],
        [{ a: [undefined] }, /state\.a\[0\] has an unsupported type: undefined/],
        [undefined, /unsupported type: undefined/],
        [{ d: new Date(NaN) }, /invalid Date/],
    ];
    for (const [state, pattern] of cases) {
        const result = tracker.snapshot("a", state);
        assert.is(result.ok, false);
        assert.match(result.error, pattern);
    }
    assert.equal(tracker.getHistory("a"), []);
    assert.is(lines.filter((l) => l.includes("[ERROR]")).length, cases.length);
    // A shared (non-cyclic) reference is fine.
    const shared = { x: 1 };
    assert.is(tracker.snapshot("a", { p: shared, q: shared }).ok, true);
});
test("store failure is logged and reported, never thrown (14.6)", () => {
    const { logger, lines } = capturingLogger();
    const store = new FailingStore();
    const tracker = new VersionTracker({ store, logger });
    const result = tracker.snapshot("s", { v: 1 });
    assert.is(result.ok, false);
    assert.is(result.error, "disk full");
    assert.equal(tracker.getHistory("s"), []);
    assert.is(tracker.getVersion("s", 1), undefined);
    assert.is(tracker.getLatest("s"), undefined);
    assert.is(tracker.diff("s", 1, 2), undefined);
    assert.ok(store.attempts >= 5);
    assert.ok(lines.filter((l) => l.includes("[ERROR]")).length >= 5);
});
test("append failure after a successful read is reported as ok:false", () => {
    const { logger } = capturingLogger();
    const inner = new InMemoryVersionStore();
    const tracker = new VersionTracker({
        logger,
        store: {
            list: (id) => inner.list(id),
            append: () => {
                throw new Error("write refused");
            },
        },
    });
    const result = tracker.snapshot("s", { v: 1 });
    assert.is(result.ok, false);
    assert.is(result.error, "write refused");
    assert.is(result.snapshot, undefined);
});
test("clock failure is logged and reported, never thrown (14.6)", () => {
    const { logger, lines } = capturingLogger();
    const tracker = new VersionTracker({ clock: () => new Date(NaN), logger });
    const result = tracker.snapshot("s", { v: 1 });
    assert.is(result.ok, false);
    assert.ok(lines.some((l) => l.includes("[ERROR]")));
    assert.equal(tracker.getHistory("s"), []);
});
test("invalid skillId throws a descriptive error", () => {
    for (const enabled of [true, false]) {
        const { tracker } = setup({ enabled });
        for (const bad of ["", "   ", undefined, null, 42, {}]) {
            for (const call of [
                () => tracker.snapshot(bad, {}),
                () => tracker.getHistory(bad),
                () => tracker.getVersion(bad, 1),
                () => tracker.getLatest(bad),
                () => tracker.diff(bad, 1, 2),
            ]) {
                assert.throws(call, /skillId must be a non-empty string/);
            }
        }
    }
});
test("getVersion and getLatest - lookups", () => {
    const { tracker } = setup();
    assert.is(tracker.getLatest("a"), undefined);
    assert.is(tracker.getVersion("a", 1), undefined);
    tracker.snapshot("a", { v: 1 });
    tracker.snapshot("a", { v: 2 });
    assert.equal(tracker.getVersion("a", 1)?.state, { v: 1 });
    assert.equal(tracker.getVersion("a", 2)?.state, { v: 2 });
    assert.is(tracker.getVersion("a", 3), undefined);
    assert.is(tracker.getVersion("a", 0), undefined);
    assert.equal(tracker.getLatest("a")?.state, { v: 2 });
});
test("diff - reports added, removed and changed paths between versions", () => {
    const { tracker } = setup();
    tracker.snapshot("a", {
        name: "A",
        keep: true,
        parameters: [{ name: "p", type: "string" }, { name: "q" }],
        meta: { old: 1 },
    });
    tracker.snapshot("a", {
        name: "B",
        keep: true,
        parameters: [{ name: "p", type: "number" }],
        meta: { added: 2 },
    });
    assert.equal(tracker.diff("a", 1, 2), [
        { path: "meta.added", kind: "added", after: 2 },
        { path: "meta.old", kind: "removed", before: 1 },
        { path: "name", kind: "changed", before: "A", after: "B" },
        { path: "parameters[0].type", kind: "changed", before: "string", after: "number" },
        { path: "parameters[1]", kind: "removed", before: { name: "q" } },
    ]);
    // Reverse direction swaps the roles.
    assert.equal(tracker.diff("a", 2, 1)?.find((c) => c.path === "meta.added"), {
        path: "meta.added",
        kind: "removed",
        before: 2,
    });
    assert.equal(tracker.diff("a", 1, 1), []);
});
test("diff - undefined with a warning when a version is missing", () => {
    const { tracker, lines } = setup();
    tracker.snapshot("a", { v: 1 });
    assert.is(tracker.diff("a", 1, 5), undefined);
    assert.is(tracker.diff("a", 7, 1), undefined);
    assert.is(lines.filter((l) => l.includes("[WARN]")).length, 2);
});
test("diffSkillStates - type changes, odd keys and root values", () => {
    assert.equal(diffSkillStates({ a: { x: 1 } }, { a: [1] }), [
        { path: "a", kind: "changed", before: { x: 1 }, after: [1] },
    ]);
    assert.equal(diffSkillStates({ "odd key": { n: 1 } }, { "odd key": { n: 2 } }), [
        { path: '["odd key"].n', kind: "changed", before: 1, after: 2 },
    ]);
    assert.equal(diffSkillStates(1, 2), [{ path: "", kind: "changed", before: 1, after: 2 }]);
    assert.equal(diffSkillStates(null, { a: 1 }), [
        { path: "", kind: "changed", before: null, after: { a: 1 } },
    ]);
    assert.equal(diffSkillStates({ a: [1, 2] }, { a: [1, 2, 3] }), [
        { path: "a[2]", kind: "added", after: 3 },
    ]);
});
test("accepts an injected store and writes through it", () => {
    const store = new InMemoryVersionStore();
    const tracker = new VersionTracker({ store, clock: steppingClock() });
    tracker.snapshot("s", { v: 1 });
    assert.is(store.list("s")[0]?.timestamp, iso(0));
    assert.equal(store.list("unknown"), []);
});
const jsonState = fc.jsonValue({ maxDepth: 3 });
test("property: version history is consistent for any sequence of states (14.4)", () => {
    fc.assert(fc.property(fc.array(jsonState, { maxLength: 15 }), (states) => {
        const { logger } = capturingLogger();
        const tracker = new VersionTracker({ clock: steppingClock(), logger });
        const expected = [];
        for (const state of states) {
            const result = tracker.snapshot("s", state);
            assert.is(result.ok, true);
            const last = expected[expected.length - 1];
            const same = expected.length > 0 && JSON.stringify(canonical(last)) === JSON.stringify(canonical(state));
            if (same) {
                assert.is(result.unchanged, true);
                assert.is(result.version, expected.length);
            }
            else {
                expected.push(state);
                assert.is(result.version, expected.length);
            }
        }
        const history = tracker.getHistory("s");
        assert.is(history.length, expected.length);
        history.forEach((snap, index) => {
            assert.is(snap.version, index + 1);
            assert.equal(snap.state, JSON.parse(JSON.stringify(expected[index])));
            // Consecutive versions always differ and each diff against itself is empty.
            if (index > 0) {
                assert.is.not(snap.hash, history[index - 1].hash);
                assert.ok(tracker.diff("s", index, index + 1).length > 0);
            }
            assert.equal(tracker.diff("s", index + 1, index + 1), []);
        });
        const times = history.map((s) => s.timestamp);
        assert.equal([...times].sort(), times);
    }), { numRuns: 100 });
});
/** Key-sorted copy used by the property test to decide whether two states are equal. */
function canonical(value) {
    if (Array.isArray(value))
        return value.map(canonical);
    if (typeof value === "object" && value !== null) {
        return Object.fromEntries(Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([k, v]) => [k, canonical(v)]));
    }
    return value;
}
test.run();
//# sourceMappingURL=version_tracker.test.js.map