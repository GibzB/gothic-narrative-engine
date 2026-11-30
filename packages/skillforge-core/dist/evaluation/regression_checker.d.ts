import type { EvidenceRecord, TestCase } from "../types/index.js";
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
export declare const DEFAULT_REGRESSION_CHECKER_CONFIG: RegressionCheckerConfig;
/** Options for constructing a checker. */
export interface RegressionCheckerOptions {
    store?: BaselineStore;
    config?: Partial<RegressionCheckerConfig>;
    /** Clock for record timestamps. Defaults to `() => new Date()`. */
    now?: () => Date;
}
/**
 * Default baseline store. Holds records in a Map; contents are lost with the process.
 */
export declare class InMemoryBaselineStore implements BaselineStore {
    private readonly records;
    get(testId: string): Promise<EvidenceRecord | undefined>;
    set(record: EvidenceRecord): Promise<void>;
    delete(testId: string): Promise<boolean>;
    list(): Promise<EvidenceRecord[]>;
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
export declare function diffValues(expected: unknown, actual: unknown, ignoreFields?: readonly string[]): FieldDifference[];
/**
 * Checks tool responses against stored baselines.
 */
export declare class RegressionChecker {
    readonly config: RegressionCheckerConfig;
    private readonly store;
    private readonly now;
    constructor(options?: RegressionCheckerOptions);
    /**
     * Store the output (and optional duration) of a test case as its baseline.
     * Replaces any existing baseline for the same test id.
     *
     * @returns The stored baseline record (`evidenceType: "baseline"`)
     */
    recordBaseline(testCase: TestCase, output: unknown, durationMs?: number): Promise<EvidenceRecord>;
    /** Get the stored baseline for a test id. */
    getBaseline(testId: string): Promise<EvidenceRecord | undefined>;
    /** Remove a baseline. Returns true if one existed. */
    removeBaseline(testId: string): Promise<boolean>;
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
    check(testId: string, output: unknown, durationMs?: number): Promise<RegressionCheckResult>;
    /**
     * Check several runs of one test and analyse timing drift across them.
     */
    checkRuns(testId: string, runs: RunSample[]): Promise<RunsCheckResult>;
    /**
     * Summarise a series of durations against a baseline duration.
     *
     * A run is "drifted" when it exceeds the single-run tolerance. The trend is
     * "increasing" when the fitted line rises by more than the tolerance
     * (ratio and absolute floor) from first to last run, and "decreasing" for the
     * mirror case. Runs in a gradual slowdown can each pass individually while the
     * trend still flags them.
     */
    analyzeDrift(testId: string, baselineMs: number, durationsMs: number[]): DriftAnalysis;
    /**
     * Check many tests at once. Each entry is compared with its own baseline.
     */
    checkAll(samples: Array<{
        testId: string;
        output: unknown;
        durationMs?: number;
    }>): Promise<RegressionCheckResult[]>;
}
/**
 * Create a regression checker.
 */
export declare function createRegressionChecker(options?: RegressionCheckerOptions): RegressionChecker;
//# sourceMappingURL=regression_checker.d.ts.map