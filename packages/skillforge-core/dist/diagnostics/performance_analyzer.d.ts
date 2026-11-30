/**
 * Performance Analyzer
 *
 * Analyzes skill execution timing samples, computes timing statistics
 * (mean, p50, p95, max), flags metrics that exceed configured thresholds, and
 * produces a report with a remediation suggestion for every issue.
 *
 * The analyzer is a `Diagnostician`. Samples can be passed straight to
 * `analyze()`, or supplied with `setSamples()` so that `diagnose()` reports the
 * findings as a standard `DoctorReport`.
 *
 * Requirements: 4.1, 4.2
 *
 * @module skillforge-core/diagnostics/performance_analyzer
 */
import { Diagnostician } from "../base/index.js";
import type { HealthCheckResult } from "../types/index.js";
/** A single timed execution of a skill. */
export interface ExecutionSample {
    /** Identifier of the skill that was executed. */
    skillId: string;
    /** Wall-clock duration in milliseconds. Must be finite and >= 0. */
    durationMs: number;
    /** ISO timestamp of the execution (informational). */
    timestamp?: string;
}
/** Timing metrics that can be compared against a threshold. */
export type TimingMetric = "mean" | "p50" | "p95" | "max";
/** Severity of a performance issue. */
export type PerformanceSeverity = "warning" | "critical";
/** Limits for one metric, in milliseconds. A value above a limit raises an issue. */
export interface SeverityThresholds {
    /** Values above this raise a `warning`. */
    warningMs: number;
    /** Values above this raise a `critical` issue. Must be >= `warningMs`. */
    criticalMs: number;
}
/** Thresholds for every timing metric. */
export type PerformanceThresholds = Record<TimingMetric, SeverityThresholds>;
/** Default thresholds, in milliseconds. */
export declare const DEFAULT_PERFORMANCE_THRESHOLDS: Readonly<PerformanceThresholds>;
/** Analyzer configuration. */
export interface PerformanceAnalyzerConfig {
    /** Threshold overrides, merged per metric over the defaults. */
    thresholds?: Partial<Record<TimingMetric, SeverityThresholds>>;
    /** Per-skill threshold overrides, merged per metric over `thresholds`. */
    skillThresholds?: Record<string, Partial<Record<TimingMetric, SeverityThresholds>>>;
}
/** Timing statistics for one skill. All durations are in milliseconds. */
export interface TimingStatistics {
    count: number;
    min: number;
    mean: number;
    p50: number;
    p95: number;
    max: number;
}
/** A metric that exceeded its threshold. */
export interface PerformanceIssue {
    skillId: string;
    metric: TimingMetric;
    severity: PerformanceSeverity;
    /** Observed value in milliseconds. */
    observedMs: number;
    /** The threshold that was exceeded, in milliseconds. */
    thresholdMs: number;
    message: string;
    /** Suggested action for fixing the issue. */
    remediation: string;
}
/** Timing statistics and issues for one skill. */
export interface SkillPerformanceSummary {
    skillId: string;
    stats: TimingStatistics;
    issues: PerformanceIssue[];
}
/** Result of a performance analysis. */
export interface PerformanceReport {
    /** ISO timestamp of report creation. */
    generatedAt: string;
    /** Number of valid samples analyzed. */
    totalSamples: number;
    /** Number of samples skipped because the duration or skill id was invalid. */
    invalidSamples: number;
    /** One summary per skill, sorted by skill id. */
    skills: SkillPerformanceSummary[];
    /** All issues, critical first, then by skill id and metric. */
    issues: PerformanceIssue[];
    /** True when no issues were found. */
    healthy: boolean;
    /** One-line description of the outcome. */
    summary: string;
}
/**
 * Nearest-rank percentile of an ascending-sorted, non-empty array.
 *
 * @param sorted - Values sorted ascending
 * @param p - Percentile in (0, 100]
 */
export declare function percentile(sorted: readonly number[], p: number): number;
/**
 * Compute timing statistics for a non-empty list of durations.
 *
 * @param durationsMs - Durations in milliseconds (not modified)
 */
export declare function computeTimingStatistics(durationsMs: readonly number[]): TimingStatistics;
/**
 * Analyzes execution timing samples against configurable thresholds.
 *
 * @example
 * ```ts
 * const analyzer = new PerformanceAnalyzer({
 *   thresholds: { p95: { warningMs: 500, criticalMs: 2000 } },
 * });
 * const report = analyzer.analyze(samples);
 * ```
 */
export declare class PerformanceAnalyzer extends Diagnostician {
    protected readonly diagnosticianId = "performance-analyzer";
    protected readonly diagnosticianName = "PerformanceAnalyzer";
    private readonly thresholds;
    private readonly skillThresholds;
    private samples;
    /**
     * @param config - Optional threshold configuration
     * @throws SkillForgeError if any threshold is invalid
     */
    constructor(config?: PerformanceAnalyzerConfig);
    /** Set the samples that `diagnose()` will analyze. */
    setSamples(samples: readonly ExecutionSample[]): void;
    /**
     * Analyze samples and build a report.
     *
     * Samples with an empty skill id or a non-finite or negative duration are
     * skipped and counted in `invalidSamples`.
     */
    analyze(samples: readonly ExecutionSample[]): PerformanceReport;
    /** Thresholds in effect for a skill. */
    getThresholds(skillId: string): PerformanceThresholds;
    protected runChecks(): Promise<HealthCheckResult[]>;
    private findIssues;
}
/** Create a `PerformanceAnalyzer`. */
export declare function createPerformanceAnalyzer(config?: PerformanceAnalyzerConfig): PerformanceAnalyzer;
//# sourceMappingURL=performance_analyzer.d.ts.map