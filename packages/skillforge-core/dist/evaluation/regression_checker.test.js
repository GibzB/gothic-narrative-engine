/**
 * Tests for the Regression Checker.
 *
 * Covers deep comparison with field-level reporting, performance drift
 * detection against a configurable tolerance, drift across multiple runs,
 * and the injectable baseline store.
 *
 * **Validates: Requirements 3.5**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { InMemoryBaselineStore, RegressionChecker, createRegressionChecker, diffValues, DEFAULT_REGRESSION_CHECKER_CONFIG, } from "./regression_checker.js";
const tc = (id = "t1") => ({ id, name: `test ${id}`, inputs: { q: "x" } });
const fixedNow = () => new Date("2025-01-01T00:00:00.000Z");
// ----------------------------------------------------------------------------
// diffValues
// ----------------------------------------------------------------------------
test("diffValues: equal values produce no differences", () => {
    const v = { a: 1, b: [1, { c: "x" }], d: null, e: new Date(5), f: NaN };
    assert.equal(diffValues(v, structuredClone(v)), []);
});
test("diffValues: reports changed, missing, added fields with paths", () => {
    const diffs = diffValues({ a: 1, nested: { b: "x", gone: true }, list: [1, 2, 3] }, { a: 2, nested: { b: "x", extra: 1 }, list: [1, 9] });
    const byPath = Object.fromEntries(diffs.map((d) => [d.path, d]));
    assert.is(byPath["a"]?.kind, "changed");
    assert.is(byPath["a"]?.expected, 1);
    assert.is(byPath["a"]?.actual, 2);
    assert.is(byPath["nested.gone"]?.kind, "missing");
    assert.is(byPath["nested.extra"]?.kind, "added");
    assert.is(byPath["list[1]"]?.kind, "changed");
    assert.is(byPath["list[2]"]?.kind, "missing");
    assert.is(diffs.length, 5);
});
test("diffValues: type change and root-level difference", () => {
    const diffs = diffValues({ a: 1 }, { a: "1" });
    assert.is(diffs[0]?.kind, "type_changed");
    assert.is(diffs[0]?.path, "a");
    const root = diffValues(1, 2);
    assert.is(root[0]?.path, "");
    assert.is(diffValues(null, {})[0]?.kind, "type_changed");
    assert.is(diffValues([], {})[0]?.kind, "type_changed");
});
test("diffValues: ignoreFields skips by path and by key name", () => {
    const a = { ts: 1, meta: { requestId: "a", keep: 1 } };
    const b = { ts: 2, meta: { requestId: "b", keep: 1 } };
    assert.is(diffValues(a, b).length, 2);
    assert.equal(diffValues(a, b, ["ts", "meta.requestId"]), []);
    assert.equal(diffValues(a, b, ["requestId", "ts"]), []);
});
test("diffValues: handles dates, -0 and circular references", () => {
    assert.is(diffValues(new Date(1), new Date(2)).length, 1);
    assert.equal(diffValues(new Date(1), new Date(1)), []);
    assert.equal(diffValues(0, -0), []);
    const x = { v: 1 };
    x["self"] = x;
    const y = { v: 1 };
    y["self"] = y;
    assert.equal(diffValues(x, y), []);
    y["v"] = 2;
    assert.is(diffValues(x, y).length, 1);
});
test("property: diffValues(x, clone(x)) is empty; diffValues(x, y) is empty iff JSON-equal", () => {
    fc.assert(fc.property(fc.jsonValue(), fc.jsonValue(), (x, y) => {
        assert.equal(diffValues(x, structuredClone(x)), []);
        const same = JSON.stringify(canon(x)) === JSON.stringify(canon(y));
        assert.is(diffValues(x, y).length === 0, same);
    }), { numRuns: 200 });
});
/** Sort object keys so JSON.stringify is order-insensitive. -0 normalised to 0. */
function canon(v) {
    if (Array.isArray(v))
        return v.map(canon);
    if (v !== null && typeof v === "object") {
        return Object.fromEntries(Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([k, val]) => [k, canon(val)]));
    }
    return v;
}
// ----------------------------------------------------------------------------
// Baselines and consistency
// ----------------------------------------------------------------------------
test("recordBaseline stores an EvidenceRecord with evidenceType baseline", async () => {
    const store = new InMemoryBaselineStore();
    const checker = new RegressionChecker({ store, now: fixedNow });
    const rec = await checker.recordBaseline(tc(), { ok: true }, 20);
    assert.is(rec.evidenceType, "baseline");
    assert.is(rec.status, "pass");
    assert.is(rec.testId, "t1");
    assert.is(rec.durationMs, 20);
    assert.is(rec.timestamp, "2025-01-01T00:00:00.000Z");
    assert.equal((await store.get("t1"))?.output, { ok: true });
});
test("recordBaseline omits durationMs when not supplied", async () => {
    const checker = createRegressionChecker();
    const rec = await checker.recordBaseline(tc(), 1);
    assert.not.ok("durationMs" in rec);
});
test("baseline is isolated from later mutation of the recorded output", async () => {
    const checker = createRegressionChecker();
    const out = { items: [1] };
    await checker.recordBaseline(tc(), out);
    out.items.push(2);
    const r = await checker.check("t1", { items: [1] });
    assert.is(r.status, "pass");
});
test("check returns no_baseline when nothing is stored", async () => {
    const r = await createRegressionChecker().check("missing", {});
    assert.is(r.status, "no_baseline");
    assert.is(r.consistent, false);
    assert.equal(r.differences, []);
});
test("check passes for matching output and reports differing fields otherwise", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc(), { status: "ok", count: 3, tags: ["a"] });
    const ok = await checker.check("t1", { tags: ["a"], count: 3, status: "ok" });
    assert.is(ok.status, "pass");
    assert.ok(ok.consistent);
    const bad = await checker.check("t1", { status: "ok", count: 4, tags: ["a", "b"] });
    assert.is(bad.status, "regression");
    assert.is(bad.consistent, false);
    assert.equal(bad.differences.map((d) => d.path).sort(), ["count", "tags[1]"]);
    assert.match(bad.message, /count/);
});
test("check honours configured ignoreFields", async () => {
    const checker = createRegressionChecker({ config: { ignoreFields: ["timestamp"] } });
    await checker.recordBaseline(tc(), { v: 1, timestamp: 1 });
    assert.is((await checker.check("t1", { v: 1, timestamp: 999 })).status, "pass");
    assert.is((await checker.check("t1", { v: 2, timestamp: 999 })).status, "regression");
});
test("removeBaseline and getBaseline", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc(), 1);
    assert.ok(await checker.getBaseline("t1"));
    assert.is(await checker.removeBaseline("t1"), true);
    assert.is(await checker.removeBaseline("t1"), false);
    assert.is(await checker.getBaseline("t1"), undefined);
});
// ----------------------------------------------------------------------------
// Performance drift (single run)
// ----------------------------------------------------------------------------
test("drift: within tolerance is not flagged", async () => {
    const checker = createRegressionChecker({ config: { timingToleranceRatio: 0.5, minDriftMs: 0 } });
    await checker.recordBaseline(tc(), "x", 100);
    const r = await checker.check("t1", "x", 150);
    assert.is(r.status, "pass");
    assert.is(r.drift?.exceeded, false);
    assert.is(r.drift?.ratio, 1.5);
    assert.is(r.drift?.deltaMs, 50);
});
test("drift: beyond tolerance is flagged as regression even when output matches", async () => {
    const checker = createRegressionChecker({ config: { timingToleranceRatio: 0.5, minDriftMs: 0 } });
    await checker.recordBaseline(tc(), "x", 100);
    const r = await checker.check("t1", "x", 151);
    assert.is(r.status, "regression");
    assert.ok(r.consistent);
    assert.is(r.drift?.exceeded, true);
    assert.match(r.message, /duration/);
});
test("drift: faster runs are never flagged", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc(), "x", 100);
    const r = await checker.check("t1", "x", 1);
    assert.is(r.status, "pass");
    assert.is(r.drift?.exceeded, false);
});
test("drift: minDriftMs floor suppresses noise on tiny baselines", async () => {
    const checker = createRegressionChecker({ config: { timingToleranceRatio: 0.1, minDriftMs: 5 } });
    await checker.recordBaseline(tc(), "x", 1);
    assert.is((await checker.check("t1", "x", 4)).status, "pass"); // 4x slower but only 3ms
    assert.is((await checker.check("t1", "x", 7)).status, "regression");
});
test("drift: not evaluated without durations on either side", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc("a"), "x");
    assert.is((await checker.check("a", "x", 1000)).drift, undefined);
    await checker.recordBaseline(tc("b"), "x", 10);
    assert.is((await checker.check("b", "x")).drift, undefined);
});
test("drift: zero baseline duration", async () => {
    const checker = createRegressionChecker({ config: { minDriftMs: 5 } });
    await checker.recordBaseline(tc(), "x", 0);
    const r = await checker.check("t1", "x", 10);
    assert.is(r.drift?.ratio, Infinity);
    assert.is(r.drift?.exceeded, true);
});
test("property: drift exceeded iff slower than both ratio and floor", () => {
    return fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 2000 }), fc.double({ min: 0, max: 2, noNaN: true }), fc.integer({ min: 0, max: 20 }), async (base, actual, ratio, floor) => {
        const checker = createRegressionChecker({
            config: { timingToleranceRatio: ratio, minDriftMs: floor },
        });
        await checker.recordBaseline(tc(), "x", base);
        const r = await checker.check("t1", "x", actual);
        const expected = actual - base > floor && actual - base > base * ratio;
        assert.is(r.drift?.exceeded, expected);
    }), { numRuns: 200 });
});
// ----------------------------------------------------------------------------
// Drift across runs
// ----------------------------------------------------------------------------
test("checkRuns: stable runs pass with stable trend", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc(), "x", 100);
    const res = await checker.checkRuns("t1", [
        { output: "x", durationMs: 100 },
        { output: "x", durationMs: 105 },
        { output: "x", durationMs: 98 },
    ]);
    assert.ok(res.passed);
    assert.is(res.drift?.trend, "stable");
    assert.equal(res.drift?.driftedRuns, []);
    assert.is(res.drift?.runCount, 3);
    assert.is(res.drift?.maxMs, 105);
});
test("checkRuns: gradual slowdown is flagged by trend before single runs exceed tolerance", async () => {
    const checker = createRegressionChecker({ config: { timingToleranceRatio: 0.3, minDriftMs: 1 } });
    await checker.recordBaseline(tc(), "x", 100);
    // no run is more than 30ms over baseline, but the fitted line rises by 50ms
    const durations = [80, 90, 100, 110, 120, 130];
    const res = await checker.checkRuns("t1", durations.map((d) => ({ output: "x", durationMs: d })));
    assert.equal(res.drift?.driftedRuns, []);
    assert.is(res.drift?.trend, "increasing");
    assert.ok(res.drift?.drifting);
    assert.is(res.passed, false);
});
test("checkRuns: identifies which runs drifted", async () => {
    const checker = createRegressionChecker({ config: { timingToleranceRatio: 0.5, minDriftMs: 0 } });
    await checker.recordBaseline(tc(), "x", 100);
    const res = await checker.checkRuns("t1", [
        { output: "x", durationMs: 100 },
        { output: "x", durationMs: 300 },
        { output: "x", durationMs: 100 },
        { output: "x", durationMs: 400 },
    ]);
    assert.equal(res.drift?.driftedRuns, [1, 3]);
    assert.is(res.passed, false);
});
test("checkRuns: no baseline gives failed result without drift analysis", async () => {
    const res = await createRegressionChecker().checkRuns("nope", [{ output: 1, durationMs: 1 }]);
    assert.is(res.drift, undefined);
    assert.is(res.passed, false);
    assert.is(res.results[0]?.status, "no_baseline");
});
test("analyzeDrift: decreasing trend is reported but not counted as drifting", () => {
    const checker = createRegressionChecker({ config: { minDriftMs: 0 } });
    const a = checker.analyzeDrift("t", 100, [100, 80, 60, 40]);
    assert.is(a.trend, "decreasing");
    assert.is(a.drifting, false);
});
test("analyzeDrift: fewer than 3 runs never reports a trend", () => {
    const a = createRegressionChecker().analyzeDrift("t", 100, [100, 500]);
    assert.is(a.trend, "stable");
    assert.equal(a.driftedRuns, [1]);
});
test("checkAll checks each test against its own baseline", async () => {
    const checker = createRegressionChecker();
    await checker.recordBaseline(tc("a"), 1);
    await checker.recordBaseline(tc("b"), 2);
    const results = await checker.checkAll([
        { testId: "a", output: 1 },
        { testId: "b", output: 3 },
        { testId: "c", output: 0 },
    ]);
    assert.equal(results.map((r) => r.status), ["pass", "regression", "no_baseline"]);
});
// ----------------------------------------------------------------------------
// Config and injectable store
// ----------------------------------------------------------------------------
test("defaults are applied and partial config merges", () => {
    const c = createRegressionChecker({ config: { minDriftMs: 20 } });
    assert.is(c.config.minDriftMs, 20);
    assert.is(c.config.timingToleranceRatio, DEFAULT_REGRESSION_CHECKER_CONFIG.timingToleranceRatio);
});
test("invalid config and durations are rejected", async () => {
    assert.throws(() => createRegressionChecker({ config: { timingToleranceRatio: -1 } }), /timingToleranceRatio/);
    assert.throws(() => createRegressionChecker({ config: { minDriftMs: NaN } }), /minDriftMs/);
    const c = createRegressionChecker();
    let err;
    try {
        await c.recordBaseline(tc(), 1, -5);
    }
    catch (e) {
        err = e;
    }
    assert.instance(err, RangeError);
    err = undefined;
    try {
        await c.check("t1", 1, NaN);
    }
    catch (e) {
        err = e;
    }
    assert.instance(err, RangeError);
});
test("custom BaselineStore is used for reads and writes", async () => {
    const calls = [];
    const inner = new InMemoryBaselineStore();
    const store = {
        async get(id) {
            calls.push(`get:${id}`);
            return inner.get(id);
        },
        async set(r) {
            calls.push(`set:${r.testId}`);
            return inner.set(r);
        },
        delete: (id) => inner.delete(id),
        list: () => inner.list(),
    };
    const checker = new RegressionChecker({ store });
    await checker.recordBaseline(tc(), 1);
    await checker.check("t1", 1);
    assert.equal(calls, ["set:t1", "get:t1"]);
});
test("InMemoryBaselineStore: set replaces, list returns all", async () => {
    const store = new InMemoryBaselineStore();
    const checker = new RegressionChecker({ store });
    await checker.recordBaseline(tc("a"), 1);
    await checker.recordBaseline(tc("a"), 2);
    await checker.recordBaseline(tc("b"), 3);
    const all = await store.list();
    assert.is(all.length, 2);
    assert.is((await store.get("a"))?.output, 2);
});
test.run();
//# sourceMappingURL=regression_checker.test.js.map