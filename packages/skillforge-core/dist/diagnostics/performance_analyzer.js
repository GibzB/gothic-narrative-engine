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
import { createValidationError } from "../utils/errors.js";
/** Default thresholds, in milliseconds. */
export const DEFAULT_PERFORMANCE_THRESHOLDS = Object.freeze({
    mean: Object.freeze({ warningMs: 1000, criticalMs: 5000 }),
    p50: Object.freeze({ warningMs: 1000, criticalMs: 5000 }),
    p95: Object.freeze({ warningMs: 2000, criticalMs: 10000 }),
    max: Object.freeze({ warningMs: 5000, criticalMs: 30000 }),
});
// ============================================================================
// Statistics
// ============================================================================
/**
 * Nearest-rank percentile of an ascending-sorted, non-empty array.
 *
 * @param sorted - Values sorted ascending
 * @param p - Percentile in (0, 100]
 */
export function percentile(sorted, p) {
    if (sorted.length === 0) {
        throw createValidationError("Cannot compute a percentile of an empty list", "sorted");
    }
    if (!(p > 0 && p <= 100)) {
        throw createValidationError("Percentile must be in (0, 100]", "p");
    }
    const rank = Math.ceil((p / 100) * sorted.length);
    return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}
/**
 * Compute timing statistics for a non-empty list of durations.
 *
 * @param durationsMs - Durations in milliseconds (not modified)
 */
export function computeTimingStatistics(durationsMs) {
    if (durationsMs.length === 0) {
        throw createValidationError("Cannot compute statistics of an empty list", "durationsMs");
    }
    const sorted = [...durationsMs].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, d) => acc + d, 0);
    return {
        count: sorted.length,
        min: sorted[0],
        mean: sum / sorted.length,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        max: sorted[sorted.length - 1],
    };
}
// ============================================================================
// Remediation
// ============================================================================
const METRIC_LABEL = {
    mean: "mean duration",
    p50: "median (p50) duration",
    p95: "95th percentile (p95) duration",
    max: "maximum duration",
};
const REMEDIATION = {
    mean: "The skill is slow on average. Profile its steps, remove redundant work, " +
        "cache repeated lookups, and run independent steps in parallel.",
    p50: "The typical run is slow. Check for slow I/O or network calls on the main path, " +
        "reduce the amount of data processed per call, and trim prompt or context size.",
    p95: "Tail latency is high. Look for intermittent causes such as cold starts, retries, " +
        "rate limiting, or large inputs. Add timeouts, bound retries, and warm up resources.",
    max: "At least one run was an extreme outlier. Inspect that execution for hangs or " +
        "unbounded loops, and add a hard timeout with a clear error.",
};
// ============================================================================
// Analyzer
// ============================================================================
const METRICS = ["mean", "p50", "p95", "max"];
function validateThresholds(thresholds, field) {
    if (thresholds === undefined)
        return;
    for (const metric of METRICS) {
        const t = thresholds[metric];
        if (t === undefined)
            continue;
        const ok = Number.isFinite(t.warningMs) &&
            Number.isFinite(t.criticalMs) &&
            t.warningMs >= 0 &&
            t.criticalMs >= t.warningMs;
        if (!ok) {
            throw createValidationError(`Invalid ${metric} threshold: warningMs and criticalMs must be finite, ` +
                "non-negative, and criticalMs must be >= warningMs", `${field}.${metric}`);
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
    diagnosticianId = "performance-analyzer";
    diagnosticianName = "PerformanceAnalyzer";
    thresholds;
    skillThresholds;
    samples = [];
    /**
     * @param config - Optional threshold configuration
     * @throws SkillForgeError if any threshold is invalid
     */
    constructor(config = {}) {
        super();
        validateThresholds(config.thresholds, "thresholds");
        for (const [skillId, overrides] of Object.entries(config.skillThresholds ?? {})) {
            validateThresholds(overrides, `skillThresholds.${skillId}`);
        }
        this.thresholds = { ...DEFAULT_PERFORMANCE_THRESHOLDS, ...config.thresholds };
        this.skillThresholds = config.skillThresholds ?? {};
    }
    /** Set the samples that `diagnose()` will analyze. */
    setSamples(samples) {
        this.samples = samples;
    }
    /**
     * Analyze samples and build a report.
     *
     * Samples with an empty skill id or a non-finite or negative duration are
     * skipped and counted in `invalidSamples`.
     */
    analyze(samples) {
        const bySkill = new Map();
        let invalidSamples = 0;
        let totalSamples = 0;
        for (const sample of samples) {
            const valid = typeof sample.skillId === "string" &&
                sample.skillId.length > 0 &&
                Number.isFinite(sample.durationMs) &&
                sample.durationMs >= 0;
            if (!valid) {
                invalidSamples++;
                continue;
            }
            totalSamples++;
            const list = bySkill.get(sample.skillId);
            if (list)
                list.push(sample.durationMs);
            else
                bySkill.set(sample.skillId, [sample.durationMs]);
        }
        if (invalidSamples > 0) {
            this.logger.warn(`Skipped ${invalidSamples} invalid execution sample(s)`);
        }
        const skills = [...bySkill.keys()]
            .sort()
            .map((skillId) => {
            const stats = computeTimingStatistics(bySkill.get(skillId));
            return { skillId, stats, issues: this.findIssues(skillId, stats) };
        });
        const issues = skills
            .flatMap((s) => s.issues)
            .sort((a, b) => Number(b.severity === "critical") - Number(a.severity === "critical") ||
            a.skillId.localeCompare(b.skillId) ||
            METRICS.indexOf(a.metric) - METRICS.indexOf(b.metric));
        const critical = issues.filter((i) => i.severity === "critical").length;
        const warnings = issues.length - critical;
        const summary = totalSamples === 0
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
    getThresholds(skillId) {
        return { ...this.thresholds, ...this.skillThresholds[skillId] };
    }
    async runChecks() {
        const report = this.analyze(this.samples);
        return report.skills.map((skill) => {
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
    findIssues(skillId, stats) {
        const thresholds = this.getThresholds(skillId);
        const issues = [];
        for (const metric of METRICS) {
            const observedMs = stats[metric];
            const { warningMs, criticalMs } = thresholds[metric];
            let severity;
            let thresholdMs;
            if (observedMs > criticalMs) {
                severity = "critical";
                thresholdMs = criticalMs;
            }
            else if (observedMs > warningMs) {
                severity = "warning";
                thresholdMs = warningMs;
            }
            else {
                continue;
            }
            issues.push({
                skillId,
                metric,
                severity,
                observedMs,
                thresholdMs,
                message: `Skill "${skillId}" ${METRIC_LABEL[metric]} is ${Math.round(observedMs)}ms, ` +
                    `above the ${severity} threshold of ${thresholdMs}ms ` +
                    `(${stats.count} sample${stats.count === 1 ? "" : "s"})`,
                remediation: REMEDIATION[metric],
            });
        }
        return issues;
    }
}
/** Create a `PerformanceAnalyzer`. */
export function createPerformanceAnalyzer(config) {
    return new PerformanceAnalyzer(config);
}
//# sourceMappingURL=performance_analyzer.js.map