/**
 * Evaluation Module.
 *
 * Provides property-based testing and evaluation harness for skill validation.
 *
 * @module evaluation
 */

// PBT Runner
export {
  createDefaultInputGenerator,
  createInputGenerator,
  createParameterGenerator,
  createPBTRunner,
  DEFAULT_PBT_RUNNER_CONFIG,
  PBTRunner,
  runPropertyTests,
  runSkillSpecProperties,
} from "./pbt_runner.js";

// Types
export type {
  PBTRunnerConfig,
  PBTRunResult,
  PropertyPredicate,
  PropertyTest,
  PropertyTestResult,
  SkillExecutor,
} from "./pbt_runner.js";
// Regression Checker
export {
  createRegressionChecker,
  DEFAULT_REGRESSION_CHECKER_CONFIG,
  diffValues,
  InMemoryBaselineStore,
  RegressionChecker,
} from "./regression_checker.js";
export type {
  BaselineStore,
  DifferenceKind,
  DriftAnalysis,
  DriftTrend,
  FieldDifference,
  PerformanceDrift,
  RegressionCheckerConfig,
  RegressionCheckerOptions,
  RegressionCheckResult,
  RegressionStatus,
  RunSample,
  RunsCheckResult,
} from "./regression_checker.js";

// Evidence Recorder
export {
  createEvidenceRecorder,
  InMemoryEvidenceStore,
  PbtEvidenceRecorder,
} from "./evidence_recorder.js";

export type {
  EvidenceStore,
  ExecutionEvidenceInput,
  ExecutionEvidenceSink,
} from "./evidence_recorder.js";
