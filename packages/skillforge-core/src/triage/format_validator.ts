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
import { ErrorCode } from '../utils/errors.js';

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
export enum FormatValidationErrorCode {
  /** Request is not a valid JSON object */
  INVALID_JSON = 'TRIAGE_FORMAT_INVALID_JSON',
  /** Request is null or undefined */
  NULL_REQUEST = 'TRIAGE_FORMAT_NULL_REQUEST',
  /** Request is not an object type */
  NOT_AN_OBJECT = 'TRIAGE_FORMAT_NOT_AN_OBJECT',
  /** id field is missing */
  MISSING_ID = 'TRIAGE_FORMAT_MISSING_ID',
  /** id field has invalid type */
  INVALID_ID_TYPE = 'TRIAGE_FORMAT_INVALID_ID_TYPE',
  /** id field has invalid format (not kebab-case) */
  INVALID_ID_FORMAT = 'TRIAGE_FORMAT_INVALID_ID_FORMAT',
  /** name field is missing */
  MISSING_NAME = 'TRIAGE_FORMAT_MISSING_NAME',
  /** name field has invalid type */
  INVALID_NAME_TYPE = 'TRIAGE_FORMAT_INVALID_NAME_TYPE',
  /** name field is empty */
  EMPTY_NAME = 'TRIAGE_FORMAT_EMPTY_NAME',
  /** description field is missing */
  MISSING_DESCRIPTION = 'TRIAGE_FORMAT_MISSING_DESCRIPTION',
  /** description field has invalid type */
  INVALID_DESCRIPTION_TYPE = 'TRIAGE_FORMAT_INVALID_DESCRIPTION_TYPE',
  /** description field is empty */
  EMPTY_DESCRIPTION = 'TRIAGE_FORMAT_EMPTY_DESCRIPTION',
  /** parameters field is missing */
  MISSING_PARAMETERS = 'TRIAGE_FORMAT_MISSING_PARAMETERS',
  /** parameters field has invalid type */
  INVALID_PARAMETERS_TYPE = 'TRIAGE_FORMAT_INVALID_PARAMETERS_TYPE',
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
 * Default ID pattern: kebab-case (lowercase letters, numbers, hyphens)
 */
const DEFAULT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
export class FormatValidator extends Validator<SkillRequest> {
  /** Validator identifier */
  protected readonly validatorId = 'format-validator';

  /** Validator name for logging */
  protected readonly validatorName = 'FormatValidator';

  /** Validation options */
  private readonly options: FormatValidatorOptions;

  /** ID pattern for validation */
  private readonly idPattern: RegExp;

  /**
   * Create a new FormatValidator
   *
   * @param options - Validation options
   */
  constructor(options: FormatValidatorOptions = {}) {
    super();
    this.options = {
      validateIdFormat: options.validateIdFormat ?? true,
      allowEmptyStrings: options.allowEmptyStrings ?? false,
      idPattern: options.idPattern ?? DEFAULT_ID_PATTERN,
    };
    this.idPattern = this.options.idPattern!;
  }

  /**
   * Execute format validation logic
   *
   * @param request - Skill request to validate
   * @returns Validation result with errors if any
   */
  protected async runValidation(request: SkillRequest): Promise<ValidationResult> {
    const errors: FormatValidationError[] = [];

    // Step 1: Validate JSON structure (Requirements 9.1)
    const structureErrors = this.validateStructure(request);
    errors.push(...structureErrors);

    // If structure is invalid, return early
    if (errors.length > 0) {
      return { valid: false, errors };
    }

    // Step 2: Validate required fields (Requirements 9.2)
    const fieldErrors = this.validateRequiredFields(request);
    errors.push(...fieldErrors);

    // Step 3: Validate field types
    const typeErrors = this.validateFieldTypes(request);
    errors.push(...typeErrors);

    // Step 4: Validate id format if enabled
    if (this.options.validateIdFormat && typeof request.id === 'string') {
      const formatErrors = this.validateIdFormat(request.id);
      errors.push(...formatErrors);
    }

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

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
  private validateStructure(request: SkillRequest): FormatValidationError[] {
    const errors: FormatValidationError[] = [];

    // Check for null/undefined
    if (request === null || request === undefined) {
      errors.push({
        code: ErrorCode.INVALID_REQUEST,
        formatCode: FormatValidationErrorCode.NULL_REQUEST,
        message: 'Skill request cannot be null or undefined',
        recoverable: false,
      });
      return errors;
    }

    // Check for object type
    if (typeof request !== 'object') {
      errors.push({
        code: ErrorCode.INVALID_REQUEST,
        formatCode: FormatValidationErrorCode.NOT_AN_OBJECT,
        message: `Skill request must be an object, got ${typeof request}`,
        recoverable: false,
      });
      return errors;
    }

    // Check for array (arrays are objects in JavaScript)
    if (Array.isArray(request)) {
      errors.push({
        code: ErrorCode.INVALID_REQUEST,
        formatCode: FormatValidationErrorCode.NOT_AN_OBJECT,
        message: 'Skill request must be an object, not an array',
        recoverable: false,
      });
      return errors;
    }

    return errors;
  }

  /**
   * Validate that all required fields are present
   *
   * Required fields: id, name, description, parameters
   *
   * @param request - Request to validate
   * @returns Array of missing field errors
   */
  private validateRequiredFields(request: SkillRequest): FormatValidationError[] {
    const errors: FormatValidationError[] = [];
    const requiredFields = ['id', 'name', 'description', 'parameters'] as const;

    for (const field of requiredFields) {
      if (!(field in request)) {
        errors.push(this.createMissingFieldError(field));
      }
    }

    return errors;
  }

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
  private validateFieldTypes(request: SkillRequest): FormatValidationError[] {
    const errors: FormatValidationError[] = [];

    // Validate id type
    if ('id' in request && typeof request.id !== 'string') {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.INVALID_ID_TYPE,
        message: `Field 'id' must be a string, got ${typeof request.id}`,
        field: 'id',
        recoverable: true,
      });
    }

