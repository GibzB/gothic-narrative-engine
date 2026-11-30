/**
 * Kiro-SkillForge Core Engine
 *
 * A modular TypeScript framework that turns natural language requests into
 * validated, property-tested AI skills and compiles them into Model Context Protocol
 * (MCP) tools and Kiro Agent Hooks.
 *
 * 4-Phase Pipeline:
 * 1. Synthesis (triage + parser + schema) - Parse and generate skill specs
 * 2. Evidence-Driven Evaluation & PBT (validate + evals) - Structural linting and PBT
 * 3. Ecosystem Diagnostics (doctor + friction) - Scan .kiro/ for health issues
 * 4. Cross-Runtime Compilation (compile + mcp) - Transpile to MCP servers/hooks
 *
 * Name collisions between modules are resolved as follows:
 * - Synthesis keeps `PropertyDefinition`, `GatekeepingConfig`, `CrossRuntimeConfig`,
 *   `IntermediateRepresentation`, `SkillType` and `ErrorSeverity`.
 * - The core `types/` versions of the first four are exported as `Core*`.
 *   `SkillType` is identical in both and exported once (from synthesis).
 * - The `utils` `ErrorSeverity` enum is exported as `SkillForgeErrorSeverity`.
 * - `base` keeps `ValidationResult`, `ValidationError` and `ValidationWarning`.
 *   The schema validator's versions are exported as `Schema*` (see `validation/`).
 * - The core `SkillDefinition` and `EvaluationDefinition` keep their names. The
 *   schema validator's versions are exported as `SchemaSkillDefinition` and
 *   `SchemaEvaluationDefinition`.
 *
 * @packageDocumentation
 */
// Core types (skill, evidence, hook, pipeline interfaces)
export type {
  TargetRuntime,
  EvidenceStatus,
  EvidenceType,
  HookTrigger,
  HookActionType,
  SkillParameter,
  PropertyDefinition as CorePropertyDefinition,
  EvaluationDefinition,
  GatekeepingConfig as CoreGatekeepingConfig,
  CrossRuntimeConfig as CoreCrossRuntimeConfig,
  SkillDefinition,
  TestCase,
  EvidenceRecord,
  HookAction,
  Hook,
  HookDefinition,
  PhaseResult,
  ErrorDetail,
  PipelineContext,
  IntermediateRepresentation as CoreIntermediateRepresentation,
  ArtifactDefinition,
  HealthCheckResult,
  DoctorReport,
} from "./types/index.js";
// Base classes
export {
  PhaseExecutor,
  Validator,
  Compiler,
  Diagnostician,
  EvidenceRecorder,
} from "./base/index.js";
export type {
  ValidationResult,
  ValidationError,
  ValidationWarning,
  CompilationResult,
  CompilationError,
} from "./base/index.js";
// Utilities
export {
  Logger,
  LogLevel,
  createLogger,
  SkillForgeError,
  ErrorCode,
  ErrorCategory,
  ErrorSeverity as SkillForgeErrorSeverity,
  createValidationError,
  createFileNotFoundError,
  createParseError,
  createPhaseError,
  assert,
  tryWrap,
  tryWrapSync,
} from "./utils/index.js";
export type { LoggerConfig, LogEntry, ErrorDetails } from "./utils/index.js";
// Triage Module (format validator, permission checker)
export * from "./triage/index.js";
// Synthesis Engine
export * from "./synthesis/index.js";
// Validation Module (syntax, schema, semantic)
export * from "./validation/index.js";
// Evaluation Module (PBT Harness)
export * from "./evaluation/index.js";
// Diagnostics Module (historical analyzer)
export * from "./diagnostics/index.js";
// Events Module (hook registry, dispatcher)
export * from "./events/index.js";
// Compiler Module (MCP compiler)
export * from "./compiler/index.js";
// Gatekeeper Module (adversarial input generator, exploit monitor, vulnerability recorder)
export * from "./gatekeeper/index.js";
// Governance Module (timestamp recorder)
export * from "./governance/index.js";
// Doctor Module (config validator)
export * from "./doctor/index.js";
