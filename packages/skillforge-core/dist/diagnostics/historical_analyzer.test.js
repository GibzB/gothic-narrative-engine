/**
 * Tests for the Historical Analyzer.
 *
 * **Validates: Requirements 4.4**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { HistoricalAnalyzer, analyzeHistory, createHistoricalAnalyzer, UNKNOWN_SKILL, } from "./historical_analyzer.js";
// ============================================================================
// Test Utilities
// ============================================================================
let counter = 0;
function rec(skill, testId, status, minute, opts = {}) {
    counter += 1;
    const record = {
        recordId: `r${counter}`,
        testId,
        timestamp: new Date(Date.UTC(2025, 0, 1, 0, minute)).toISOString(),
        testCase: { id: testId, name: `name-${testId}`, inputs: opts.inputs ?? { x: 1 } },
        output: null,
        status,
        evidenceType: opts.evidenceType ?? "correctness",
        metadata: { skillId: skill },
    };
    if (opts.errorMessage !== undefined) {
        record.errorMessage = opts.errorMessage;
    }
    return record;
}
// ============================================================================
// Empty evidence
// ============================================================================
test("empty evidence returns an empty successful report", () => {
    const report = analyzeHistory([]);
    assert.is(report.success, true);
    assert.is(report.totalRecords, 0);
    assert.equal(report.skills, []);
    assert.equal(report.skillsWithRecurringIssues, []);
    assert.equal(report.suggestions, []);
    assert.is(report.severity, "info");
});
// ============================================================================
// Grouping and failure rate
// ============================================================================
test("groups records by skill and computes failure rate", () => {
    const report = analyzeHistory([
        rec("a", "t1", "pass", 0),
        rec("a", "t1", "fail", 1, { inputs: { x: 2 } }),
        rec("a", "t2", "error", 2),
        rec("a", "t2", "pass", 3, { inputs: { x: 9 } }),
        rec("b", "t1", "pass", 4),
    ]);
    assert.is(report.totalRecords, 5);
    assert.equal(report.skills.map((s) => s.skill), ["a", "b"]);
    const a = report.skills[0];
    assert.is(a.totalRecords, 4);
    assert.equal(a.counts, { pass: 2, fail: 1, error: 1 });
    assert.is(a.failureRate, 0.5);
    assert.is(a.tests.length, 2);
    assert.is(report.skills[1].failureRate, 0);
});
test("records without skill metadata fall under unknown-skill", () => {
    const r = rec("x", "t1", "fail", 0);
    delete r.metadata;
    const report = analyzeHistory([r]);
    assert.is(report.skills[0].skill, UNKNOWN_SKILL);
});
test("custom skillResolver is used", () => {
    const report = analyzeHistory([rec("a", "t1", "pass", 0)], {
        skillResolver: () => "custom",
    });
    assert.is(report.skills[0].skill, "custom");
});
test("counts records by evidence type", () => {
    const report = analyzeHistory([
        rec("a", "t1", "pass", 0, { evidenceType: "violation" }),
        rec("a", "t1", "pass", 1, { evidenceType: "baseline" }),
        rec("a", "t1", "pass", 2),
    ]);
    assert.equal(report.skills[0].byEvidenceType, { correctness: 1, violation: 1, baseline: 1 });
});
// ============================================================================
// Threshold behaviour
// ============================================================================
test("skill above failure-rate threshold is flagged with severity", () => {
    const report = analyzeHistory([
        rec("bad", "t1", "fail", 0, { inputs: { x: 1 } }),
        rec("bad", "t2", "fail", 1, { inputs: { x: 2 } }),
        rec("bad", "t3", "fail", 2, { inputs: { x: 3 } }),
        rec("bad", "t4", "pass", 3),
        rec("good", "t1", "pass", 4),
        rec("good", "t1", "pass", 5),
        rec("good", "t1", "pass", 6),
    ]);
    assert.equal(report.skillsWithRecurringIssues.map((s) => s.skill), ["bad"]);
    const bad = report.skillsWithRecurringIssues[0];
    assert.is(bad.severity, "critical");
    assert.ok(bad.findings.length > 0);
    assert.ok(bad.suggestions.length > 0);
    assert.is(report.severity, "critical");
    assert.is(report.skills.find((s) => s.skill === "good").hasRecurringIssues, false);
});
test("failure-rate threshold is configurable", () => {
    const records = [
        rec("a", "t1", "fail", 0, { inputs: { x: 1 } }),
        rec("a", "t2", "pass", 1),
        rec("a", "t3", "pass", 2),
        rec("a", "t4", "pass", 3),
    ];
    assert.is(analyzeHistory(records).skills[0].hasRecurringIssues, false);
    const strict = analyzeHistory(records, { failureRateThreshold: 0.2 });
    assert.is(strict.skills[0].hasRecurringIssues, true);
    assert.is(strict.skills[0].severity, "medium");
});
test("minSamples prevents flagging on too few records", () => {
    const report = analyzeHistory([rec("a", "t1", "fail", 0), rec("a", "t2", "fail", 1)], {
        minSamples: 3,
    });
    assert.is(report.skills[0].hasRecurringIssues, false);
});
// ============================================================================
// Recurring failures
// ============================================================================
test("detects same input failing repeatedly", () => {
    const report = analyzeHistory([
        rec("a", "t1", "fail", 0, { inputs: { b: 2, a: 1 }, errorMessage: "boom" }),
        rec("a", "t1", "fail", 1, { inputs: { a: 1, b: 2 }, errorMessage: "boom" }),
        rec("a", "t1", "error", 2, { inputs: { a: 1, b: 2 }, errorMessage: "crash" }),
        rec("a", "t1", "pass", 3, { inputs: { a: 5 } }),
        rec("a", "t2", "pass", 4),
        rec("a", "t2", "pass", 5),
    ]);
    const a = report.skills[0];
    assert.is(a.recurringFailures.length, 1);
    const rf = a.recurringFailures[0];
    assert.is(rf.testId, "t1");
    assert.is(rf.occurrences, 3);
    assert.equal(rf.errorMessages, ["boom", "crash"]);
    assert.is(rf.alsoPassed, false);
    assert.is(a.hasRecurringIssues, true);
});
test("different failing inputs are not a recurring failure", () => {
    const report = analyzeHistory([
        rec("a", "t1", "fail", 0, { inputs: { x: 1 } }),
        rec("a", "t1", "fail", 1, { inputs: { x: 2 } }),
        rec("a", "t1", "pass", 2, { inputs: { x: 3 } }),
        rec("a", "t1", "pass", 3, { inputs: { x: 4 } }),
        rec("a", "t1", "pass", 4, { inputs: { x: 5 } }),
        rec("a", "t1", "pass", 5, { inputs: { x: 6 } }),
    ], { flakyMinTransitions: 99, failureRateThreshold: 0.9 });
    assert.is(report.skills[0].recurringFailures.length, 0);
    assert.is(report.skills[0].hasRecurringIssues, false);
});
test("recurringFailureThreshold is configurable", () => {
    const records = [
        rec("a", "t1", "fail", 0),
        rec("a", "t1", "fail", 1),
        rec("a", "t2", "pass", 2),
        rec("a", "t2", "pass", 3),
        rec("a", "t2", "pass", 4),
        rec("a", "t2", "pass", 5),
        rec("a", "t2", "pass", 6),
    ];
    assert.is(analyzeHistory(records).skills[0].recurringFailures.length, 1);
    assert.is(analyzeHistory(records, { recurringFailureThreshold: 3 }).skills[0].recurringFailures.length, 0);
});
// ============================================================================
// Flaky tests
// ============================================================================
test("detects flaky test that alternates pass and fail", () => {
    const report = analyzeHistory([
        rec("a", "t1", "pass", 0, { inputs: { n: 1 } }),
        rec("a", "t1", "fail", 1, { inputs: { n: 2 } }),
        rec("a", "t1", "pass", 2, { inputs: { n: 3 } }),
        rec("a", "t1", "fail", 3, { inputs: { n: 4 } }),
        rec("a", "t2", "pass", 4),
        rec("a", "t2", "pass", 5),
    ]);
    const a = report.skills[0];
    assert.is(a.flakyTests.length, 1);
    assert.is(a.flakyTests[0].testId, "t1");
    assert.is(a.flakyTests[0].transitions, 3);
    assert.is(a.flakyTests[0].flakinessScore, 1);
    assert.is(a.hasRecurringIssues, true);
});
test("a test that fails once then keeps passing is not flaky", () => {
    const report = analyzeHistory([
        rec("a", "t1", "fail", 0),
        rec("a", "t1", "pass", 1),
        rec("a", "t1", "pass", 2),
        rec("a", "t1", "pass", 3),
    ]);
    assert.is(report.skills[0].flakyTests.length, 0);
});
test("analysis orders records by timestamp, not input order", () => {
    const ordered = [
        rec("a", "t1", "pass", 0, { inputs: { n: 1 } }),
        rec("a", "t1", "pass", 1, { inputs: { n: 2 } }),
        rec("a", "t1", "fail", 2, { inputs: { n: 3 } }),
        rec("a", "t1", "fail", 3, { inputs: { n: 4 } }),
    ];
    const shuffled = [ordered[2], ordered[0], ordered[3], ordered[1]];
    // Chronologically: pass, pass, fail, fail -> a single transition, so not flaky.
    assert.is(analyzeHistory(shuffled).skills[0].flakyTests.length, 0);
});
// ============================================================================
// Trends
// ============================================================================
test("detects worsening trend", () => {
    const report = analyzeHistory([
        rec("a", "t1", "pass", 0, { inputs: { n: 1 } }),
        rec("a", "t1", "pass", 1, { inputs: { n: 2 } }),
        rec("a", "t1", "fail", 2, { inputs: { n: 3 } }),
        rec("a", "t1", "fail", 3, { inputs: { n: 4 } }),
    ]);
    const a = report.skills[0];
    assert.is(a.trend.trend, "worsening");
    assert.is(a.trend.earlierFailureRate, 0);
    assert.is(a.trend.laterFailureRate, 1);
    assert.is(a.trend.delta, 1);
    assert.ok(a.findings.some((f) => f.includes("increasing")));
});
test("detects improving trend", () => {
    const report = analyzeHistory([
        rec("a", "t1", "fail", 0, { inputs: { n: 1 } }),
        rec("a", "t1", "fail", 1, { inputs: { n: 2 } }),
        rec("a", "t1", "pass", 2, { inputs: { n: 3 } }),
        rec("a", "t1", "pass", 3, { inputs: { n: 4 } }),
    ]);
    assert.is(report.skills[0].trend.trend, "improving");
});
test("reports insufficient data for short histories", () => {
    const report = analyzeHistory([rec("a", "t1", "pass", 0), rec("a", "t1", "fail", 1)]);
    assert.is(report.skills[0].trend.trend, "insufficient-data");
});
test("unparseable timestamps do not throw", () => {
    const r = rec("a", "t1", "fail", 0);
    r.timestamp = "not-a-date";
    const report = analyzeHistory([r, rec("a", "t1", "pass", 1)]);
    assert.is(report.totalRecords, 2);
});
// ============================================================================
// Report shape and API
// ============================================================================
test("flagged skills are sorted most severe first", () => {
    const report = analyzeHistory([
        rec("mid", "t1", "fail", 0, { inputs: { n: 1 } }),
        rec("mid", "t2", "fail", 1, { inputs: { n: 2 } }),
        rec("mid", "t3", "pass", 2),
        rec("mid", "t4", "pass", 3),
        rec("worst", "t1", "fail", 4, { inputs: { n: 1 } }),
        rec("worst", "t2", "fail", 5, { inputs: { n: 2 } }),
        rec("worst", "t3", "fail", 6, { inputs: { n: 3 } }),
        rec("worst", "t4", "fail", 7, { inputs: { n: 4 } }),
    ]);
    assert.equal(report.skillsWithRecurringIssues.map((s) => s.skill), ["worst", "mid"]);
    assert.ok(report.suggestions[0].includes("worst"));
});
test("class and factory produce the same report", () => {
    const records = [rec("a", "t1", "fail", 0), rec("a", "t1", "fail", 1)];
    const viaClass = new HistoricalAnalyzer({ minSamples: 1 }).analyze(records);
    const viaFactory = createHistoricalAnalyzer({ minSamples: 1 }).analyze(records);
    assert.equal(viaClass, viaFactory);
});
test("does not mutate the input array", () => {
    const records = [rec("a", "t1", "pass", 5), rec("a", "t1", "fail", 1)];
    const copy = records.map((r) => r.recordId);
    analyzeHistory(records);
    assert.equal(records.map((r) => r.recordId), copy);
});
// ============================================================================
// Properties
// ============================================================================
const recordArb = fc
    .record({
    skill: fc.constantFrom("s1", "s2", "s3"),
    testId: fc.constantFrom("t1", "t2", "t3"),
    status: fc.constantFrom("pass", "fail", "error"),
    minute: fc.integer({ min: 0, max: 1000 }),
    x: fc.integer({ min: 0, max: 3 }),
})
    .map((v) => rec(v.skill, v.testId, v.status, v.minute, { inputs: { x: v.x } }));
test("property: counts and rates are consistent for any evidence", () => {
    fc.assert(fc.property(fc.array(recordArb, { maxLength: 40 }), (records) => {
        const report = analyzeHistory(records);
        assert.is(report.success, true);
        assert.is(report.totalRecords, records.length);
        let sum = 0;
        for (const s of report.skills) {
            sum += s.totalRecords;
            assert.is(s.counts.pass + s.counts.fail + s.counts.error, s.totalRecords);
            assert.ok(s.failureRate >= 0 && s.failureRate <= 1);
            for (const f of s.flakyTests) {
                assert.ok(f.flakinessScore > 0 && f.flakinessScore <= 1);
            }
            if (!s.hasRecurringIssues) {
                assert.is(s.severity, "info");
            }
        }
        assert.is(sum, records.length);
    }));
});
test("property: result does not depend on input order", () => {
    fc.assert(fc.property(fc.array(recordArb, { maxLength: 30 }), fc.integer({ min: 0, max: 29 }), (records, shift) => {
        // Make timestamps unique so order is fully determined by time.
        const unique = records.map((r, i) => ({
            ...r,
            timestamp: new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString(),
        }));
        const k = unique.length === 0 ? 0 : shift % unique.length;
        const rotated = [...unique.slice(k), ...unique.slice(0, k)];
        assert.equal(analyzeHistory(rotated), analyzeHistory(unique));
    }));
});
test.run();
//# sourceMappingURL=historical_analyzer.test.js.map