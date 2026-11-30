/**
 * Tests for the Performance Analyzer.
 *
 * Covers timing statistics, threshold flagging with severity levels,
 * remediation suggestions, configuration validation, and Diagnostician integration.
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { PerformanceAnalyzer, computeTimingStatistics, percentile, createPerformanceAnalyzer, DEFAULT_PERFORMANCE_THRESHOLDS, } from "./performance_analyzer.js";
function samples(skillId, durations) {
    return durations.map((durationMs) => ({ skillId, durationMs }));
}
// ============================================================================
// Statistics
// ============================================================================
test("computeTimingStatistics - computes mean, p50, p95, min and max", () => {
    const durations = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    const stats = computeTimingStatistics(durations.reverse());
    assert.is(stats.count, 100);
    assert.is(stats.min, 1);
    assert.is(stats.max, 100);
    assert.is(stats.mean, 50.5);
    assert.is(stats.p50, 50);
    assert.is(stats.p95, 95);
});
test("computeTimingStatistics - single sample gives the same value for every metric", () => {
    const stats = computeTimingStatistics([42]);
    assert.equal(stats, { count: 1, min: 42, mean: 42, p50: 42, p95: 42, max: 42 });
});
test("computeTimingStatistics - does not modify its input", () => {
    const input = [3, 1, 2];
    computeTimingStatistics(input);
    assert.equal(input, [3, 1, 2]);
});
test("computeTimingStatistics - throws on empty input", () => {
    assert.throws(() => computeTimingStatistics([]));
});
test("percentile - uses nearest rank and rejects out-of-range values", () => {
    assert.is(percentile([10, 20, 30, 40], 50), 20);
    assert.is(percentile([10, 20, 30, 40], 100), 40);
    assert.throws(() => percentile([1], 0));
    assert.throws(() => percentile([1], 101));
    assert.throws(() => percentile([], 50));
});
// ============================================================================
// Issue flagging
// ============================================================================
test("analyze - reports healthy when all metrics are under thresholds", () => {
    const report = new PerformanceAnalyzer().analyze(samples("fast", [10, 20, 30]));
    assert.is(report.healthy, true);
    assert.is(report.issues.length, 0);
    assert.is(report.totalSamples, 3);
    assert.is(report.skills.length, 1);
    assert.match(report.summary, "No performance issues");
});
test("analyze - flags a warning when a metric exceeds the warning threshold only", () => {
    const analyzer = new PerformanceAnalyzer({
        thresholds: { max: { warningMs: 100, criticalMs: 1000 } },
    });
    const report = analyzer.analyze(samples("s", [10, 20, 150]));
    const issue = report.issues.find((i) => i.metric === "max");
    assert.ok(issue);
    assert.is(issue.severity, "warning");
    assert.is(issue.observedMs, 150);
    assert.is(issue.thresholdMs, 100);
    assert.is(report.healthy, false);
});
test("analyze - flags critical when a metric exceeds the critical threshold", () => {
    const analyzer = new PerformanceAnalyzer({
        thresholds: { max: { warningMs: 100, criticalMs: 1000 } },
    });
    const issue = analyzer.analyze(samples("s", [10, 2000])).issues.find((i) => i.metric === "max");
    assert.ok(issue);
    assert.is(issue.severity, "critical");
    assert.is(issue.thresholdMs, 1000);
});
test("analyze - a value equal to the threshold is not flagged", () => {
    const analyzer = new PerformanceAnalyzer({
        thresholds: { max: { warningMs: 100, criticalMs: 200 } },
    });
    const report = analyzer.analyze(samples("s", [100]));
    assert.is(report.issues.filter((i) => i.metric === "max").length, 0);
});
test("analyze - every issue has a non-empty remediation and message", () => {
    const report = new PerformanceAnalyzer().analyze(samples("slow", [60000, 70000, 80000]));
    assert.is(report.issues.length, 4); // mean, p50, p95, max
    for (const issue of report.issues) {
        assert.ok(issue.remediation.length > 0);
        assert.match(issue.message, "slow");
        assert.is(issue.severity, "critical");
    }
});
test("analyze - groups samples per skill and sorts issues critical first", () => {
    const analyzer = new PerformanceAnalyzer({
        thresholds: { max: { warningMs: 100, criticalMs: 1000 } },
    });
    const report = analyzer.analyze([
        ...samples("b-skill", [150]),
        ...samples("a-skill", [5000]),
        ...samples("c-skill", [5]),
    ]);
    assert.equal(report.skills.map((s) => s.skillId), ["a-skill", "b-skill", "c-skill"]);
    const maxIssues = report.issues.filter((i) => i.metric === "max");
    assert.is(maxIssues[0]?.skillId, "a-skill");
    assert.is(maxIssues[0]?.severity, "critical");
    assert.is(report.issues[0]?.severity, "critical");
    assert.is(report.skills[2]?.issues.length, 0);
});
test("analyze - per-skill thresholds override global thresholds", () => {
    const analyzer = new PerformanceAnalyzer({
        skillThresholds: { "batch-job": { max: { warningMs: 60000, criticalMs: 120000 } } },
    });
    const report = analyzer.analyze([
        ...samples("batch-job", [20000]),
        ...samples("other", [20000]),
    ]);
    const batch = report.skills.find((s) => s.skillId === "batch-job");
    const other = report.skills.find((s) => s.skillId === "other");
    assert.is(batch?.issues.some((i) => i.metric === "max"), false);
    assert.is(other?.issues.some((i) => i.metric === "max"), true);
});
test("analyze - skips invalid samples and counts them", () => {
    const report = new PerformanceAnalyzer().analyze([
        { skillId: "s", durationMs: 10 },
        { skillId: "s", durationMs: -1 },
        { skillId: "s", durationMs: Number.NaN },
        { skillId: "s", durationMs: Number.POSITIVE_INFINITY },
        { skillId: "", durationMs: 5 },
    ]);
    assert.is(report.totalSamples, 1);
    assert.is(report.invalidSamples, 4);
});
test("analyze - empty input yields an empty healthy report", () => {
    const report = new PerformanceAnalyzer().analyze([]);
    assert.is(report.totalSamples, 0);
    assert.is(report.skills.length, 0);
    assert.is(report.healthy, true);
    assert.match(report.summary, "No valid execution samples");
});
// ============================================================================
// Configuration
// ============================================================================
test("constructor - rejects thresholds where critical is below warning", () => {
    assert.throws(() => new PerformanceAnalyzer({ thresholds: { mean: { warningMs: 500, criticalMs: 100 } } }));
});
test("constructor - rejects non-finite or negative thresholds", () => {
    assert.throws(() => new PerformanceAnalyzer({ thresholds: { p95: { warningMs: -1, criticalMs: 10 } } }));
    assert.throws(() => new PerformanceAnalyzer({
        skillThresholds: { s: { p50: { warningMs: 1, criticalMs: Number.NaN } } },
    }));
});
test("getThresholds - merges overrides over defaults", () => {
    const analyzer = createPerformanceAnalyzer({
        thresholds: { mean: { warningMs: 1, criticalMs: 2 } },
    });
    const t = analyzer.getThresholds("any");
    assert.equal(t.mean, { warningMs: 1, criticalMs: 2 });
    assert.equal(t.p95, DEFAULT_PERFORMANCE_THRESHOLDS.p95);
});
// ============================================================================
// Diagnostician integration
// ============================================================================
test("diagnose - returns a DoctorReport with remediation for slow skills", async () => {
    const analyzer = new PerformanceAnalyzer();
    analyzer.setSamples([...samples("slow", [60000]), ...samples("fast", [10])]);
    const doctor = await analyzer.diagnose();
    assert.is(doctor.healthy, false);
    assert.is(doctor.checks.length, 2);
    const slow = doctor.checks.find((c) => c.component === "performance:slow");
    const fast = doctor.checks.find((c) => c.component === "performance:fast");
    assert.is(slow?.healthy, false);
    assert.ok(slow?.remediation && slow.remediation.length > 0);
    assert.is(fast?.healthy, true);
});
test.run();
//# sourceMappingURL=performance_analyzer.test.js.map