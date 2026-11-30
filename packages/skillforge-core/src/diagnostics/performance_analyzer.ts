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
import { createValidationError } from "../utils/errors.js";

// ============================================================================
// Types
// ============================================================================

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
export const DEFAULT_PERFORMANCE_THRESHOLDS: Readonly<PerformanceThresholds> = Object.freeze({
  mean: Object.freeze({ warningMs: 1000, criticalMs: 5000 }),
  p50: Object.freeze({ warningMs: 1000, criticalMs: 5000 }),
  p95: Object.freeze({ warningMs: 2000, criticalMs: 10000 }),
  max: Object.freeze({ warningMs: 5000, criticalMs: 30000 }),
});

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

// ============================================================================
// Statistics
// ============================================================================

/**
 * Nearest-rank percentile of an ascending-sorted, non-empty array.
 *
 * @param sorted - Values sorted ascending
 * @param p - Percentile in (0, 100]
 */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    throw createValidationError("Cannot compute a percentile of an empty list", "sorted");
  }
  if (!(p > 0 && p <= 100)) {
    throw createValidationError("Percentile must be in (0, 100]", "p");
  }
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] as number;
}

/**
 * Compute timing statistics for a non-empty list of durations.
 *
 * @param durationsMs - Durations in milliseconds (not modified)
 */
export function computeTimingStatistics(durationsMs: readonly number[]): TimingStatistics {
  if (durationsMs.length === 0) {
    throw createValidationError("Cannot compute statistics of an empty list", "durationsMs");
  }
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, d) => acc + d, 0);
  return {
    count: sorted.length,
    min: sorted[0] as number,
    mean: sum / sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1] as number,
  };
}

// ============================================================================
// Remediation
// ============================================================================

const METRIC_LABEL: Record<TimingMetric, string> = {
  mean: "mean duration",
  p50: "median (p50) duration",
  p95: "95th percentile (p95) duration",
  max: "maximum duration",
};

const REMEDIATION: Record<TimingMetric, string> = {
  mean:
    "The skill is slow on average. Profile its steps, remove redundant work, " +
    "cache repeated lookups, and run independent steps in parallel.",
  p50:
    "The typical run is slow. Check for slow I/O or network calls on the main path, " +
    "reduce the amount of data processed per call, and trim prompt or context size.",
  p95:
    "Tail latency is high. Look for intermittent causes such as cold starts, retries, " +
    "rate limiting, or large inputs. Add timeouts, bound retries, and warm up resources.",
  max:
    "At least one run was an extreme outlier. Inspect that execution for hangs or " +
    "unbounded loops, and add a hard timeout with a clear error.",
};

// ============================================================================
// Analyzer
// ============================================================================

const METRICS: readonly TimingMetric[] = ["mean", "p50", "p95", "max"];

function validateThresholds(
  thresholds: Partial<Record<TimingMetric, SeverityThresholds>> | undefined,
  field: string
): void {
  if (thresholds === undefined) return;
  for (const metric of METRICS) {
    const t = thresholds[metric];
    if (t === undefined) continue;
    const ok =
      Number.isFinite(t.warningMs) &&
      Number.isFinite(t.criticalMs) &&
      t.warningMs >= 0 &&
      t.criticalMs >= t.warningMs;
    if (!ok) {
      throw createValidationError(
        `Invalid ${metric} threshold: warningMs and criticalMs must be finite, ` +
          "non-negative, and criticalMs must be >= warningMs",
        `${field}.${metric}`
      );
    }
  }
}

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
export class PerformanceAnalyzer extends Diagnostician {
  protected readonly diagnosticianId = "performance-analyzer";
  protected readonly diagnosticianName = "PerformanceAnalyzer";

  private readonly thresholds: PerformanceThresholds;
  private readonly skillThresholds: Record<
    string,
    Partial<Record<TimingMetric, SeverityThresholds>>
  >;
  private samples: readonly ExecutionSample[] = [];

  /**
   * @param config - Optional threshold configuration
   * @throws SkillForgeError if any threshold is invalid
   */
  constructor(config: PerformanceAnalyzerConfig = {}) {
    super();
    validateThresholds(config.thresholds, "thresholds");
    for (const [skillId, overrides] of Object.entries(config.skillThresholds ?? {})) {
      validateThresholds(overrides, `skillThresholds.${skillId}`);
    }
    this.thresholds = { ...DEFAULT_PERFORMANCE_THRESHOLDS, ...config.thresholds };
    this.skillThresholds = config.skillThresholds ?? {};
  }

