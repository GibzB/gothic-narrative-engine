/**
 * Format validator for skill requests
 * @module skillforge-core/triage
 *
 * Validates JSON structure and required fields for incoming skill requests.
 * This is the first line of defense in the triage module.
 *
 * Validates: Requirements 9.1, 9.2, 9.4
 */
import { Validator, type ValidationResult, type ValidationError } from '../base/index.js';
/**
 * Skill request structure for format validation
 */
export interface SkillRequest {
    /** Unique skill identifier (kebab-case) */
    id?: unknown;
    /** Skill name */
    name?: unknown;
    /** Skill description */
    description?: unknown;
    /** Skill parameters */
    parameters?: unknown;
    /** Additional fields */
    [key: string]: unknown;
}
/**
 * Format validation error codes
 *
 * These codes provide specific identification for each type of validation failure,
 * enabling programmatic error handling and user feedback.
 */
export declare enum FormatValidationErrorCode {
    /** Request is not a valid JSON object */
    INVALID_JSON = "TRIAGE_FORMAT_INVALID_JSON",
    /** Request is null or undefined */
    NULL_REQUEST = "TRIAGE_FORMAT_NULL_REQUEST",
    /** Request is not an object type */
    NOT_AN_OBJECT = "TRIAGE_FORMAT_NOT_AN_OBJECT",
    /** id field is missing */
    MISSING_ID = "TRIAGE_FORMAT_MISSING_ID",
    /** id field has invalid type */
    INVALID_ID_TYPE = "TRIAGE_FORMAT_INVALID_ID_TYPE",
    /** id field has invalid format (not kebab-case) */
    INVALID_ID_FORMAT = "TRIAGE_FORMAT_INVALID_ID_FORMAT",
    /** name field is missing */
    MISSING_NAME = "TRIAGE_FORMAT_MISSING_NAME",
    /** name field has invalid type */
    INVALID_NAME_TYPE = "TRIAGE_FORMAT_INVALID_NAME_TYPE",
    /** name field is empty */
    EMPTY_NAME = "TRIAGE_FORMAT_EMPTY_NAME",
    /** description field is missing */
    MISSING_DESCRIPTION = "TRIAGE_FORMAT_MISSING_DESCRIPTION",
    /** description field has invalid type */
    INVALID_DESCRIPTION_TYPE = "TRIAGE_FORMAT_INVALID_DESCRIPTION_TYPE",
    /** description field is empty */
    EMPTY_DESCRIPTION = "TRIAGE_FORMAT_EMPTY_DESCRIPTION",
    /** parameters field is missing */
    MISSING_PARAMETERS = "TRIAGE_FORMAT_MISSING_PARAMETERS",
    /** parameters field has invalid type */
    INVALID_PARAMETERS_TYPE = "TRIAGE_FORMAT_INVALID_PARAMETERS_TYPE"
}
/**
 * Extended validation error with format-specific codes
 */
export interface FormatValidationError extends ValidationError {
    /** Format-specific error code */
    formatCode: FormatValidationErrorCode;
    /** Whether the error is recoverable */
    recoverable: boolean;
}
/**
 * Options for format validation
 */
export interface FormatValidatorOptions {
    /** Whether to validate id format (kebab-case pattern) */
    validateIdFormat?: boolean;
    /** Whether to allow empty strings for name/description */
    allowEmptyStrings?: boolean;
    /** Custom pattern for id validation (default: kebab-case) */
    idPattern?: RegExp;
}
/**
 * Format validator for skill requests
 *
 * Validates that incoming skill requests have:
 * - Valid JSON structure (object type, not null)
 * - Required fields: id, name, description, parameters
 * - Correct types for each field
 * - Valid id format (kebab-case by default)
 *
 * @example
 * ```typescript
 * const validator = new FormatValidator();
 *
 * // Valid request
 * const result1 = await validator.validate({
 *   id: 'my-skill',
 *   name: 'My Skill',
 *   description: 'A skill',
 *   parameters: {}
 * });
 * console.log(result1.valid); // true
 *
 * // Invalid request - missing required field
 * const result2 = await validator.validate({
 *   id: 'my-skill',
 *   name: 'My Skill'
 *   // missing description and parameters
 * });
 * console.log(result2.valid); // false
 * console.log(result2.errors?.[0].formatCode); // MISSING_DESCRIPTION
 * ```
 */
export declare class FormatValidator extends Validator<SkillRequest> {
    /** Validator identifier */
    protected readonly validatorId = "format-validator";
    /** Validator name for logging */
    protected readonly validatorName = "FormatValidator";
    /** Validation options */
    private readonly options;
    /** ID pattern for validation */
    private readonly idPattern;
    /**
     * Create a new FormatValidator
     *
     * @param options - Validation options
     */
    constructor(options?: FormatValidatorOptions);
    /**
     * Execute format validation logic
     *
     * @param request - Skill request to validate
     * @returns Validation result with errors if any
     */
    protected runValidation(request: SkillRequest): Promise<ValidationResult>;
    /**
     * Validate the basic JSON structure of the request
     *
     * Checks:
     * - Request is not null or undefined
     * - Request is an object type
     * - Request is not an array
     *
     * @param request - Request to validate
     * @returns Array of structure validation errors
     */
    private validateStructure;
    /**
     * Validate that all required fields are present
     *
     * Required fields: id, name, description, parameters
     *
     * @param request - Request to validate
     * @returns Array of missing field errors
     */
    private validateRequiredFields;
    /**
     * Validate the types of all required fields
     *
     * Type requirements:
     * - id: string
     * - name: string
     * - description: string
     * - parameters: object
     *
     * @param request - Request to validate
     * @returns Array of type validation errors
     */
    private validateFieldTypes;
    /**
     * Validate the id field format
     *
     * Default format: kebab-case (lowercase letters, numbers, hyphens)
     *
     * @param id - ID string to validate
     * @returns Array of format validation errors
     */
    private validateIdFormat;
    /**
     * Create a missing field error
     *
     * @param field - Name of the missing field
     * @returns Format validation error
     */
    private createMissingFieldError;
}
/**
 * Create a default format validator instance
 *
 * @param options - Validation options
 * @returns FormatValidator instance
 */
export declare function createFormatValidator(options?: FormatValidatorOptions): FormatValidator;
/**
 * Validate a skill request format (convenience function)
 *
 * @param request - Skill request to validate
 * @param options - Validation options
 * @returns Validation result
 */
export declare function validateFormat(request: SkillRequest, options?: FormatValidatorOptions): Promise<ValidationResult>;
//# sourceMappingURL=format_validator.d.ts.map