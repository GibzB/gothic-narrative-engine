/**
 * Syntax checker for skill specifications
 *
 * Validates JSON Schema draft-07 compliance, enum values, and pattern matching
 * for skill definitions.
 *
 * @module skillforge-core/validation
 */
import { Validator } from '../base/index.js';
import { ErrorCode } from '../utils/errors.js';
/**
 * Valid skill types for enum validation
 */
const VALID_SKILL_TYPES = [
    'cloud-infrastructure',
    'narrative',
    'data-processing',
    'api-client',
];
/**
 * Pattern for kebab-case identifiers (skill id format)
 * Allows: lowercase letters, numbers, and hyphens
 * Must: start and end with alphanumeric, no consecutive hyphens
 */
const KEBAB_CASE_PATTERN = /^(?!.*--)[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/;
/**
 * Pattern for version strings (semver-like)
 */
const VERSION_PATTERN = /^\d+\.\d+\.\d+(-[a-zA-Z0-9]+)?$/;
/**
 * JSON Schema draft-07 meta-schema URI
 */
const JSON_SCHEMA_DRAFT_07_URI = 'http://json-schema.org/draft-07/schema#';
/**
 * Syntax checker for skill definitions
 *
 * Validates:
 * - JSON Schema draft-07 compliance for parameter definitions
 * - Enum values against allowed types (skillType)
 * - Pattern matching for identifiers (kebab-case for id)
 * - Version string format
 */
export class SyntaxChecker extends Validator {
    validatorId = 'syntax-checker';
    validatorName = 'Syntax Checker';
    /**
     * Execute syntax validation
     *
     * @param skill - Skill definition to validate
     * @returns Validation result
     */
    async runValidation(skill) {
        const errors = [];
        const warnings = [];
        // Validate skill id pattern (kebab-case)
        const idErrors = this.validateIdPattern(skill.id);
        errors.push(...idErrors);
        // Validate version format
        const versionErrors = this.validateVersionPattern(skill.version);
        errors.push(...versionErrors);
        // Validate skillType enum
        const skillTypeErrors = this.validateSkillType(skill.skillType);
        errors.push(...skillTypeErrors);
        // Validate parameters against JSON Schema draft-07
        const paramResult = this.validateParameters(skill.parameters);
        errors.push(...paramResult.errors);
        // Validate properties if present
        if (skill.properties) {
            const propertiesResult = this.validateProperties(skill.properties);
            errors.push(...propertiesResult.errors);
        }
        // Validate evaluations if present
        if (skill.evaluations) {
            const evalResult = this.validateEvaluations(skill.evaluations);
            errors.push(...evalResult.errors);
        }
        // Validate gatekeeping configuration if present
        if (skill.gatekeeping) {
            const gatekeepingResult = this.validateGatekeeping(skill.gatekeeping);
            errors.push(...gatekeepingResult.errors);
        }
        // Validate cross-runtime configuration if present
        if (skill.crossRuntime) {
            const crossRuntimeResult = this.validateCrossRuntime(skill.crossRuntime);
            errors.push(...crossRuntimeResult.errors);
        }
        return {
            valid: errors.length === 0,
            errors: errors.length > 0 ? errors : undefined,
            warnings: warnings.length > 0 ? warnings : undefined,
        };
    }
    /**
     * Validate skill id follows kebab-case pattern
     *
     * @param id - Skill identifier to validate
     * @returns Array of validation errors
     */
    validateIdPattern(id) {
        const errors = [];
        if (!id || typeof id !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Skill id is required and must be a string',
                field: 'id',
            });
            return errors;
        }
        if (!KEBAB_CASE_PATTERN.test(id)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: `Skill id "${id}" must be in kebab-case format (lowercase letters, numbers, and hyphens, starting with a letter)`,
                field: 'id',
                details: {
                    pattern: KEBAB_CASE_PATTERN.source,
                    example: 'my-skill-name',
                },
            });
        }
        if (id.length > 128) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: `Skill id "${id}" exceeds maximum length of 128 characters`,
                field: 'id',
                details: { actualLength: id.length, maxLength: 128 },
            });
        }
        return errors;
    }
    /**
     * Validate version follows semver-like format
     *
     * @param version - Version string to validate
     * @returns Array of validation errors
     */
    validateVersionPattern(version) {
        const errors = [];
        if (!version || typeof version !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Skill version is required and must be a string',
                field: 'version',
            });
            return errors;
        }
        if (!VERSION_PATTERN.test(version)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: `Version "${version}" must follow semver format (e.g., "1.0.0" or "1.0.0-beta")`,
                field: 'version',
                details: {
                    pattern: VERSION_PATTERN.source,
                    example: '1.0.0',
                },
            });
        }
        return errors;
    }
    /**
     * Validate skillType is one of the allowed enum values
     *
     * @param skillType - Skill type to validate
     * @returns Array of validation errors
     */
    validateSkillType(skillType) {
        const errors = [];
        if (!skillType || typeof skillType !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Skill skillType is required and must be a string',
                field: 'skillType',
            });
            return errors;
        }
        if (!VALID_SKILL_TYPES.includes(skillType)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: `Skill type "${skillType}" is not a valid enum value`,
                field: 'skillType',
                details: {
                    allowedValues: VALID_SKILL_TYPES,
                    actual: skillType,
                },
            });
        }
        return errors;
    }
    /**
     * Validate parameters against JSON Schema draft-07 rules
     *
     * @param parameters - Array of parameter definitions
     * @returns Schema validation result
     */
    validateParameters(parameters) {
        const errors = [];
        if (!Array.isArray(parameters)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Parameters must be an array',
                field: 'parameters',
            });
            return { valid: false, errors };
        }
        // Validate each parameter
        parameters.forEach((param, index) => {
            const paramErrors = this.validateParameter(param, index);
            errors.push(...paramErrors);
        });
        return {
            valid: errors.length === 0,
            errors,
        };
    }
    /**
     * Validate a single parameter definition
     *
     * @param param - Parameter definition
     * @param index - Parameter index in array
     * @returns Array of validation errors
     */
    validateParameter(param, index) {
        const errors = [];
        const fieldPrefix = `parameters[${index}]`;
        // Check required fields
        if (!param.name || typeof param.name !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: `Parameter at index ${index} must have a "name" property`,
                field: `${fieldPrefix}.name`,
            });
        }
        if (!param.type || typeof param.type !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: `Parameter "${param.name || index}" must have a "type" property`,
                field: `${fieldPrefix}.type`,
            });
        }
        else {
            // Validate type is a valid JSON Schema type
            const validTypes = [
                'array',
                'boolean',
                'integer',
                'null',
                'number',
                'object',
                'string',
            ];
            if (!validTypes.includes(param.type)) {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" has invalid type "${param.type}"`,
                    field: `${fieldPrefix}.type`,
                    details: { allowedTypes: validTypes, actual: param.type },
                });
            }
        }
        if (typeof param.required !== 'boolean') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: `Parameter "${param.name || index}" must have a "required" property (boolean)`,
                field: `${fieldPrefix}.required`,
            });
        }
        if (!param.description || typeof param.description !== 'string') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: `Parameter "${param.name || index}" must have a "description" property`,
                field: `${fieldPrefix}.description`,
            });
        }
        // Validate enum values if present
        if (param.enum !== undefined) {
            if (!Array.isArray(param.enum) || param.enum.length === 0) {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" enum must be a non-empty array`,
                    field: `${fieldPrefix}.enum`,
                });
            }
            else if (param.type === 'string') {
                // Validate enum values match parameter type
                const nonStringValues = param.enum.filter((v) => typeof v !== 'string');
                if (nonStringValues.length > 0) {
                    errors.push({
                        code: ErrorCode.SCHEMA_VIOLATION,
                        message: `Parameter "${param.name || index}" enum values must be strings for type "string"`,
                        field: `${fieldPrefix}.enum`,
                        details: { invalidValues: nonStringValues },
                    });
                }
            }
        }
        // Validate pattern if present
        if (param.pattern !== undefined) {
            if (typeof param.pattern !== 'string') {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" pattern must be a string`,
                    field: `${fieldPrefix}.pattern`,
                });
            }
            else {
                // Validate pattern is a valid regex
                try {
                    new RegExp(param.pattern);
                }
                catch {
                    errors.push({
                        code: ErrorCode.SCHEMA_VIOLATION,
                        message: `Parameter "${param.name || index}" pattern "${param.pattern}" is not a valid regex`,
                        field: `${fieldPrefix}.pattern`,
                    });
                }
            }
        }
        // Validate minimum/maximum for numeric types
        if (param.type === 'number' || param.type === 'integer') {
            if (param.minimum !== undefined && typeof param.minimum !== 'number') {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" minimum must be a number`,
                    field: `${fieldPrefix}.minimum`,
                });
            }
            if (param.maximum !== undefined && typeof param.maximum !== 'number') {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" maximum must be a number`,
                    field: `${fieldPrefix}.maximum`,
                });
            }
            if (param.minimum !== undefined &&
                param.maximum !== undefined &&
                param.minimum > param.maximum) {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: `Parameter "${param.name || index}" minimum cannot be greater than maximum`,
                    field: `${fieldPrefix}`,
                    details: { minimum: param.minimum, maximum: param.maximum },
                });
            }
        }
        return errors;
    }
    /**
     * Validate property definitions
     *
     * @param properties - Array of property definitions
     * @returns Schema validation result
     */
    validateProperties(properties) {
        const errors = [];
        if (!Array.isArray(properties)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Properties must be an array',
                field: 'properties',
            });
            return { valid: false, errors };
        }
        properties.forEach((prop, index) => {
            const fieldPrefix = `properties[${index}]`;
            if (!prop.id || typeof prop.id !== 'string') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Property at index ${index} must have an "id" property`,
                    field: `${fieldPrefix}.id`,
                });
            }
            if (!prop.name || typeof prop.name !== 'string') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Property "${prop.id || index}" must have a "name" property`,
                    field: `${fieldPrefix}.name`,
                });
            }
            if (!prop.description || typeof prop.description !== 'string') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Property "${prop.id || index}" must have a "description" property`,
                    field: `${fieldPrefix}.description`,
                });
            }
            if (typeof prop.enabled !== 'boolean') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Property "${prop.id || index}" must have an "enabled" property (boolean)`,
                    field: `${fieldPrefix}.enabled`,
                });
            }
        });
        return { valid: errors.length === 0, errors };
    }
    /**
     * Validate evaluation definitions
     *
     * @param evaluations - Array of evaluation definitions
     * @returns Schema validation result
     */
    validateEvaluations(evaluations) {
        const errors = [];
        if (!Array.isArray(evaluations)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Evaluations must be an array',
                field: 'evaluations',
            });
            return { valid: false, errors };
        }
        evaluations.forEach((eval_, index) => {
            const fieldPrefix = `evaluations[${index}]`;
            if (!eval_.id || typeof eval_.id !== 'string') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Evaluation at index ${index} must have an "id" property`,
                    field: `${fieldPrefix}.id`,
                });
            }
            if (!eval_.name || typeof eval_.name !== 'string') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Evaluation "${eval_.id || index}" must have a "name" property`,
                    field: `${fieldPrefix}.name`,
                });
            }
            if (!eval_.expected || typeof eval_.expected !== 'object') {
                errors.push({
                    code: ErrorCode.MISSING_REQUIRED_FIELD,
                    message: `Evaluation "${eval_.id || index}" must have an "expected" property (object)`,
                    field: `${fieldPrefix}.expected`,
                });
            }
            if (eval_.fixturePath !== undefined && typeof eval_.fixturePath !== 'string') {
                errors.push({
                    code: ErrorCode.INVALID_FORMAT,
                    message: `Evaluation "${eval_.id || index}" fixturePath must be a string`,
                    field: `${fieldPrefix}.fixturePath`,
                });
            }
            if (eval_.critical !== undefined && typeof eval_.critical !== 'boolean') {
                errors.push({
                    code: ErrorCode.INVALID_FORMAT,
                    message: `Evaluation "${eval_.id || index}" critical must be a boolean`,
                    field: `${fieldPrefix}.critical`,
                });
            }
        });
        return { valid: errors.length === 0, errors };
    }
    /**
     * Validate gatekeeping configuration
     *
     * @param gatekeeping - Gatekeeping configuration
     * @returns Schema validation result
     */
    validateGatekeeping(gatekeeping) {
        const errors = [];
        if (typeof gatekeeping.enabled !== 'boolean') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Gatekeeping configuration must have an "enabled" property (boolean)',
                field: 'gatekeeping.enabled',
            });
        }
        if (gatekeeping.vulnerabilityPatterns !== undefined &&
            !Array.isArray(gatekeeping.vulnerabilityPatterns)) {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Gatekeeping vulnerabilityPatterns must be an array',
                field: 'gatekeeping.vulnerabilityPatterns',
            });
        }
        if (gatekeeping.timeoutMs !== undefined &&
            typeof gatekeeping.timeoutMs !== 'number') {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Gatekeeping timeoutMs must be a number',
                field: 'gatekeeping.timeoutMs',
            });
        }
        if (gatekeeping.failOnCritical !== undefined &&
            typeof gatekeeping.failOnCritical !== 'boolean') {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Gatekeeping failOnCritical must be a boolean',
                field: 'gatekeeping.failOnCritical',
            });
        }
        return { valid: errors.length === 0, errors };
    }
    /**
     * Validate cross-runtime configuration
     *
     * @param crossRuntime - Cross-runtime configuration
     * @returns Schema validation result
     */
    validateCrossRuntime(crossRuntime) {
        const errors = [];
        if (typeof crossRuntime.enabled !== 'boolean') {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Cross-runtime configuration must have an "enabled" property (boolean)',
                field: 'crossRuntime.enabled',
            });
        }
        if (!Array.isArray(crossRuntime.targets)) {
            errors.push({
                code: ErrorCode.MISSING_REQUIRED_FIELD,
                message: 'Cross-runtime configuration must have a "targets" property (array)',
                field: 'crossRuntime.targets',
            });
        }
        else {
            const validTargets = ['python', 'typescript'];
            crossRuntime.targets.forEach((target, index) => {
                if (!validTargets.includes(target)) {
                    errors.push({
                        code: ErrorCode.INVALID_FORMAT,
                        message: `Invalid cross-runtime target "${target}" at index ${index}`,
                        field: `crossRuntime.targets[${index}]`,
                        details: { allowedValues: validTargets, actual: target },
                    });
                }
            });
            // Check for duplicates
            const uniqueTargets = new Set(crossRuntime.targets);
            if (uniqueTargets.size !== crossRuntime.targets.length) {
                errors.push({
                    code: ErrorCode.SCHEMA_VIOLATION,
                    message: 'Cross-runtime targets contains duplicate values',
                    field: 'crossRuntime.targets',
                });
            }
        }
        if (crossRuntime.outputDir !== undefined &&
            typeof crossRuntime.outputDir !== 'string') {
            errors.push({
                code: ErrorCode.INVALID_FORMAT,
                message: 'Cross-runtime outputDir must be a string',
                field: 'crossRuntime.outputDir',
            });
        }
        return { valid: errors.length === 0, errors };
    }
}
/**
 * Create a syntax checker instance
 *
 * @returns Syntax checker instance
 */
export function createSyntaxChecker() {
    return new SyntaxChecker();
}
/**
 * Validate a skill definition's syntax
 *
 * Convenience function that creates a checker and validates in one step.
 *
 * @param skill - Skill definition to validate
 * @returns Validation result
 */
export async function validateSyntax(skill) {
    const checker = createSyntaxChecker();
    return checker.validate(skill);
}
/**
 * Export the JSON Schema draft-07 URI for reference
 */
export { JSON_SCHEMA_DRAFT_07_URI };
//# sourceMappingURL=syntax_checker.js.map