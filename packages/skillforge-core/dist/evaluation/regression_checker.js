/**
 * Regression Checker.
 *
 * Compares tool responses against stored baselines and flags performance drift.
 *
 * - Consistency: the response is deep-compared with the baseline output. Every
 *   differing field is reported with its path, so a caller can see what changed.
 * - Performance drift: a run is flagged when it is slower than the baseline by
 *   more than a configurable ratio AND by more than a minimum absolute amount
 *   (the absolute floor keeps timer noise on very fast tools from raising alarms).
 * - Baselines are stored as `EvidenceRecord`s with `evidenceType: "baseline"`.
 *   The store is injectable; an in-memory store is the default.
 *
 * **Validates: Requirements 3.5**
 *
 * @module evaluation/regression_checker
 */
import { randomUUID } from "node:crypto";
export const DEFAULT_REGRESSION_CHECKER_CONFIG = {
    timingToleranceRatio: 0.5,
    minDriftMs: 5,
    ignoreFields: [],
};
// ============================================================================
// In-memory baseline store
// ============================================================================
/**
 * Default baseline store. Holds records in a Map; contents are lost with the process.
 */
export class InMemoryBaselineStore {
    records = new Map();
    async get(testId) {
        return this.records.get(testId);
    }
    async set(record) {
        this.records.set(record.testId, record);
    }
    async delete(testId) {
        return this.records.delete(testId);
    }
    async list() {
        return [...this.records.values()];
    }
}
// ============================================================================
// Deep comparison
// ============================================================================
function isPlainObject(value) {
    if (value === null || typeof value !== "object")
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function typeTag(value) {
    if (value === null)
        return "null";
    if (Array.isArray(value))
        return "array";
    if (value instanceof Date)
        return "date";
    return typeof value;
}
function joinPath(parent, key) {
    return parent === "" ? key : `${parent}.${key}`;
}
function isIgnored(path, key, ignore) {
    return ignore.has(path) || (key !== undefined && ignore.has(key));
}
/**
 * Deep-compare two values and list every differing field.
 *
 * Objects are compared by own enumerable keys, arrays by index, dates by time
 * value. NaN equals NaN. `-0` equals `0`. Circular references are treated as
 * equal when they revisit the same pair of nodes.
 *
 * @param expected - Baseline value
 * @param actual - New value
 * @param ignoreFields - Paths or bare key names to skip
 */
export function diffValues(expected, actual, ignoreFields = []) {
    const ignore = new Set(ignoreFields);
    const out = [];
    const visiting = new Map();
    const walk = (e, a, path) => {
        const et = typeTag(e);
        const at = typeTag(a);
        if (et !== at) {
            out.push({ path, kind: "type_changed", expected: e, actual: a });
            return;
        }
        if (et === "array") {
            const ea = e;
            const aa = a;
            if (enter(ea, aa))
                return;
            const len = Math.max(ea.length, aa.length);
            for (let i = 0; i < len; i++) {
                const p = `${path}[${i}]`;
                if (i >= aa.length)
                    out.push({ path: p, kind: "missing", expected: ea[i] });
                else if (i >= ea.length)
                    out.push({ path: p, kind: "added", actual: aa[i] });
                else
                    walk(ea[i], aa[i], p);
            }
            leave(ea, aa);
            return;
        }
        if (et === "date") {
            if (!Object.is(e.getTime(), a.getTime())) {
                out.push({ path, kind: "changed", expected: e, actual: a });
            }
            return;
        }
        if (et === "object" && isPlainObject(e) && isPlainObject(a)) {
            if (enter(e, a))
                return;
            const keys = new Set([...Object.keys(e), ...Object.keys(a)]);
            for (const key of [...keys].sort()) {
                const p = joinPath(path, key);
                if (isIgnored(p, key, ignore))
                    continue;
                const inE = Object.prototype.hasOwnProperty.call(e, key);
                const inA = Object.prototype.hasOwnProperty.call(a, key);
                if (inE && !inA)
                    out.push({ path: p, kind: "missing", expected: e[key] });
                else if (!inE && inA)
                    out.push({ path: p, kind: "added", actual: a[key] });
                else
                    walk(e[key], a[key], p);
            }
            leave(e, a);
            return;
        }
        // Primitives, functions, class instances (compared by identity).
        const same = typeof e === "number" && typeof a === "number" ? e === a || Object.is(e, a) : Object.is(e, a);
        if (!same)
            out.push({ path, kind: "changed", expected: e, actual: a });
    };
    /** Returns true if this pair is already being compared (cycle). */
    const enter = (e, a) => {
        let set = visiting.get(e);
        if (set?.has(a))
            return true;
        if (!set) {
            set = new Set();
            visiting.set(e, set);
        }
        set.add(a);
        return false;
    };
    const leave = (e, a) => {
        visiting.get(e)?.delete(a);
    };
    walk(expected, actual, "");
    return out;
}
// ============================================================================
// Drift helpers
// ============================================================================
function computeDrift(baselineMs, actualMs, config) {
    const deltaMs = actualMs - baselineMs;
    const ratio = baselineMs === 0 ? (actualMs === 0 ? 1 : Infinity) : actualMs / baselineMs;
    const exceeded = deltaMs > config.minDriftMs && deltaMs > baselineMs * config.timingToleranceRatio;
    return { baselineMs, actualMs, deltaMs, ratio, exceeded };
}
/** Least-squares slope of y against index 0..n-1. */
function slope(values) {
    const n = values.length;
    if (n < 2)
        return 0;
    const meanX = (n - 1) / 2;
    const meanY = values.reduce((s, v) => s + v, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
        num += (i - meanX) * (values[i] - meanY);
        den += (i - meanX) ** 2;
    }
    return den === 0 ? 0 : num / den;
}
function formatDifferences(diffs) {
    const shown = diffs.slice(0, 5).map((d) => (d.path === "" ? "(root)" : d.path));
    const more = diffs.length > shown.length ? `, +${diffs.length - shown.length} more` : "";
    return `${diffs.length} field(s) differ from baseline: ${shown.join(", ")}${more}`;
}
// ============================================================================
// Regression checker
// ============================================================================
/**
 * Checks tool responses against stored baselines.
 */
export class RegressionChecker {
    config;
    store;
    now;
    constructor(options = {}) {
        this.store = options.store ?? new InMemoryBaselineStore();
        this.config = {
            ...DEFAULT_REGRESSION_CHECKER_CONFIG,
            ...options.config,
            ignoreFields: [...(options.config?.ignoreFields ?? DEFAULT_REGRESSION_CHECKER_CONFIG.ignoreFields)],
        };
        if (!(this.config.timingToleranceRatio >= 0)) {
            throw new RangeError("timingToleranceRatio must be >= 0");
        }
        if (!(this.config.minDriftMs >= 0)) {
            throw new RangeError("minDriftMs must be >= 0");
        }
        this.now = options.now ?? (() => new Date());
    }
    /**
     * Store the output (and optional duration) of a test case as its baseline.
     * Replaces any existing baseline for the same test id.
     *
     * @returns The stored baseline record (`evidenceType: "baseline"`)
     */
    async recordBaseline(testCase, output, durationMs) {
        if (durationMs !== undefined && !(durationMs >= 0)) {
            throw new RangeError("durationMs must be >= 0");
        }
        const record = {
            recordId: randomUUID(),
            testId: testCase.id,
            timestamp: this.now().toISOString(),
            testCase,
            output: cloneValue(output),
            status: "pass",
            evidenceType: "baseline",
            ...(durationMs !== undefined ? { durationMs } : {}),
        };
        await this.store.set(record);
        return record;
    }
    /** Get the stored baseline for a test id. */
    async getBaseline(testId) {
        return this.store.get(testId);
    }
    /** Remove a baseline. Returns true if one existed. */
    async removeBaseline(testId) {
        return this.store.delete(testId);
    }
    /**
     * Compare one response with the stored baseline.
     *
     * Status is "regression" when fields differ or the run is slower than the
     * tolerance allows; "no_baseline" when nothing is stored for the test id.
     *
     * @param testId - Test identifier the baseline was recorded under
     * @param output - Response from the current run
     * @param durationMs - Duration of the current run, if measured
     */
    async check(testId, output, durationMs) {
        if (durationMs !== undefined && !(durationMs >= 0)) {
            throw new RangeError("durationMs must be >= 0");
        }
        const baseline = await this.store.get(testId);
        if (!baseline) {
            return {
                testId,
                status: "no_baseline",
                consistent: false,
                differences: [],
                message: `No baseline recorded for test "${testId}"`,
            };
        }
        const differences = diffValues(baseline.output, output, this.config.ignoreFields);
        const consistent = differences.length === 0;
        const drift = durationMs !== undefined && baseline.durationMs !== undefined
            ? computeDrift(baseline.durationMs, durationMs, this.config)
            : undefined;
        const problems = [];
        if (!consistent)
            problems.push(formatDifferences(differences));
        if (drift?.exceeded) {
            problems.push(`duration ${drift.actualMs}ms is ${drift.deltaMs}ms over baseline ${drift.baselineMs}ms (tolerance ${this.config.timingToleranceRatio * 100}%)`);
        }
        const passed = problems.length === 0;
        const result = {
            testId,
            status: passed ? "pass" : "regression",
            consistent,
            differences,
            message: passed ? `Test "${testId}" matches baseline` : `Test "${testId}": ${problems.join("; ")}`,
        };
        if (drift)
            result.drift = drift;
        return result;
    }
    /**
     * Check several runs of one test and analyse timing drift across them.
     */
    async checkRuns(testId, runs) {
        const results = [];
        for (const run of runs) {
            results.push(await this.check(testId, run.output, run.durationMs));
        }
        const baseline = await this.store.get(testId);
        let drift;
        if (baseline?.durationMs !== undefined && runs.length > 0) {
            drift = this.analyzeDrift(testId, baseline.durationMs, runs.map((r) => r.durationMs));
        }
        const passed = results.length > 0 &&
            results.every((r) => r.status === "pass") &&
            !(drift?.drifting ?? false);
        const out = { testId, results, passed };
        if (drift)
            out.drift = drift;
        return out;
    }
    /**
     * Summarise a series of durations against a baseline duration.
     *
     * A run is "drifted" when it exceeds the single-run tolerance. The trend is
     * "increasing" when the fitted line rises by more than the tolerance
     * (ratio and absolute floor) from first to last run, and "decreasing" for the
     * mirror case. Runs in a gradual slowdown can each pass individually while the
     * trend still flags them.
     */
    analyzeDrift(testId, baselineMs, durationsMs) {
        const n = durationsMs.length;
        const meanMs = n === 0 ? 0 : durationsMs.reduce((s, v) => s + v, 0) / n;
        const maxMs = n === 0 ? 0 : Math.max(...durationsMs);
        const driftedRuns = [];
        durationsMs.forEach((d, i) => {
            if (computeDrift(baselineMs, d, this.config).exceeded)
                driftedRuns.push(i);
        });
        const change = n >= 3 ? slope(durationsMs) * (n - 1) : 0;
        const trendChangeRatio = baselineMs === 0 ? (change === 0 ? 0 : Math.sign(change) * Infinity) : change / baselineMs;
        const significant = Math.abs(change) > this.config.minDriftMs &&
            Math.abs(change) > baselineMs * this.config.timingToleranceRatio;
        const trend = !significant ? "stable" : change > 0 ? "increasing" : "decreasing";
        return {
            testId,
            baselineMs,
            runCount: n,
            meanMs,
            maxMs,
            meanRatio: baselineMs === 0 ? (meanMs === 0 ? 1 : Infinity) : meanMs / baselineMs,
            driftedRuns,
            trend,
            trendChangeRatio,
            drifting: driftedRuns.length > 0 || trend === "increasing",
        };
    }
    /**
     * Check many tests at once. Each entry is compared with its own baseline.
     */
    async checkAll(samples) {
        const results = [];
        for (const s of samples) {
            results.push(await this.check(s.testId, s.output, s.durationMs));
        }
        return results;
    }
}
/**
 * Copy a value so later mutation by the caller cannot change the stored baseline.
 * Falls back to the original value if it cannot be structured-cloned (e.g. functions).
 */
function cloneValue(value) {
    try {
        return structuredClone(value);
    }
    catch {
        return value;
    }
}
/**
 * Create a regression checker.
 */
export function createRegressionChecker(options = {}) {
    return new RegressionChecker(options);
}
//# sourceMappingURL=regression_checker.js.map