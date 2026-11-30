/**
 * Validation Module.
 *
 * Validates skills are well-formed before entering the pipeline:
 * syntax (JSON Schema draft-07 rules), schema (SkillDefinition schema) and
 * semantics (logical consistency and custom rules).
 *
 * The schema and semantic validators work on the design.md `SkillDefinition`
 * (parameters as an object map). The syntax checker works on the core
 * `SkillDefinition` from `../types` (parameters as an array). The schema model
 * types are exported with a `Schema` prefix so they do not collide with the core
 * types and base validation types re-exported from the package root.
 *
 * @module validation
 */
// Syntax Checker
export {
  SyntaxChecker,
  createSyntaxChecker,
  validateSyntax,
  JSON_SCHEMA_DRAFT_07_URI,
} from "./syntax_checker.js";
// Schema Validator
export {
  SchemaValidator,
  validateSchema,
  isValidSkillDefinition,
  VALID_SKILL_TYPES,
  VALID_RUNTIMES,
  REQUIRED_PROPERTIES,
} from "./schema_validator.js";
// Semantic Validator
export {
  SemanticValidator,
  validateSemantics,
  SKILL_TYPE_PARAMETER_HINTS,
} from "./semantic_validator.js";
export type {
  SemanticValidationResult,
  SemanticValidatorOptions,
  CustomValidationRule,
  CustomRuleViolation,
} from "./semantic_validator.js";
// Schema model types
export type {
  ValidationError as SchemaValidationError,
  ValidationErrorSeverity,
  SchemaValidationResult,
  SkillDefinition as SchemaSkillDefinition,
  EvaluationDefinition as SchemaEvaluationDefinition,
  PropertyDefinition as SchemaPropertyDefinition,
  GatekeepingConfig as SchemaGatekeepingConfig,
  CrossRuntimeConfig as SchemaCrossRuntimeConfig,
} from "./schema_validator.js";
