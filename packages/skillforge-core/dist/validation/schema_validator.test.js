/**
 * Tests for the Schema Validator.
 *
 * Tests the validator's ability to:
 * - Validate against SkillDefinition schema
 * - Check required properties and nested object validity
 *
 * @module validation/schema_validator.test
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { validateSchema, isValidSkillDefinition, } from "./schema_validator.js";
// ============================================================================
// Basic Validation Tests
// ============================================================================
test("validateSchema - should validate a minimal valid skill definition", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "A test skill for unit testing",
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
    assert.is(result.errors.length, 0, "Should have no errors");
});
test("validateSchema - should validate a complete valid skill definition", () => {
    const skill = {
        id: "comprehensive-skill",
        name: "Comprehensive Skill",
        description: "A skill with all fields",
        skillType: "cloud-infrastructure",
        parameters: {
            region: {
                type: "string",
                description: "AWS region",
                required: true,
                enum: ["us-east-1", "us-west-2"],
            },
        },
        evaluations: [
            {
                sampleInput: { region: "us-east-1" },
                expectedBehavior: "Should return region info",
            },
        ],
        properties: [
            {
                name: "regionValidation",
                description: "Validates region parameter",
                testable: true,
            },
        ],
        gatekeeping: {
            enabled: true,
            rules: ["no-hardcoded-secrets"],
        },
        crossRuntime: {
            enabled: true,
            runtimes: ["python", "typescript"],
        },
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
    assert.is(result.errors.length, 0, "Should have no errors");
});
test("validateSchema - should fail on missing required properties", () => {
    const skill = {
        name: "Missing ID",
        description: "A skill without an id",
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.length > 0, "Should have errors");
    assert.ok(result.errors.some((e) => e.code === "MISSING_REQUIRED_PROPERTY" && e.path === "id"), "Should have missing id error");
    assert.ok(result.errors.some((e) => e.code === "MISSING_REQUIRED_PROPERTY" && e.path === "parameters"), "Should have missing parameters error");
});
test("validateSchema - should fail on null input", () => {
    const result = validateSchema(null);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.is(result.errors.length, 1, "Should have one error");
    assert.is(result.errors[0].code, "INVALID_TYPE", "Should have invalid type error");
});
test("validateSchema - should fail on array input", () => {
    const result = validateSchema([]);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.is(result.errors[0].code, "MISSING_REQUIRED_PROPERTY", "Should have missing property error");
});
// ============================================================================
// Property Type Validation Tests
// ============================================================================
test("validateSchema - should fail on invalid id format", () => {
    const skill = {
        id: "Invalid_ID_Format",
        name: "Invalid ID",
        description: "Has invalid ID format",
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_ID_FORMAT"), "Should have invalid id format error");
});
test("validateSchema - should fail on non-string id", () => {
    const skill = {
        id: 123,
        name: "Numeric ID",
        description: "Has numeric ID",
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "id" && e.code === "INVALID_TYPE"), "Should have invalid type error for id");
});
test("validateSchema - should fail on non-string name", () => {
    const skill = {
        id: "test-skill",
        name: 123,
        description: "Has numeric name",
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "name" && e.code === "INVALID_TYPE"), "Should have invalid type error for name");
});
test("validateSchema - should fail on non-string description", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: 123,
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "description" && e.code === "INVALID_TYPE"), "Should have invalid type error for description");
});
test("validateSchema - should fail on non-object parameters", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: "invalid",
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "parameters" && e.code === "INVALID_TYPE"), "Should have invalid type error for parameters");
});
// ============================================================================
// Skill Type Validation Tests
// ============================================================================
test("validateSchema - should accept all valid skill types", () => {
    const validTypes = ["cloud-infrastructure", "narrative", "data-processing", "api-client"];
    for (const skillType of validTypes) {
        const skill = {
            id: "test-skill",
            name: "Test Skill",
            description: "Test",
            skillType,
            parameters: {},
        };
        const result = validateSchema(skill);
        assert.ok(result.isValid, `Skill type ${skillType} should be valid`);
    }
});
test("validateSchema - should fail on invalid skill type", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        skillType: "invalid-type",
        parameters: {},
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_SKILL_TYPE"), "Should have invalid skill type error");
});
// ============================================================================
// Parameters Validation Tests
// ============================================================================
test("validateSchema - should validate parameter definitions", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {
            region: {
                type: "string",
                description: "AWS region",
                required: true,
                enum: ["us-east-1", "us-west-2"],
                pattern: "^[a-z]{2}-[a-z]+-[0-9]+$",
            },
            count: {
                type: "number",
                minimum: 1,
                maximum: 100,
            },
        },
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
});
test("validateSchema - should warn on missing parameter type", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {
            myParam: {
                description: "No type specified",
            },
        },
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass (type is optional)");
    assert.ok(result.warnings.some((w) => w.code === "MISSING_PARAMETER_TYPE"), "Should warn about missing parameter type");
});
test("validateSchema - should fail on invalid parameter enum", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {
            region: {
                type: "string",
                enum: "not-an-array", // Should be an array
            },
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_PARAMETER_ENUM"), "Should have invalid enum error");
});
// ============================================================================
// Evaluations Validation Tests
// ============================================================================
test("validateSchema - should validate evaluation definitions", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        evaluations: [
            {
                sampleInput: { region: "us-east-1" },
                expectedBehavior: "Should return region info",
            },
        ],
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
});
test("validateSchema - should fail on missing sampleInput", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        evaluations: [
            {
                expectedBehavior: "Should return region info",
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_EVALUATION_PROPERTY"), "Should have missing evaluation property error");
});
test("validateSchema - should fail on missing expectedBehavior", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        evaluations: [
            {
                sampleInput: { region: "us-east-1" },
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_EVALUATION_PROPERTY"), "Should have missing evaluation property error");
});
test("validateSchema - should fail on non-array evaluations", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        evaluations: "not-an-array",
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "evaluations" && e.code === "INVALID_TYPE"), "Should have invalid type error");
});
// ============================================================================
// Properties Validation Tests
// ============================================================================
test("validateSchema - should validate property definitions", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        properties: [
            {
                name: "regionValidation",
                description: "Validates region parameter",
                testable: true,
            },
        ],
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
});
test("validateSchema - should fail on missing property name", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        properties: [
            {
                description: "Validates region parameter",
                testable: true,
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_PROPERTY_FIELD"), "Should have missing property field error");
});
test("validateSchema - should fail on missing property testable", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        properties: [
            {
                name: "regionValidation",
                description: "Validates region parameter",
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_PROPERTY_FIELD"), "Should have missing property field error");
});
test("validateSchema - should fail on non-boolean testable", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        properties: [
            {
                name: "regionValidation",
                description: "Validates region parameter",
                testable: "yes", // Should be boolean
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_PROPERTY_TESTABLE_TYPE"), "Should have invalid testable type error");
});
// ============================================================================
// Gatekeeping Validation Tests
// ============================================================================
test("validateSchema - should validate gatekeeping configuration", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        gatekeeping: {
            enabled: true,
            rules: ["no-hardcoded-secrets", "require-auth"],
        },
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
});
test("validateSchema - should fail on missing gatekeeping enabled", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        gatekeeping: {
            rules: ["no-hardcoded-secrets"],
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_GATEKEEPING_PROPERTY"), "Should have missing gatekeeping property error");
});
test("validateSchema - should fail on non-boolean gatekeeping enabled", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        gatekeeping: {
            enabled: "yes",
            rules: [],
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_GATEKEEPING_ENABLED_TYPE"), "Should have invalid enabled type error");
});
test("validateSchema - should fail on non-array gatekeeping rules", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        gatekeeping: {
            enabled: true,
            rules: "not-an-array",
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_GATEKEEPING_RULES_TYPE"), "Should have invalid rules type error");
});
// ============================================================================
// Cross-Runtime Validation Tests
// ============================================================================
test("validateSchema - should validate cross-runtime configuration", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            enabled: true,
            runtimes: ["python", "typescript"],
        },
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
});
test("validateSchema - should fail on missing cross-runtime enabled", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            runtimes: ["python"],
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_CROSSRUNTIME_PROPERTY"), "Should have missing cross-runtime property error");
});
test("validateSchema - should fail on missing cross-runtime runtimes", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            enabled: true,
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "MISSING_CROSSRUNTIME_PROPERTY"), "Should have missing cross-runtime property error");
});
test("validateSchema - should fail on invalid runtime value", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            enabled: true,
            runtimes: ["python", "java"], // java is not valid
        },
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.code === "INVALID_RUNTIME_VALUE"), "Should have invalid runtime value error");
});
test("validateSchema - should accept valid runtimes", () => {
    const skillPython = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            enabled: true,
            runtimes: ["python"],
        },
    };
    const skillTypescript = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        crossRuntime: {
            enabled: true,
            runtimes: ["typescript"],
        },
    };
    assert.ok(validateSchema(skillPython).isValid, "Python runtime should be valid");
    assert.ok(validateSchema(skillTypescript).isValid, "TypeScript runtime should be valid");
});
// ============================================================================
// Unknown Property Warning Tests
// ============================================================================
test("validateSchema - should warn on unknown properties", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {},
        unknownProp: "some value",
    };
    const result = validateSchema(skill);
    assert.ok(result.isValid, "Validation should pass");
    assert.ok(result.warnings.some((w) => w.code === "UNKNOWN_PROPERTY" && w.path === "unknownProp"), "Should warn about unknown property");
});
// ============================================================================
// Convenience Function Tests
// ============================================================================
test("isValidSkillDefinition - should return true for valid skill", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "A test skill",
        parameters: {},
    };
    assert.ok(isValidSkillDefinition(skill), "Should return true for valid skill");
});
test("isValidSkillDefinition - should return false for invalid skill", () => {
    const skill = {
        name: "Missing ID",
    };
    assert.not.ok(isValidSkillDefinition(skill), "Should return false for invalid skill");
});
// ============================================================================
// Error Path Tests
// ============================================================================
test("validateSchema - should include correct path in nested errors", () => {
    const skill = {
        id: "test-skill",
        name: "Test Skill",
        description: "Test",
        parameters: {
            region: {
                type: 123, // Should be string
            },
        },
        evaluations: [
            {
                expectedBehavior: 123, // Should be string
            },
        ],
        properties: [
            {
                description: "Test",
                testable: "yes", // Should be boolean
            },
        ],
    };
    const result = validateSchema(skill);
    assert.not.ok(result.isValid, "Validation should fail");
    assert.ok(result.errors.some((e) => e.path === "parameters.region.type"), "Should have error at parameters.region.type");
    assert.ok(result.errors.some((e) => e.path === "evaluations[0].expectedBehavior"), "Should have error at evaluations[0].expectedBehavior");
    assert.ok(result.errors.some((e) => e.path === "properties[0].name"), "Should have error at properties[0].name");
});
// Run all tests
test.run();
//# sourceMappingURL=schema_validator.test.js.map