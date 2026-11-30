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
// ============================================================================
// Constants
// ============================================================================
/**
 * Valid skill types according to the schema.
 */
export const VALID_SKILL_TYPES = [
    "cloud-infrastructure",
    "narrative",
    "data-processing",
    "api-client",
];
/**
 * Valid runtime types.
 */
export const VALID_RUNTIMES = ["python", "typescript"];
/**
 * Required properties for SkillDefinition.
 */
export const REQUIRED_PROPERTIES = ["id", "name", "description", "parameters"];
// ============================================================================
// Schema Validator Implementation
// ============================================================================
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
export class SchemaValidator {
    /**
     * Validate a skill definition against the SkillDefinition schema.
     *
     * @param skill - The skill definition to validate
     * @returns Validation result with errors and warnings
     */
    validate(skill) {
        const errors = [];
        const warnings = [];
        // Check if input is an object
        if (skill === null || typeof skill !== "object") {
            return {
                isValid: false,
                errors: [
                    {
                        message: "Skill definition must be an object",
                        severity: "error",
                        path: "",
                        code: "INVALID_TYPE",
                    },
                ],
                warnings: [],
            };
        }
        const skillObj = skill;
        // Validate required properties
        this.validateRequiredProperties(skillObj, errors);
        // If required properties are missing, return early
        if (errors.length > 0) {
            return { isValid: false, errors, warnings };
        }
        // Validate property types
        this.validatePropertyTypes(skillObj, errors, warnings);
        // Validate skill type if present
        if (skillObj.skillType !== undefined) {
            this.validateSkillType(skillObj.skillType, errors);
        }
        // Validate parameters
        this.validateParameters(skillObj.parameters, errors, warnings);
        // Validate evaluations if present
        if (skillObj.evaluations !== undefined) {
            this.validateEvaluations(skillObj.evaluations, errors);
        }
        // Validate properties if present
        if (skillObj.properties !== undefined) {
            this.validateProperties(skillObj.properties, errors);
        }
        // Validate gatekeeping if present
        if (skillObj.gatekeeping !== undefined) {
            this.validateGatekeeping(skillObj.gatekeeping, errors);
        }
        // Validate crossRuntime if present
        if (skillObj.crossRuntime !== undefined) {
            this.validateCrossRuntime(skillObj.crossRuntime, errors);
        }
        return {
            isValid: errors.length === 0,
            errors,
            warnings,
        };
    }
    // ========================================================================
    // Required Property Validation
    // ========================================================================
    validateRequiredProperties(skill, errors) {
        for (const prop of REQUIRED_PROPERTIES) {
            if (!(prop in skill) || skill[prop] === undefined) {
                errors.push({
                    message: `Missing required property: ${prop}`,
                    severity: "error",
                    path: prop,
                    code: "MISSING_REQUIRED_PROPERTY",
                });
            }
        }
    }
    // ========================================================================
    // Property Type Validation
    // ========================================================================
    validatePropertyTypes(skill, errors, warnings) {
        // Validate id
        if (skill.id !== undefined && typeof skill.id !== "string") {
            errors.push({
                message: "Property 'id' must be a string",
                severity: "error",
                path: "id",
                code: "INVALID_TYPE",
            });
        }
        else if (typeof skill.id === "string") {
            // Validate id format (kebab-case)
            if (!/^[a-z0-9-]+$/.test(skill.id)) {
                errors.push({
                    message: `Invalid id format: "${skill.id}". Must be kebab-case (lowercase letters, numbers, and hyphens only)`,
                    severity: "error",
                    path: "id",
                    code: "INVALID_ID_FORMAT",
                });
            }
        }
        // Validate name
        if (skill.name !== undefined && typeof skill.name !== "string") {
            errors.push({
                message: "Property 'name' must be a string",
                severity: "error",
                path: "name",
                code: "INVALID_TYPE",
            });
        }
        // Validate description
        if (skill.description !== undefined && typeof skill.description !== "string") {
            errors.push({
                message: "Property 'description' must be a string",
                severity: "error",
                path: "description",
                code: "INVALID_TYPE",
            });
        }
        // Validate parameters is an object
        if (skill.parameters !== undefined) {
            if (typeof skill.parameters !== "object" || skill.parameters === null || Array.isArray(skill.parameters)) {
                errors.push({
                    message: "Property 'parameters' must be an object",
                    severity: "error",
                    path: "parameters",
                    code: "INVALID_TYPE",
                });
            }
        }
        // Validate evaluations is an array if present
        if (skill.evaluations !== undefined && !Array.isArray(skill.evaluations)) {
            errors.push({
                message: "Property 'evaluations' must be an array",
                severity: "error",
                path: "evaluations",
                code: "INVALID_TYPE",
            });
        }
        // Validate properties is an array if present
        if (skill.properties !== undefined && !Array.isArray(skill.properties)) {
            errors.push({
                message: "Property 'properties' must be an array",
                severity: "error",
                path: "properties",
                code: "INVALID_TYPE",
            });
        }
        // Validate gatekeeping is an object if present
        if (skill.gatekeeping !== undefined) {
            if (typeof skill.gatekeeping !== "object" || skill.gatekeeping === null || Array.isArray(skill.gatekeeping)) {
                errors.push({
                    message: "Property 'gatekeeping' must be an object",
                    severity: "error",
                    path: "gatekeeping",
                    code: "INVALID_TYPE",
                });
            }
        }
        // Validate crossRuntime is an object if present
        if (skill.crossRuntime !== undefined) {
            if (typeof skill.crossRuntime !== "object" || skill.crossRuntime === null || Array.isArray(skill.crossRuntime)) {
                errors.push({
                    message: "Property 'crossRuntime' must be an object",
                    severity: "error",
                    path: "crossRuntime",
                    code: "INVALID_TYPE",
                });
            }
        }
        // Warn about unknown properties
        const knownProperties = [
            "id",
            "name",
            "description",
            "skillType",
            "parameters",
            "evaluations",
            "properties",
            "gatekeeping",
            "crossRuntime",
        ];
        for (const key of Object.keys(skill)) {
            if (!knownProperties.includes(key)) {
                warnings.push({
                    message: `Unknown property: ${key}`,
                    severity: "warning",
                    path: key,
                    code: "UNKNOWN_PROPERTY",
                });
            }
        }
    }
    // ========================================================================
    // Skill Type Validation
    // ========================================================================
    validateSkillType(skillType, errors) {
        if (typeof skillType !== "string") {
            errors.push({
                message: "Property 'skillType' must be a string",
                severity: "error",
                path: "skillType",
                code: "INVALID_TYPE",
            });
            return;
        }
        if (!VALID_SKILL_TYPES.includes(skillType)) {
            errors.push({
                message: `Invalid skill type: "${skillType}". Must be one of: ${VALID_SKILL_TYPES.join(", ")}`,
                severity: "error",
                path: "skillType",
                code: "INVALID_SKILL_TYPE",
            });
        }
    }
    // ========================================================================
    // Parameters Validation
    // ========================================================================
    validateParameters(parameters, errors, warnings) {
        if (typeof parameters !== "object" || parameters === null || Array.isArray(parameters)) {
            return; // Type error already added
        }
        const params = parameters;
        for (const [paramName, paramDef] of Object.entries(params)) {
            const basePath = `parameters.${paramName}`;
            if (paramDef === null || typeof paramDef !== "object" || Array.isArray(paramDef)) {
                errors.push({
                    message: `Parameter "${paramName}" must be an object`,
                    severity: "error",
                    path: basePath,
                    code: "INVALID_PARAMETER_TYPE",
                });
                continue;
            }
            const param = paramDef;
            // Check for type property
            if (!("type" in param) || param.type === undefined) {
                warnings.push({
                    message: `Parameter "${paramName}" is missing type definition`,
                    severity: "warning",
                    path: basePath,
                    code: "MISSING_PARAMETER_TYPE",
                });
            }
            else if (typeof param.type !== "string") {
                errors.push({
                    message: `Parameter "${paramName}" type must be a string`,
                    severity: "error",
                    path: `${basePath}.type`,
                    code: "INVALID_PARAMETER_TYPE_VALUE",
                });
            }
            // Validate description if present
            if ("description" in param && typeof param.description !== "string") {
                warnings.push({
                    message: `Parameter "${paramName}" description should be a string`,
                    severity: "warning",
                    path: `${basePath}.description`,
                    code: "INVALID_PARAMETER_DESCRIPTION",
                });
            }
            // Validate required if present
            if ("required" in param && typeof param.required !== "boolean") {
                warnings.push({
                    message: `Parameter "${paramName}" required should be a boolean`,
                    severity: "warning",
                    path: `${basePath}.required`,
                    code: "INVALID_PARAMETER_REQUIRED",
                });
            }
            // Validate enum if present
            if ("enum" in param) {
                if (!Array.isArray(param.enum)) {
                    errors.push({
                        message: `Parameter "${paramName}" enum must be an array`,
                        severity: "error",
                        path: `${basePath}.enum`,
                        code: "INVALID_PARAMETER_ENUM",
                    });
                }
                else {
                    for (let i = 0; i < param.enum.length; i++) {
                        if (typeof param.enum[i] !== "string") {
                            errors.push({
                                message: `Parameter "${paramName}" enum values must be strings`,
                                severity: "error",
                                path: `${basePath}.enum[${i}]`,
                                code: "INVALID_ENUM_VALUE",
                            });
                            break;
                        }
                    }
                }
            }
            // Validate pattern if present
            if ("pattern" in param && typeof param.pattern !== "string") {
                warnings.push({
                    message: `Parameter "${paramName}" pattern should be a string`,
                    severity: "warning",
                    path: `${basePath}.pattern`,
                    code: "INVALID_PARAMETER_PATTERN",
                });
            }
            // Validate minimum/maximum if present
            if ("minimum" in param && typeof param.minimum !== "number") {
                warnings.push({
                    message: `Parameter "${paramName}" minimum should be a number`,
                    severity: "warning",
                    path: `${basePath}.minimum`,
                    code: "INVALID_PARAMETER_MINIMUM",
                });
            }
            if ("maximum" in param && typeof param.maximum !== "number") {
                warnings.push({
                    message: `Parameter "${paramName}" maximum should be a number`,
                    severity: "warning",
                    path: `${basePath}.maximum`,
                    code: "INVALID_PARAMETER_MAXIMUM",
                });
            }
        }
    }
    // ========================================================================
    // Evaluations Validation
    // ========================================================================
    validateEvaluations(evaluations, errors) {
        if (!Array.isArray(evaluations)) {
            return; // Type error already added
        }
        for (let i = 0; i < evaluations.length; i++) {
            const eval_ = evaluations[i];
            const basePath = `evaluations[${i}]`;
            if (eval_ === null || typeof eval_ !== "object" || Array.isArray(eval_)) {
                errors.push({
                    message: `Evaluation at index ${i} must be an object`,
                    severity: "error",
                    path: basePath,
                    code: "INVALID_EVALUATION_TYPE",
                });
                continue;
            }
            const evalObj = eval_;
            // Check required properties
            if (!("sampleInput" in evalObj)) {
                errors.push({
                    message: `Evaluation at index ${i} is missing required property: sampleInput`,
                    severity: "error",
                    path: `${basePath}.sampleInput`,
                    code: "MISSING_EVALUATION_PROPERTY",
                });
            }
            else if (typeof evalObj.sampleInput !== "object" || evalObj.sampleInput === null || Array.isArray(evalObj.sampleInput)) {
                errors.push({
                    message: `Evaluation at index ${i} sampleInput must be an object`,
                    severity: "error",
                    path: `${basePath}.sampleInput`,
                    code: "INVALID_SAMPLE_INPUT_TYPE",
                });
            }
            if (!("expectedBehavior" in evalObj)) {
                errors.push({
                    message: `Evaluation at index ${i} is missing required property: expectedBehavior`,
                    severity: "error",
                    path: `${basePath}.expectedBehavior`,
                    code: "MISSING_EVALUATION_PROPERTY",
                });
            }
            else if (typeof evalObj.expectedBehavior !== "string") {
                errors.push({
                    message: `Evaluation at index ${i} expectedBehavior must be a string`,
                    severity: "error",
                    path: `${basePath}.expectedBehavior`,
                    code: "INVALID_EXPECTED_BEHAVIOR_TYPE",
                });
            }
        }
    }
    // ========================================================================
    // Properties Validation
    // ========================================================================
    validateProperties(properties, errors) {
        if (!Array.isArray(properties)) {
            return; // Type error already added
        }
        for (let i = 0; i < properties.length; i++) {
            const prop = properties[i];
            const basePath = `properties[${i}]`;
            if (prop === null || typeof prop !== "object" || Array.isArray(prop)) {
                errors.push({
                    message: `Property at index ${i} must be an object`,
                    severity: "error",
                    path: basePath,
                    code: "INVALID_PROPERTY_TYPE",
                });
                continue;
            }
            const propObj = prop;
            // Check required properties
            if (!("name" in propObj)) {
                errors.push({
                    message: `Property at index ${i} is missing required property: name`,
                    severity: "error",
                    path: `${basePath}.name`,
                    code: "MISSING_PROPERTY_FIELD",
                });
            }
            else if (typeof propObj.name !== "string") {
                errors.push({
                    message: `Property at index ${i} name must be a string`,
                    severity: "error",
                    path: `${basePath}.name`,
                    code: "INVALID_PROPERTY_NAME_TYPE",
                });
            }
            if (!("description" in propObj)) {
                errors.push({
                    message: `Property at index ${i} is missing required property: description`,
                    severity: "error",
                    path: `${basePath}.description`,
                    code: "MISSING_PROPERTY_FIELD",
                });
            }
            else if (typeof propObj.description !== "string") {
                errors.push({
                    message: `Property at index ${i} description must be a string`,
                    severity: "error",
                    path: `${basePath}.description`,
                    code: "INVALID_PROPERTY_DESCRIPTION_TYPE",
                });
            }
            if (!("testable" in propObj)) {
                errors.push({
                    message: `Property at index ${i} is missing required property: testable`,
                    severity: "error",
                    path: `${basePath}.testable`,
                    code: "MISSING_PROPERTY_FIELD",
                });
            }
            else if (typeof propObj.testable !== "boolean") {
                errors.push({
                    message: `Property at index ${i} testable must be a boolean`,
                    severity: "error",
                    path: `${basePath}.testable`,
                    code: "INVALID_PROPERTY_TESTABLE_TYPE",
                });
            }
        }
    }
    // ========================================================================
    // Gatekeeping Validation
    // ========================================================================
    validateGatekeeping(gatekeeping, errors) {
        if (typeof gatekeeping !== "object" || gatekeeping === null || Array.isArray(gatekeeping)) {
            return; // Type error already added
        }
        const gate = gatekeeping;
        // Check required enabled property
        if (!("enabled" in gate)) {
            errors.push({
                message: "Gatekeeping configuration is missing required property: enabled",
                severity: "error",
                path: "gatekeeping.enabled",
                code: "MISSING_GATEKEEPING_PROPERTY",
            });
        }
        else if (typeof gate.enabled !== "boolean") {
            errors.push({
                message: "Gatekeeping enabled must be a boolean",
                severity: "error",
                path: "gatekeeping.enabled",
                code: "INVALID_GATEKEEPING_ENABLED_TYPE",
            });
        }
        // Validate rules if present
        if ("rules" in gate) {
            if (!Array.isArray(gate.rules)) {
                errors.push({
                    message: "Gatekeeping rules must be an array",
                    severity: "error",
                    path: "gatekeeping.rules",
                    code: "INVALID_GATEKEEPING_RULES_TYPE",
                });
            }
            else {
                for (let i = 0; i < gate.rules.length; i++) {
                    if (typeof gate.rules[i] !== "string") {
                        errors.push({
                            message: "Gatekeeping rule values must be strings",
                            severity: "error",
                            path: `gatekeeping.rules[${i}]`,
                            code: "INVALID_GATEKEEPING_RULE_TYPE",
                        });
                        break;
                    }
                }
            }
        }
    }
    // ========================================================================
    // Cross-Runtime Validation
    // ========================================================================
    validateCrossRuntime(crossRuntime, errors) {
        if (typeof crossRuntime !== "object" || crossRuntime === null || Array.isArray(crossRuntime)) {
            return; // Type error already added
        }
        const cross = crossRuntime;
        // Check required properties
        if (!("enabled" in cross)) {
            errors.push({
                message: "Cross-runtime configuration is missing required property: enabled",
                severity: "error",
                path: "crossRuntime.enabled",
                code: "MISSING_CROSSRUNTIME_PROPERTY",
            });
        }
        else if (typeof cross.enabled !== "boolean") {
            errors.push({
                message: "Cross-runtime enabled must be a boolean",
                severity: "error",
                path: "crossRuntime.enabled",
                code: "INVALID_CROSSRUNTIME_ENABLED_TYPE",
            });
        }
        if (!("runtimes" in cross)) {
            errors.push({
                message: "Cross-runtime configuration is missing required property: runtimes",
                severity: "error",
                path: "crossRuntime.runtimes",
                code: "MISSING_CROSSRUNTIME_PROPERTY",
            });
        }
        else if (!Array.isArray(cross.runtimes)) {
            errors.push({
                message: "Cross-runtime runtimes must be an array",
                severity: "error",
                path: "crossRuntime.runtimes",
                code: "INVALID_CROSSRUNTIME_RUNTIMES_TYPE",
            });
        }
        else {
            for (let i = 0; i < cross.runtimes.length; i++) {
                const runtime = cross.runtimes[i];
                if (typeof runtime !== "string" || !VALID_RUNTIMES.includes(runtime)) {
                    errors.push({
                        message: `Invalid runtime: "${runtime}". Must be one of: ${VALID_RUNTIMES.join(", ")}`,
                        severity: "error",
                        path: `crossRuntime.runtimes[${i}]`,
                        code: "INVALID_RUNTIME_VALUE",
                    });
                }
            }
        }
    }
}
// ============================================================================
// Convenience Functions
// ============================================================================
/**
 * Validate a skill definition against the SkillDefinition schema.
 *
 * @param skill - The skill definition to validate
 * @returns Validation result with errors and warnings
 */
export function validateSchema(skill) {
    const validator = new SchemaValidator();
    return validator.validate(skill);
}
/**
 * Check if a skill definition is valid without detailed error information.
 *
 * @param skill - The skill definition to validate
 * @returns True if valid, false otherwise
 */
export function isValidSkillDefinition(skill) {
    return validateSchema(skill).isValid;
}
//# sourceMappingURL=schema_validator.js.map