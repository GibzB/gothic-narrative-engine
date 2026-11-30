/**
 * Schema Validator for Skill Definitions.
 *
 * Validates skill definitions against the SkillDefinition JSON Schema.
 * Checks required properties and validates nested object structures.
 *
 * Implements Task 2.3.3: Create schema validator
 * - Validate against SkillDefinition schema
 * - Check required properties and nested object validity
 *
 * @module validation/schema_validator
 * @see Requirements 10.3
 */
/**
 * Severity level for validation errors.
 */
export type ValidationErrorSeverity = "error" | "warning";
/**
 * Represents a single validation error.
 */
export interface ValidationError {
    /** Error message describing the validation failure */
    message: string;
    /** Severity of the error */
    severity: ValidationErrorSeverity;
    /** JSON path to the invalid field (e.g., "parameters.region.type") */
    path: string;
    /** Error code for programmatic handling */
    code: string;
}
/**
 * Result of schema validation.
 */
export interface SchemaValidationResult {
    /** Whether validation passed (no errors) */
    isValid: boolean;
    /** List of validation errors */
    errors: ValidationError[];
    /** List of validation warnings */
    warnings: ValidationError[];
}
/**
 * Skill definition interface for validation.
 * Matches the SkillDefinition schema from design.md.
 */
export interface SkillDefinition {
    id: string;
    name: string;
    description: string;
    skillType?: "cloud-infrastructure" | "narrative" | "data-processing" | "api-client";
    parameters: Record<string, unknown>;
    evaluations?: EvaluationDefinition[];
    properties?: PropertyDefinition[];
    gatekeeping?: GatekeepingConfig;
    crossRuntime?: CrossRuntimeConfig;
}
/**
 * Evaluation case definition.
 */
export interface EvaluationDefinition {
    sampleInput: Record<string, unknown>;
    expectedBehavior: string;
}
/**
 * Property definition for property-based testing.
 */
export interface PropertyDefinition {
    name: string;
    description: string;
    testable: boolean;
}
/**
 * Gatekeeping configuration.
 */
export interface GatekeepingConfig {
    enabled: boolean;
    rules?: string[];
}
/**
 * Cross-runtime compilation configuration.
 */
export interface CrossRuntimeConfig {
    enabled: boolean;
    runtimes: ("python" | "typescript")[];
}
/**
 * Valid skill types according to the schema.
 */
export declare const VALID_SKILL_TYPES: readonly ["cloud-infrastructure", "narrative", "data-processing", "api-client"];
/**
 * Valid runtime types.
 */
export declare const VALID_RUNTIMES: readonly ["python", "typescript"];
/**
 * Required properties for SkillDefinition.
 */
export declare const REQUIRED_PROPERTIES: readonly ["id", "name", "description", "parameters"];
/**
 * Schema Validator for Skill Definitions.
 *
 * Validates skill definitions against the SkillDefinition JSON Schema (Draft-07).
 * Checks required properties, type constraints, and nested object validity.
 *
 * @example
 * ```typescript
 * const validator = new SchemaValidator();
 *
 * const skill: SkillDefinition = {
 *   id: "my-skill",
 *   name: "My Skill",
 *   description: "A sample skill",
 *   parameters: { region: { type: "string" } }
 * };
 *
 * const result = validator.validate(skill);
 * console.log(result.isValid); // true
 * ```
 */
export declare class SchemaValidator {
    /**
     * Validate a skill definition against the SkillDefinition schema.
     *
     * @param skill - The skill definition to validate
     * @returns Validation result with errors and warnings
     */
    validate(skill: unknown): SchemaValidationResult;
    private validateRequiredProperties;
    private validatePropertyTypes;
    private validateSkillType;
    private validateParameters;
    private validateEvaluations;
    private validateProperties;
    private validateGatekeeping;
    private validateCrossRuntime;
}
/**
 * Validate a skill definition against the SkillDefinition schema.
 *
 * @param skill - The skill definition to validate
 * @returns Validation result with errors and warnings
 */
export declare function validateSchema(skill: unknown): SchemaValidationResult;
/**
 * Check if a skill definition is valid without detailed error information.
 *
 * @param skill - The skill definition to validate
 * @returns True if valid, false otherwise
 */
export declare function isValidSkillDefinition(skill: unknown): boolean;
//# sourceMappingURL=schema_validator.d.ts.map