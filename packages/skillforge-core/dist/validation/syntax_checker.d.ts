/**
 * Syntax checker for skill specifications
 *
 * Validates JSON Schema draft-07 compliance, enum values, and pattern matching
 * for skill definitions.
 *
 * @module skillforge-core/validation
 */
import { Validator, type ValidationResult } from '../base/index.js';
import type { SkillDefinition } from '../types/index.js';
/**
 * JSON Schema draft-07 meta-schema URI
 */
declare const JSON_SCHEMA_DRAFT_07_URI = "http://json-schema.org/draft-07/schema#";
/**
 * Syntax checker for skill definitions
 *
 * Validates:
 * - JSON Schema draft-07 compliance for parameter definitions
 * - Enum values against allowed types (skillType)
 * - Pattern matching for identifiers (kebab-case for id)
 * - Version string format
 */
export declare class SyntaxChecker extends Validator<SkillDefinition> {
    protected readonly validatorId = "syntax-checker";
    protected readonly validatorName = "Syntax Checker";
    /**
     * Execute syntax validation
     *
     * @param skill - Skill definition to validate
     * @returns Validation result
     */
    protected runValidation(skill: SkillDefinition): Promise<ValidationResult>;
    /**
     * Validate skill id follows kebab-case pattern
     *
     * @param id - Skill identifier to validate
     * @returns Array of validation errors
     */
    private validateIdPattern;
    /**
     * Validate version follows semver-like format
     *
     * @param version - Version string to validate
     * @returns Array of validation errors
     */
    private validateVersionPattern;
    /**
     * Validate skillType is one of the allowed enum values
     *
     * @param skillType - Skill type to validate
     * @returns Array of validation errors
     */
    private validateSkillType;
    /**
     * Validate parameters against JSON Schema draft-07 rules
     *
     * @param parameters - Array of parameter definitions
     * @returns Schema validation result
     */
    private validateParameters;
    /**
     * Validate a single parameter definition
     *
     * @param param - Parameter definition
     * @param index - Parameter index in array
     * @returns Array of validation errors
     */
    private validateParameter;
    /**
     * Validate property definitions
     *
     * @param properties - Array of property definitions
     * @returns Schema validation result
     */
    private validateProperties;
    /**
     * Validate evaluation definitions
     *
     * @param evaluations - Array of evaluation definitions
     * @returns Schema validation result
     */
    private validateEvaluations;
    /**
     * Validate gatekeeping configuration
     *
     * @param gatekeeping - Gatekeeping configuration
     * @returns Schema validation result
     */
    private validateGatekeeping;
    /**
     * Validate cross-runtime configuration
     *
     * @param crossRuntime - Cross-runtime configuration
     * @returns Schema validation result
     */
    private validateCrossRuntime;
}
/**
 * Create a syntax checker instance
 *
 * @returns Syntax checker instance
 */
export declare function createSyntaxChecker(): SyntaxChecker;
/**
 * Validate a skill definition's syntax
 *
 * Convenience function that creates a checker and validates in one step.
 *
 * @param skill - Skill definition to validate
 * @returns Validation result
 */
export declare function validateSyntax(skill: SkillDefinition): Promise<ValidationResult>;
/**
 * Export the JSON Schema draft-07 URI for reference
 */
export { JSON_SCHEMA_DRAFT_07_URI };
//# sourceMappingURL=syntax_checker.d.ts.map