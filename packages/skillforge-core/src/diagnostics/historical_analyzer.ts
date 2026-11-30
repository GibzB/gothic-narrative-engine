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
import type { EvidenceRecord, EvidenceStatus, EvidenceType } from "../types/index.js";

// ============================================================================
// Types
// ============================================================================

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
export const DEFAULT_HISTORICAL_ANALYZER_CONFIG: Readonly<HistoricalAnalyzerConfig> = {
  failureRateThreshold: 0.3,
  recurringFailureThreshold: 2,
  minSamples: 3,
  flakyMinTransitions: 2,
  trendMinSamples: 4,
  trendDelta: 0.15,
};

/** Fallback skill name when a record carries no skill metadata. */
export const UNKNOWN_SKILL = "unknown-skill";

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

// ============================================================================
// Helpers
// ============================================================================

const SEVERITY_ORDER: Record<HistoricalSeverity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function maxSeverity(a: HistoricalSeverity, b: HistoricalSeverity): HistoricalSeverity {
  return SEVERITY_ORDER[a] >= SEVERITY_ORDER[b] ? a : b;
}

function isFailure(status: EvidenceStatus): boolean {
  return status === "fail" || status === "error";
}

/** JSON with sorted object keys so equal inputs produce equal strings. */
function stableStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  const walk = (v: unknown): unknown => {
    if (v === null || typeof v !== "object") {
      return typeof v === "bigint" ? v.toString() : v;
    }
    if (seen.has(v)) {
      return "[Circular]";
    }
    seen.add(v);
    if (Array.isArray(v)) {
      return v.map(walk);
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(v).sort()) {
      out[key] = walk((v as Record<string, unknown>)[key]);
    }
    return out;
  };
  return JSON.stringify(walk(value)) ?? "undefined";
}

function defaultSkillResolver(record: EvidenceRecord): string {
  const meta = record.metadata;
  if (meta !== undefined) {
    for (const key of ["skillId", "skillName", "skill"]) {
      const value = meta[key];
      if (typeof value === "string" && value.length > 0) {
        return value;
      }
    }
  }
  return UNKNOWN_SKILL;
}

function emptyCounts(): StatusCounts {
  return { pass: 0, fail: 0, error: 0 };
}