  /** Set the samples that `diagnose()` will analyze. */
  public setSamples(samples: readonly ExecutionSample[]): void {
    this.samples = samples;
  }

  /**
   * Analyze samples and build a report.
   *
   * Samples with an empty skill id or a non-finite or negative duration are
   * skipped and counted in `invalidSamples`.
   */
  public analyze(samples: readonly ExecutionSample[]): PerformanceReport {
    const bySkill = new Map<string, number[]>();
    let invalidSamples = 0;
    let totalSamples = 0;

    for (const sample of samples) {
      const valid =
        typeof sample.skillId === "string" &&
        sample.skillId.length > 0 &&
        Number.isFinite(sample.durationMs) &&
        sample.durationMs >= 0;
      if (!valid) {
        invalidSamples++;
        continue;
      }
      totalSamples++;
      const list = bySkill.get(sample.skillId);
      if (list) list.push(sample.durationMs);
      else bySkill.set(sample.skillId, [sample.durationMs]);
    }

    if (invalidSamples > 0) {
      this.logger.warn(`Skipped ${invalidSamples} invalid execution sample(s)`);
    }

    const skills: SkillPerformanceSummary[] = [...bySkill.keys()]
      .sort()
      .map((skillId) => {
        const stats = computeTimingStatistics(bySkill.get(skillId) as number[]);
        return { skillId, stats, issues: this.findIssues(skillId, stats) };
      });

    const issues = skills
      .flatMap((s) => s.issues)
      .sort(
        (a, b) =>
          Number(b.severity === "critical") - Number(a.severity === "critical") ||
          a.skillId.localeCompare(b.skillId) ||
          METRICS.indexOf(a.metric) - METRICS.indexOf(b.metric)
      );

    const critical = issues.filter((i) => i.severity === "critical").length;
    const warnings = issues.length - critical;
    const summary =
      totalSamples === 0
        ? "No valid execution samples to analyze"
        : issues.length === 0
          ? `No performance issues found across ${skills.length} skill(s)`
          : `${issues.length} performance issue(s) found (${critical} critical, ${warnings} warning)`;

    this.logger.info(summary);

    return {
      generatedAt: new Date().toISOString(),
      totalSamples,
      invalidSamples,
      skills,
      issues,
      healthy: issues.length === 0,
      summary,
    };
  }

  /** Thresholds in effect for a skill. */
  public getThresholds(skillId: string): PerformanceThresholds {
    return { ...this.thresholds, ...this.skillThresholds[skillId] };
  }

  protected async runChecks(): Promise<HealthCheckResult[]> {
    const report = this.analyze(this.samples);
    return report.skills.map((skill): HealthCheckResult => {
      if (skill.issues.length === 0) {
        return { component: `performance:${skill.skillId}`, healthy: true };
      }
      return {
        component: `performance:${skill.skillId}`,
        healthy: false,
        error: skill.issues.map((i) => i.message).join("; "),
        remediation: [...new Set(skill.issues.map((i) => i.remediation))].join(" "),
      };
    });
  }

  private findIssues(skillId: string, stats: TimingStatistics): PerformanceIssue[] {
    const thresholds = this.getThresholds(skillId);
    const issues: PerformanceIssue[] = [];
    for (const metric of METRICS) {
      const observedMs = stats[metric];
      const { warningMs, criticalMs } = thresholds[metric];
      let severity: PerformanceSeverity;
      let thresholdMs: number;
      if (observedMs > criticalMs) {
        severity = "critical";
        thresholdMs = criticalMs;
      } else if (observedMs > warningMs) {
        severity = "warning";
        thresholdMs = warningMs;
      } else {
        continue;
      }
      issues.push({
        skillId,
        metric,
        severity,
        observedMs,
        thresholdMs,
        message:
          `Skill "${skillId}" ${METRIC_LABEL[metric]} is ${Math.round(observedMs)}ms, ` +
          `above the ${severity} threshold of ${thresholdMs}ms ` +
          `(${stats.count} sample${stats.count === 1 ? "" : "s"})`,
        remediation: REMEDIATION[metric],
      });
    }
    return issues;
  }
}

/** Create a `PerformanceAnalyzer`. */
export function createPerformanceAnalyzer(
  config?: PerformanceAnalyzerConfig
): PerformanceAnalyzer {
  return new PerformanceAnalyzer(config);
}
