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
import type { EvidenceRecord, TestCase } from "../types/index.js";

// ============================================================================
// Types
// ============================================================================

/**
 * Persistence for baseline evidence records, keyed by `testId`.
 */
export interface BaselineStore {
  /** Return the baseline for a test, or undefined if none is stored. */
  get(testId: string): Promise<EvidenceRecord | undefined>;
  /** Store a baseline, replacing any existing baseline for the same test. */
  set(record: EvidenceRecord): Promise<void>;
  /** Remove a baseline. Returns true if one existed. */
  delete(testId: string): Promise<boolean>;
  /** List all stored baselines. */
  list(): Promise<EvidenceRecord[]>;
}

/** Kinds of difference between a baseline value and an actual value. */
export type DifferenceKind = "changed" | "type_changed" | "missing" | "added";

/**
 * One field that differs between baseline and actual output.
 * `path` uses dot notation with `[i]` for array indexes (e.g. `items[2].name`).
 * An empty path means the root value.
 */
export interface FieldDifference {
  path: string;
  kind: DifferenceKind;
  /** Value in the baseline (undefined when kind is "added"). */
  expected?: unknown;
  /** Value in the new response (undefined when kind is "missing"). */
  actual?: unknown;
}

/** Performance drift of a single run against its baseline. */
export interface PerformanceDrift {
  baselineMs: number;
  actualMs: number;
  /** actualMs - baselineMs. */
  deltaMs: number;
  /** actualMs / baselineMs (Infinity if the baseline was 0 and actual is not). */
  ratio: number;
  /** True when the run is slower than the configured tolerance allows. */
  exceeded: boolean;
}

/** Outcome of a regression check. */
export type RegressionStatus = "no_baseline" | "pass" | "regression";

export interface RegressionCheckResult {
  testId: string;
  status: RegressionStatus;
  /** True when the output matches the baseline (always false for no_baseline). */
  consistent: boolean;
  /** Fields that differ from the baseline. Empty when consistent. */
  differences: FieldDifference[];
  /**
   * Timing comparison. Undefined when no duration was supplied or the baseline
   * has no recorded duration.
   */
  drift?: PerformanceDrift;
  /** Human-readable summary. */
  message: string;
}

/** One run supplied to `checkRuns`. */
export interface RunSample {
  output: unknown;
  durationMs: number;
}

/** Direction of a duration trend across runs. */
export type DriftTrend = "increasing" | "decreasing" | "stable";

/** Summary of timing across several runs of one test. */
export interface DriftAnalysis {
  testId: string;
  baselineMs: number;
  runCount: number;
  meanMs: number;
  maxMs: number;
  /** meanMs / baselineMs. */
  meanRatio: number;
  /** Indexes (0-based) of runs that exceed the drift tolerance. */
  driftedRuns: number[];
  /**
   * Trend from a least-squares line through the durations. Uses the same
   * tolerance as single-run drift, applied to the fitted change from first to
   * last run. Needs at least 3 runs; otherwise "stable".
   */
  trend: DriftTrend;
  /** Fitted change from first to last run, as a fraction of baselineMs. */
  trendChangeRatio: number;
  /** True when any run exceeded tolerance or the trend is increasing. */
  drifting: boolean;
}

/** Result of `checkRuns`. */
export interface RunsCheckResult {
  testId: string;
  results: RegressionCheckResult[];
  /** Undefined when there is no baseline or the baseline has no duration. */
  drift?: DriftAnalysis;
  /** True when every run passed and no drift was detected. */
  passed: boolean;
}

/** Configuration for the checker. */
export interface RegressionCheckerConfig {
  /**
   * Allowed slowdown as a fraction of the baseline duration.
   * 0.5 means up to 50% slower is tolerated. Default 0.5.
   */
  timingToleranceRatio: number;
  /**
   * Minimum slowdown in milliseconds before drift is flagged, regardless of
   * ratio. Default 5.
   */
  minDriftMs: number;
  /**
   * Fields to leave out of the comparison (e.g. timestamps, request ids).
   * An entry matches a full path (`meta.requestId`) or a bare key name
   * (`requestId`) at any depth.
   */
  ignoreFields: string[];
}

export const DEFAULT_REGRESSION_CHECKER_CONFIG: RegressionCheckerConfig = {
  timingToleranceRatio: 0.5,
  minDriftMs: 5,
  ignoreFields: [],
};

