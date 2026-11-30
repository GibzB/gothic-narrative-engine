/**
 * Diagnostics Module.
 *
 * Analyzes performance, code quality and historical test results.
 *
 * @module diagnostics
 */
// Historical Analyzer
export {
  analyzeHistory,
  createHistoricalAnalyzer,
  DEFAULT_HISTORICAL_ANALYZER_CONFIG,
  HistoricalAnalyzer,
  UNKNOWN_SKILL,
} from "./historical_analyzer.js";
export type {
  FailureTrend,
  FlakyTest,
  HistoricalAnalysisReport,
  HistoricalAnalyzerConfig,
  HistoricalSeverity,
  RecurringFailure,
  SkillHistory,
  StatusCounts,
  TestHistory,
  TrendAnalysis,
} from "./historical_analyzer.js";
// Performance Analyzer
export {
  computeTimingStatistics,
  createPerformanceAnalyzer,
  DEFAULT_PERFORMANCE_THRESHOLDS,
  PerformanceAnalyzer,
  percentile,
} from "./performance_analyzer.js";
export type {
  ExecutionSample,
  PerformanceAnalyzerConfig,
  PerformanceIssue,
  PerformanceReport,
  PerformanceSeverity,
  PerformanceThresholds,
  SeverityThresholds,
  SkillPerformanceSummary,
  TimingMetric,
  TimingStatistics,
} from "./performance_analyzer.js";
// Code Analyzer
export {
  analyzeCode,
  CODE_ANALYSIS_RULES,
  CodeAnalyzer,
  createCodeAnalyzer,
} from "./code_analyzer.js";
export type {
  AnalyzableArtifact,
  CodeAnalysisResult,
  CodeAnalysisSummary,
  CodeAnalyzerConfig,
  CodeFileAnalysis,
  CodeFinding,
  CodeFindingSeverity,
  CodeLanguage,
  CodeRuleCategory,
  CodeRuleId,
  CodeRuleInfo,
  CodeRuleSetting,
} from "./code_analyzer.js";
