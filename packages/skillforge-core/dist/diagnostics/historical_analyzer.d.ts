/**
 * Historical Analyzer.
 *
 * Analyzes past test evidence for failure patterns and identifies skills with
 * recurring issues (Requirement 4.4).
 *
 * Per skill, the analyzer computes:
 * - failure rate (fail + error records over all records)
 * - flaky tests (a test whose status alternates between pass and fail)
 * - recurring failures (the same test failing repeatedly on the same input)
 * - a failure-rate trend over time
 *
 * The analyzer is pure and deterministic. With no evidence it returns an empty,
 * successful report.
 *
 * @module diagnostics/historical_analyzer
 */
import type { EvidenceRecord, EvidenceType } from "../types/index.js";
/** Severity of a finding. Ordered from least to most severe. */
export type HistoricalSeverity = "info" | "low" | "medium" | "high" | "critical";
/** Direction of the failure-rate trend over time. */
export type FailureTrend = "improving" | "worsening" | "stable" | "insufficient-data";
/** Configuration for the historical analyzer. */
export interface HistoricalAnalyzerConfig {
    /**
     * Failure rate (0..1) at or above which a skill is flagged, provided it has at
     * least `minSamples` records. Default 0.3.
     */
    failureRateThreshold: number;
    /**
     * Minimum number of times the same test must fail on the same input to be
     * reported as a recurring failure. Default 2.
     */
    recurringFailureThreshold: number;
    /** Minimum number of records before a skill's failure rate is judged. Default 3. */
    minSamples: number;
    /**
     * Minimum number of pass/fail alternations in a test's history to call it flaky.
     * Default 2.
     */
    flakyMinTransitions: number;
    /**
     * Minimum records needed to compute a trend. The records are split into an
     * earlier half and a later half. Default 4.
     */
    trendMinSamples: number;
    /**
     * Change in failure rate between the halves (0..1) needed to call the trend
     * improving or worsening. Default 0.15.
     */
    trendDelta: number;
    /**
     * Maps a record to its skill name. Defaults to `metadata.skillId`, then
     * `metadata.skillName`, then `metadata.skill`, then "unknown-skill".
     */
    skillResolver?: (record: EvidenceRecord) => string;
}
/** Default analyzer configuration. */
export declare const DEFAULT_HISTORICAL_ANALYZER_CONFIG: Readonly<HistoricalAnalyzerConfig>;
/** Fallback skill name when a record carries no skill metadata. */
export declare const UNKNOWN_SKILL = "unknown-skill";
/** Counts of records by status. */
export interface StatusCounts {
    pass: number;
    fail: number;
    error: number;
}
/** The same test failing repeatedly on the same input. */
export interface RecurringFailure {
    testId: string;
    testName: string;
    /** The failing inputs shared by every occurrence. */
    inputs: Record<string, unknown>;
    /** Number of failing records for this test and input. */
    occurrences: number;
    /** Timestamp of the earliest occurrence. */
    firstSeen: string;
    /** Timestamp of the latest occurrence. */
    lastSeen: string;
    /** Up to three distinct error messages seen across occurrences. */
    errorMessages: string[];
    /** Whether the same test also passed on this input at some point. */
    alsoPassed: boolean;
}
/** A test whose status alternates between pass and fail. */
export interface FlakyTest {
    testId: string;
    testName: string;
    /** Total records for the test. */
    runs: number;
    /** Number of pass/fail alternations in chronological order. */
    transitions: number;
    /** Alternations divided by the maximum possible (runs - 1), 0..1. */
    flakinessScore: number;
}
/** Failure statistics for one test. */
export interface TestHistory {
    testId: string;
    testName: string;
    total: number;
    counts: StatusCounts;
    failureRate: number;
}
/** Failure-rate trend for a skill. */
export interface TrendAnalysis {
    trend: FailureTrend;
    /** Failure rate in the earlier half of the history, or undefined if not computed. */
    earlierFailureRate?: number;
    /** Failure rate in the later half of the history, or undefined if not computed. */
    laterFailureRate?: number;
    /** later - earlier. Positive means more failures recently. */
    delta?: number;
}
/** Full history analysis for one skill. */
export interface SkillHistory {
    skill: string;
    totalRecords: number;
    counts: StatusCounts;
    /** Records by evidence type. */
    byEvidenceType: Record<EvidenceType, number>;
    /** (fail + error) / total, 0..1. */
    failureRate: number;
    tests: TestHistory[];
    flakyTests: FlakyTest[];
    recurringFailures: RecurringFailure[];
    trend: TrendAnalysis;
    /** Whether this skill exceeds the configured thresholds. */
    hasRecurringIssues: boolean;
    /** "info" when the skill has no recurring issues. */
    severity: HistoricalSeverity;
    /** Human-readable reasons the skill was flagged. */
    findings: string[];
    suggestions: string[];
}
/** Result of analyzing historical evidence. */
export interface HistoricalAnalysisReport {
    /** Always true: analysis does not fail on empty or unusual input. */
    success: true;
    totalRecords: number;
    /** Every skill seen in the evidence, sorted by name. */
    skills: SkillHistory[];
    /** Skills with recurring issues, most severe first. */
    skillsWithRecurringIssues: SkillHistory[];
    /** Highest severity among flagged skills, "info" if none. */
    severity: HistoricalSeverity;
    /** Report-level suggestions. Empty when there is nothing to report. */
    suggestions: string[];
}
/**
 * Analyzes historical evidence records for failure patterns.
 */
export declare class HistoricalAnalyzer {
    private readonly config;
    constructor(config?: Partial<HistoricalAnalyzerConfig>);
    /**
     * Analyze past evidence.
     *
     * @param records - Past evidence records, in any order
     * @returns A report. With no records, the report is empty and successful.
     */
    analyze(records: readonly EvidenceRecord[]): HistoricalAnalysisReport;
    private analyzeSkill;
    private findFlaky;
    private findRecurring;
    private computeTrend;
    /** Decide whether a skill is flagged, and set severity, findings and suggestions. */
    private assess;
}
/** Create a historical analyzer. */
export declare function createHistoricalAnalyzer(config?: Partial<HistoricalAnalyzerConfig>): HistoricalAnalyzer;
/** Analyze historical evidence with an optional configuration. */
export declare function analyzeHistory(records: readonly EvidenceRecord[], config?: Partial<HistoricalAnalyzerConfig>): HistoricalAnalysisReport;
//# sourceMappingURL=historical_analyzer.d.ts.map