/** Options for constructing a checker. */
export interface RegressionCheckerOptions {
  store?: BaselineStore;
  config?: Partial<RegressionCheckerConfig>;
  /** Clock for record timestamps. Defaults to `() => new Date()`. */
  now?: () => Date;
}

// ============================================================================
// In-memory baseline store
// ============================================================================

/**
 * Default baseline store. Holds records in a Map; contents are lost with the process.
 */
export class InMemoryBaselineStore implements BaselineStore {
  private readonly records = new Map<string, EvidenceRecord>();

  async get(testId: string): Promise<EvidenceRecord | undefined> {
    return this.records.get(testId);
  }

  async set(record: EvidenceRecord): Promise<void> {
    this.records.set(record.testId, record);
  }

  async delete(testId: string): Promise<boolean> {
    return this.records.delete(testId);
  }

  async list(): Promise<EvidenceRecord[]> {
    return [...this.records.values()];
  }
}

// ============================================================================
// Deep comparison
// ============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function typeTag(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (value instanceof Date) return "date";
  return typeof value;
}

function joinPath(parent: string, key: string): string {
  return parent === "" ? key : `${parent}.${key}`;
}

function isIgnored(path: string, key: string | undefined, ignore: ReadonlySet<string>): boolean {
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
export function diffValues(
  expected: unknown,
  actual: unknown,
  ignoreFields: readonly string[] = []
): FieldDifference[] {
  const ignore = new Set(ignoreFields);
  const out: FieldDifference[] = [];
  const visiting = new Map<object, Set<object>>();

  const walk = (e: unknown, a: unknown, path: string): void => {
    const et = typeTag(e);
    const at = typeTag(a);

    if (et !== at) {
      out.push({ path, kind: "type_changed", expected: e, actual: a });
      return;
    }

    if (et === "array") {
      const ea = e as unknown[];
      const aa = a as unknown[];
      if (enter(ea, aa)) return;
      const len = Math.max(ea.length, aa.length);
      for (let i = 0; i < len; i++) {
        const p = `${path}[${i}]`;
        if (i >= aa.length) out.push({ path: p, kind: "missing", expected: ea[i] });
        else if (i >= ea.length) out.push({ path: p, kind: "added", actual: aa[i] });
        else walk(ea[i], aa[i], p);
      }
      leave(ea, aa);
      return;
    }

    if (et === "date") {
      if (!Object.is((e as Date).getTime(), (a as Date).getTime())) {
        out.push({ path, kind: "changed", expected: e, actual: a });
      }
      return;
    }

    if (et === "object" && isPlainObject(e) && isPlainObject(a)) {
      if (enter(e, a)) return;
      const keys = new Set([...Object.keys(e), ...Object.keys(a)]);
      for (const key of [...keys].sort()) {
        const p = joinPath(path, key);
        if (isIgnored(p, key, ignore)) continue;
        const inE = Object.prototype.hasOwnProperty.call(e, key);
        const inA = Object.prototype.hasOwnProperty.call(a, key);
        if (inE && !inA) out.push({ path: p, kind: "missing", expected: e[key] });
        else if (!inE && inA) out.push({ path: p, kind: "added", actual: a[key] });
        else walk(e[key], a[key], p);
      }
      leave(e, a);
      return;
    }

    // Primitives, functions, class instances (compared by identity).
    const same = typeof e === "number" && typeof a === "number" ? e === a || Object.is(e, a) : Object.is(e, a);
    if (!same) out.push({ path, kind: "changed", expected: e, actual: a });
  };

  /** Returns true if this pair is already being compared (cycle). */
  const enter = (e: object, a: object): boolean => {
    let set = visiting.get(e);
    if (set?.has(a)) return true;
    if (!set) {
      set = new Set();
      visiting.set(e, set);
    }
    set.add(a);
    return false;
  };

  const leave = (e: object, a: object): void => {
    visiting.get(e)?.delete(a);
  };

  walk(expected, actual, "");
  return out;
}

// ============================================================================
// Drift helpers
// ============================================================================

function computeDrift(
  baselineMs: number,
  actualMs: number,
  config: RegressionCheckerConfig
): PerformanceDrift {
  const deltaMs = actualMs - baselineMs;
  const ratio = baselineMs === 0 ? (actualMs === 0 ? 1 : Infinity) : actualMs / baselineMs;
  const exceeded =
    deltaMs > config.minDriftMs && deltaMs > baselineMs * config.timingToleranceRatio;
  return { baselineMs, actualMs, deltaMs, ratio, exceeded };
}

/** Least-squares slope of y against index 0..n-1. */
function slope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * ((values[i] as number) - meanY);
    den += (i - meanX) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

function formatDifferences(diffs: FieldDifference[]): string {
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
  readonly config: RegressionCheckerConfig;
  private readonly store: BaselineStore;
  private readonly now: () => Date;

  constructor(options: RegressionCheckerOptions = {}) {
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
  async recordBaseline(
    testCase: TestCase,
    output: unknown,
    durationMs?: number
  ): Promise<EvidenceRecord> {
    if (durationMs !== undefined && !(durationMs >= 0)) {
      throw new RangeError("durationMs must be >= 0");
    }
    const record: EvidenceRecord = {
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
  async getBaseline(testId: string): Promise<EvidenceRecord | undefined> {
    return this.store.get(testId);
  }

  /** Remove a baseline. Returns true if one existed. */
  async removeBaseline(testId: string): Promise<boolean> {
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
  async check(testId: string, output: unknown, durationMs?: number): Promise<RegressionCheckResult> {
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

    const drift =
      durationMs !== undefined && baseline.durationMs !== undefined
        ? computeDrift(baseline.durationMs, durationMs, this.config)
        : undefined;

    const problems: string[] = [];
    if (!consistent) problems.push(formatDifferences(differences));
    if (drift?.exceeded) {
      problems.push(
        `duration ${drift.actualMs}ms is ${drift.deltaMs}ms over baseline ${drift.baselineMs}ms (tolerance ${this.config.timingToleranceRatio * 100}%)`
      );
    }

    const passed = problems.length === 0;
    const result: RegressionCheckResult = {
      testId,
      status: passed ? "pass" : "regression",
      consistent,
      differences,
      message: passed ? `Test "${testId}" matches baseline` : `Test "${testId}": ${problems.join("; ")}`,
    };
    if (drift) result.drift = drift;
    return result;
  }

  /**
   * Check several runs of one test and analyse timing drift across them.
   */
  async checkRuns(testId: string, runs: RunSample[]): Promise<RunsCheckResult> {
    const results: RegressionCheckResult[] = [];
    for (const run of runs) {
      results.push(await this.check(testId, run.output, run.durationMs));
    }

    const baseline = await this.store.get(testId);
    let drift: DriftAnalysis | undefined;
    if (baseline?.durationMs !== undefined && runs.length > 0) {
      drift = this.analyzeDrift(testId, baseline.durationMs, runs.map((r) => r.durationMs));
    }

    const passed =
      results.length > 0 &&
      results.every((r) => r.status === "pass") &&
      !(drift?.drifting ?? false);
    const out: RunsCheckResult = { testId, results, passed };
    if (drift) out.drift = drift;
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
  analyzeDrift(testId: string, baselineMs: number, durationsMs: number[]): DriftAnalysis {
    const n = durationsMs.length;
    const meanMs = n === 0 ? 0 : durationsMs.reduce((s, v) => s + v, 0) / n;
    const maxMs = n === 0 ? 0 : Math.max(...durationsMs);
    const driftedRuns: number[] = [];
    durationsMs.forEach((d, i) => {
      if (computeDrift(baselineMs, d, this.config).exceeded) driftedRuns.push(i);
    });

    const change = n >= 3 ? slope(durationsMs) * (n - 1) : 0;
    const trendChangeRatio = baselineMs === 0 ? (change === 0 ? 0 : Math.sign(change) * Infinity) : change / baselineMs;
    const significant =
      Math.abs(change) > this.config.minDriftMs &&
      Math.abs(change) > baselineMs * this.config.timingToleranceRatio;
    const trend: DriftTrend = !significant ? "stable" : change > 0 ? "increasing" : "decreasing";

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
  async checkAll(
    samples: Array<{ testId: string; output: unknown; durationMs?: number }>
  ): Promise<RegressionCheckResult[]> {
    const results: RegressionCheckResult[] = [];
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
function cloneValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

/**
 * Create a regression checker.
 */
export function createRegressionChecker(options: RegressionCheckerOptions = {}): RegressionChecker {
  return new RegressionChecker(options);
}