function rate(failures: number, total: number): number {
  return total === 0 ? 0 : failures / total;
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

interface IndexedRecord {
  record: EvidenceRecord;
  index: number;
  time: number;
}

/**
 * Sort chronologically. Records with unparseable timestamps keep their input order
 * and sort after dated records.
 */
function sortChronologically(records: readonly EvidenceRecord[]): IndexedRecord[] {
  const indexed = records.map((record, index) => ({
    record,
    index,
    time: Date.parse(record.timestamp),
  }));
  return indexed.sort((a, b) => {
    const aBad = Number.isNaN(a.time);
    const bBad = Number.isNaN(b.time);
    if (aBad !== bBad) {
      return aBad ? 1 : -1;
    }
    if (!aBad && a.time !== b.time) {
      return a.time - b.time;
    }
    return a.index - b.index;
  });
}

// ============================================================================
// Analyzer
// ============================================================================

/**
 * Analyzes historical evidence records for failure patterns.
 */
export class HistoricalAnalyzer {
  private readonly config: HistoricalAnalyzerConfig;

  constructor(config: Partial<HistoricalAnalyzerConfig> = {}) {
    const merged: HistoricalAnalyzerConfig = { ...DEFAULT_HISTORICAL_ANALYZER_CONFIG };
    for (const [key, value] of Object.entries(config)) {
      if (value !== undefined) {
        (merged as unknown as Record<string, unknown>)[key] = value;
      }
    }
    this.config = merged;
  }

  /**
   * Analyze past evidence.
   *
   * @param records - Past evidence records, in any order
   * @returns A report. With no records, the report is empty and successful.
   */
  analyze(records: readonly EvidenceRecord[]): HistoricalAnalysisReport {
    if (records.length === 0) {
      return {
        success: true,
        totalRecords: 0,
        skills: [],
        skillsWithRecurringIssues: [],
        severity: "info",
        suggestions: [],
      };
    }

    const resolve = this.config.skillResolver ?? defaultSkillResolver;
    const bySkill = new Map<string, EvidenceRecord[]>();
    for (const record of records) {
      const skill = resolve(record);
      const list = bySkill.get(skill);
      if (list === undefined) {
        bySkill.set(skill, [record]);
      } else {
        list.push(record);
      }
    }

    const skills = [...bySkill.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([skill, list]) => this.analyzeSkill(skill, list));

    const flagged = skills
      .filter((s) => s.hasRecurringIssues)
      .sort(
        (a, b) =>
          SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] ||
          b.failureRate - a.failureRate ||
          (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0)
      );

    let severity: HistoricalSeverity = "info";
    for (const s of flagged) {
      severity = maxSeverity(severity, s.severity);
    }

    const suggestions: string[] = [];
    if (flagged.length > 0) {
      suggestions.push(
        `Review ${flagged.length} skill(s) with recurring issues, starting with "${flagged[0]!.skill}".`
      );
    }

    return {
      success: true,
      totalRecords: records.length,
      skills,
      skillsWithRecurringIssues: flagged,
      severity,
      suggestions,
    };
  }

  private analyzeSkill(skill: string, records: readonly EvidenceRecord[]): SkillHistory {
    const ordered = sortChronologically(records);

    const counts = emptyCounts();
    const byEvidenceType: Record<EvidenceType, number> = {
      correctness: 0,
      violation: 0,
      baseline: 0,
    };
    for (const { record } of ordered) {
      counts[record.status] += 1;
      byEvidenceType[record.evidenceType] += 1;
    }
    const total = ordered.length;
    const failureRate = rate(counts.fail + counts.error, total);

    // Group by test, preserving chronological order within each group.
    const byTest = new Map<string, IndexedRecord[]>();
    for (const item of ordered) {
      const list = byTest.get(item.record.testId);
      if (list === undefined) {
        byTest.set(item.record.testId, [item]);
      } else {
        list.push(item);
      }
    }

    const tests: TestHistory[] = [];
    const flakyTests: FlakyTest[] = [];
    const recurringFailures: RecurringFailure[] = [];

    for (const [testId, items] of byTest) {
      const testCounts = emptyCounts();
      for (const { record } of items) {
        testCounts[record.status] += 1;
      }
      const testName = items[items.length - 1]!.record.testCase?.name ?? testId;
      tests.push({
        testId,
        testName,
        total: items.length,
        counts: testCounts,
        failureRate: rate(testCounts.fail + testCounts.error, items.length),
      });

      const flaky = this.findFlaky(testId, testName, items);
      if (flaky !== undefined) {
        flakyTests.push(flaky);
      }
      recurringFailures.push(...this.findRecurring(testId, testName, items));
    }

    tests.sort((a, b) => b.failureRate - a.failureRate || (a.testId < b.testId ? -1 : 1));
    flakyTests.sort((a, b) => b.flakinessScore - a.flakinessScore);
    recurringFailures.sort((a, b) => b.occurrences - a.occurrences);

    const trend = this.computeTrend(ordered);

    const history: SkillHistory = {
      skill,
      totalRecords: total,
      counts,
      byEvidenceType,
      failureRate,
      tests,
      flakyTests,
      recurringFailures,
      trend,
      hasRecurringIssues: false,
      severity: "info",
      findings: [],
      suggestions: [],
    };
    this.assess(history);
    return history;
  }

  private findFlaky(
    testId: string,
    testName: string,
    items: readonly IndexedRecord[]
  ): FlakyTest | undefined {
    if (items.length < 2) {
      return undefined;
    }
    let transitions = 0;
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1]!.record.status;
      const curr = items[i]!.record.status;
      if ((prev === "pass") !== (curr === "pass")) {
        transitions += 1;
      }
    }
    const hasPass = items.some((i) => i.record.status === "pass");
    const hasFail = items.some((i) => isFailure(i.record.status));
    if (!hasPass || !hasFail || transitions < this.config.flakyMinTransitions) {
      return undefined;
    }
    return {
      testId,
      testName,
      runs: items.length,
      transitions,
      flakinessScore: transitions / (items.length - 1),
    };
  }

  private findRecurring(
    testId: string,
    testName: string,
    items: readonly IndexedRecord[]
  ): RecurringFailure[] {
    const groups = new Map<string, IndexedRecord[]>();
    for (const item of items) {
      const key = stableStringify(item.record.testCase?.inputs ?? {});
      const list = groups.get(key);
      if (list === undefined) {
        groups.set(key, [item]);
      } else {
        list.push(item);
      }
    }

    const result: RecurringFailure[] = [];
    for (const group of groups.values()) {
      const failures = group.filter((i) => isFailure(i.record.status));
      if (failures.length < this.config.recurringFailureThreshold || failures.length === 0) {
        continue;
      }
      const messages: string[] = [];
      for (const { record } of failures) {
        const msg = record.errorMessage;
        if (msg !== undefined && msg.length > 0 && !messages.includes(msg) && messages.length < 3) {
          messages.push(msg);
        }
      }
      result.push({
        testId,
        testName,
        inputs: failures[0]!.record.testCase?.inputs ?? {},
        occurrences: failures.length,
        firstSeen: failures[0]!.record.timestamp,
        lastSeen: failures[failures.length - 1]!.record.timestamp,
        errorMessages: messages,
        alsoPassed: group.some((i) => i.record.status === "pass"),
      });
    }
    return result;
  }

  private computeTrend(ordered: readonly IndexedRecord[]): TrendAnalysis {
    if (ordered.length < Math.max(2, this.config.trendMinSamples)) {
      return { trend: "insufficient-data" };
    }
    const mid = Math.floor(ordered.length / 2);
    const earlier = ordered.slice(0, mid);
    const later = ordered.slice(mid);
    const earlierRate = rate(earlier.filter((i) => isFailure(i.record.status)).length, earlier.length);
    const laterRate = rate(later.filter((i) => isFailure(i.record.status)).length, later.length);
    const delta = laterRate - earlierRate;
    let trend: FailureTrend = "stable";
    if (delta >= this.config.trendDelta) {
      trend = "worsening";
    } else if (delta <= -this.config.trendDelta) {
      trend = "improving";
    }
    return { trend, earlierFailureRate: earlierRate, laterFailureRate: laterRate, delta };
  }

  /** Decide whether a skill is flagged, and set severity, findings and suggestions. */
  private assess(h: SkillHistory): void {
    const cfg = this.config;
    const findings: string[] = [];
    const suggestions: string[] = [];
    let severity: HistoricalSeverity = "info";

    const highRate = h.totalRecords >= cfg.minSamples && h.failureRate >= cfg.failureRateThreshold;
    if (highRate) {
      findings.push(
        `Failure rate is ${pct(h.failureRate)} over ${h.totalRecords} runs ` +
          `(threshold ${pct(cfg.failureRateThreshold)}).`
      );
      severity = maxSeverity(
        severity,
        h.failureRate >= 0.75 ? "critical" : h.failureRate >= 0.5 ? "high" : "medium"
      );
      suggestions.push("Inspect the failing tests listed for this skill and fix the most frequent failures first.");
    }

    if (h.recurringFailures.length > 0) {
      const worst = h.recurringFailures[0]!;
      findings.push(
        `${h.recurringFailures.length} failure pattern(s) repeat on the same input; ` +
          `"${worst.testName}" failed ${worst.occurrences} times.`
      );
      severity = maxSeverity(
        severity,
        worst.occurrences >= cfg.recurringFailureThreshold * 3 ? "high" : "medium"
      );
      suggestions.push(
        "Add a regression test for each recurring failing input and fix the root cause before re-running."
      );
      if (worst.alsoPassed) {
        suggestions.push(
          "Some recurring inputs both passed and failed; check for shared state or timing dependence."
        );
      }
    }

    if (h.flakyTests.length > 0) {
      const names = h.flakyTests.slice(0, 3).map((f) => `"${f.testName}"`).join(", ");
      findings.push(`${h.flakyTests.length} flaky test(s) alternate between pass and fail: ${names}.`);
      severity = maxSeverity(severity, "medium");
      suggestions.push(
        "Make flaky tests deterministic: fix random seeds, remove time or network dependence, and isolate state."
      );
    }

    const flagged = findings.length > 0;
    if (flagged && h.trend.trend === "worsening") {
      findings.push(
        `Failures are increasing: ${pct(h.trend.earlierFailureRate ?? 0)} earlier, ` +
          `${pct(h.trend.laterFailureRate ?? 0)} recently.`
      );
      severity = maxSeverity(severity, "high");
      suggestions.push("Check recent changes to this skill, since failures are rising.");
    } else if (flagged && h.trend.trend === "improving") {
      findings.push(
        `Failures are decreasing: ${pct(h.trend.earlierFailureRate ?? 0)} earlier, ` +
          `${pct(h.trend.laterFailureRate ?? 0)} recently.`
      );
    }

    h.hasRecurringIssues = flagged;
    h.severity = flagged ? severity : "info";
    h.findings = findings;
    h.suggestions = suggestions;
  }
}

// ============================================================================
// Factory and convenience function
// ============================================================================

/** Create a historical analyzer. */
export function createHistoricalAnalyzer(
  config: Partial<HistoricalAnalyzerConfig> = {}
): HistoricalAnalyzer {
  return new HistoricalAnalyzer(config);
}

/** Analyze historical evidence with an optional configuration. */
export function analyzeHistory(
  records: readonly EvidenceRecord[],
  config: Partial<HistoricalAnalyzerConfig> = {}
): HistoricalAnalysisReport {
  return new HistoricalAnalyzer(config).analyze(records);
}