    // Validate name type
    if ('name' in request && typeof request.name !== 'string') {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.INVALID_NAME_TYPE,
        message: `Field 'name' must be a string, got ${typeof request.name}`,
        field: 'name',
        recoverable: true,
      });
    } else if ('name' in request && typeof request.name === 'string' && !this.options.allowEmptyStrings && request.name.trim() === '') {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.EMPTY_NAME,
        message: "Field 'name' cannot be empty",
        field: 'name',
        recoverable: true,
      });
    }

    // Validate description type
    if ('description' in request && typeof request.description !== 'string') {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.INVALID_DESCRIPTION_TYPE,
        message: `Field 'description' must be a string, got ${typeof request.description}`,
        field: 'description',
        recoverable: true,
      });
    } else if ('description' in request && typeof request.description === 'string' && !this.options.allowEmptyStrings && request.description.trim() === '') {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.EMPTY_DESCRIPTION,
        message: "Field 'description' cannot be empty",
        field: 'description',
        recoverable: true,
      });
    }

    // Validate parameters type
    if ('parameters' in request) {
      if (typeof request.parameters !== 'object' || request.parameters === null || Array.isArray(request.parameters)) {
        errors.push({
          code: ErrorCode.INVALID_FORMAT,
          formatCode: FormatValidationErrorCode.INVALID_PARAMETERS_TYPE,
          message: `Field 'parameters' must be an object, got ${Array.isArray(request.parameters) ? 'array' : typeof request.parameters}`,
          field: 'parameters',
          recoverable: true,
        });
      }
    }

    return errors;
  }

  /**
   * Validate the id field format
   *
   * Default format: kebab-case (lowercase letters, numbers, hyphens)
   *
   * @param id - ID string to validate
   * @returns Array of format validation errors
   */
  private validateIdFormat(id: string): FormatValidationError[] {
    const errors: FormatValidationError[] = [];

    if (!this.idPattern.test(id)) {
      errors.push({
        code: ErrorCode.INVALID_FORMAT,
        formatCode: FormatValidationErrorCode.INVALID_ID_FORMAT,
        message: `Field 'id' must match kebab-case format (lowercase letters, numbers, and hyphens). Got: '${id}'`,
        field: 'id',
        recoverable: true,
        details: {
          pattern: this.idPattern.source,
          actual: id,
        },
      });
    }

    return errors;
  }

  /**
   * Create a missing field error
   *
   * @param field - Name of the missing field
   * @returns Format validation error
   */
  private createMissingFieldError(field: string): FormatValidationError {
    const errorCodes: Record<string, FormatValidationErrorCode> = {
      id: FormatValidationErrorCode.MISSING_ID,
      name: FormatValidationErrorCode.MISSING_NAME,
      description: FormatValidationErrorCode.MISSING_DESCRIPTION,
      parameters: FormatValidationErrorCode.MISSING_PARAMETERS,
    };

    return {
      code: ErrorCode.MISSING_REQUIRED_FIELD,
      formatCode: errorCodes[field] ?? FormatValidationErrorCode.MISSING_ID,
      message: `Required field '${field}' is missing`,
      field,
      recoverable: true,
    };
  }
}

/**
 * Create a default format validator instance
 *
 * @param options - Validation options
 * @returns FormatValidator instance
 */
export function createFormatValidator(options?: FormatValidatorOptions): FormatValidator {
  return new FormatValidator(options);
}

/**
 * Validate a skill request format (convenience function)
 *
 * @param request - Skill request to validate
 * @param options - Validation options
 * @returns Validation result
 */
export async function validateFormat(
  request: SkillRequest,
  options?: FormatValidatorOptions
): Promise<ValidationResult> {
  const validator = new FormatValidator(options);
  return validator.validate(request);
}
