/**
 * Tests for the Semantic Validator.
 *
 * Covers:
 * - Parameter consistency across skill types
 * - Property testability (testable: true requires an invariant)
 * - Custom validation rules
 *
 * @module validation/semantic_validator.test
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { Validator } from "../base/index.js";
import { SemanticValidator, validateSemantics } from "./semantic_validator.js";
function skill(overrides = {}) {
    return {
        id: "test-skill",
        name: "Test Skill",
        description: "A test skill",
        parameters: {},
        ...overrides,
    };
}
function codes(items) {
    return items.map((i) => i.code);
}
// ============================================================================
// Basics
// ============================================================================
test("extends the Validator base class", () => {
    const validator = new SemanticValidator();
    assert.ok(validator instanceof Validator);
});
test("validate() returns the base ValidationResult with field and details", async () => {
    const validator = new SemanticValidator({
        customRules: [
            () => [{ message: "soft", severity: "warning", path: "description", code: "STYLE" }],
            () => [{ message: "hard", path: "name", code: "BAD_NAME" }],
            () => ["no path given"],
        ],
    });
    const result = await validator.validate(skill());
    assert.is(result.valid, false);
    assert.equal(result.errors, [
        { code: "BAD_NAME", message: "hard", field: "name", details: { severity: "error" } },
        {
            code: "CUSTOM_RULE_VIOLATION",
            message: "no path given",
            field: "customRules[2]",
            details: { severity: "error" },
        },
    ]);
    assert.equal(result.warnings, [{ code: "STYLE", message: "soft", field: "description" }]);
    assert.is(await validator.isValid(skill()), false);
});
test("validate() omits errors and warnings when there are none", async () => {
    const result = await new SemanticValidator().validate(skill());
    assert.equal(result, { valid: true });
});
test("accepts a minimal skill", () => {
    const result = validateSemantics(skill());
    assert.ok(result.isValid);
    assert.is(result.errors.length, 0);
    assert.is(result.warnings.length, 0);
});
test("rejects non-object input without throwing", () => {
    for (const input of [null, undefined, "x", 42, []]) {
        const result = validateSemantics(input);
        assert.not.ok(result.isValid);
        assert.equal(codes(result.errors), ["INVALID_TYPE"]);
    }
});
test("tolerates malformed structure that the schema validator reports", () => {
    const result = validateSemantics({
        parameters: "nope",
        properties: [null, 5, "x"],
        evaluations: [null],
    });
    assert.ok(result.isValid);
});
// ============================================================================
// Parameter consistency
// ============================================================================
test("flags minLength greater than maxLength", () => {
    const result = validateSemantics(skill({ parameters: { name: { type: "string", minLength: 10, maxLength: 2 } } }));
    assert.not.ok(result.isValid);
    assert.equal(codes(result.errors), ["CONSTRAINT_CONFLICT"]);
    assert.is(result.errors[0]?.path, "parameters.name");
});
test("flags minimum greater than maximum for numbers and integers", () => {
    for (const type of ["number", "integer"]) {
        const result = validateSemantics(skill({ parameters: { count: { type, minimum: 5, maximum: 1 } } }));
        assert.equal(codes(result.errors), ["CONSTRAINT_CONFLICT"]);
    }
});
test("allows equal bounds", () => {
    const result = validateSemantics(skill({ parameters: { count: { type: "integer", minimum: 3, maximum: 3 } } }));
    assert.ok(result.isValid);
});
test("flags invalid regular expression patterns", () => {
    const result = validateSemantics(skill({ parameters: { id: { type: "string", pattern: "([a-z" } } }));
    assert.equal(codes(result.errors), ["INVALID_PATTERN"]);
    assert.is(result.errors[0]?.path, "parameters.id.pattern");
});
test("warns when pattern is used on a non-string parameter", () => {
    const result = validateSemantics(skill({ parameters: { count: { type: "number", pattern: "^\\d+$" } } }));
    assert.ok(result.isValid);
    assert.equal(codes(result.warnings), ["PATTERN_TYPE_MISMATCH"]);
});
test("flags empty enum and enum on non-string parameter", () => {
    const result = validateSemantics(skill({
        parameters: {
            mode: { type: "string", enum: [] },
            level: { type: "number", enum: ["1", "2"] },
        },
    }));
    assert.equal(codes(result.errors), ["EMPTY_ENUM", "ENUM_TYPE_MISMATCH"]);
});
test("warns about duplicate enum values and unknown parameter types", () => {
    const result = validateSemantics(skill({
        parameters: {
            mode: { type: "string", enum: ["a", "a"] },
            blob: { type: "binary" },
        },
    }));
    assert.ok(result.isValid);
    assert.equal(codes(result.warnings).sort(), ["DUPLICATE_ENUM_VALUE", "UNKNOWN_PARAM_TYPE"]);
});
test("warns when parameters do not fit the skill type", () => {
    const cases = [
        ["cloud-infrastructure", "CLOUD_PARAM_RECOMMENDATION"],
        ["narrative", "NARRATIVE_PARAM_RECOMMENDATION"],
        ["data-processing", "DATA_PARAM_RECOMMENDATION"],
        ["api-client", "API_PARAM_RECOMMENDATION"],
    ];
    for (const [skillType, code] of cases) {
        const result = validateSemantics(skill({ skillType, parameters: { unrelated: { type: "string" } } }));
        assert.ok(result.isValid, `${skillType} should still be valid`);
        assert.equal(codes(result.warnings), [code]);
    }
});
test("does not warn when a parameter matches the skill type", () => {
    const result = validateSemantics(skill({
        skillType: "cloud-infrastructure",
        parameters: { resourceArn: { type: "string" } },
    }));
    assert.is(result.warnings.length, 0);
});
test("does not apply skill type hints to skills without parameters", () => {
    const result = validateSemantics(skill({ skillType: "narrative" }));
    assert.is(result.warnings.length, 0);
});
test("warns when evaluation input disagrees with declared parameters", () => {
    const result = validateSemantics(skill({
        parameters: { region: { type: "string", required: true } },
        evaluations: [{ sampleInput: { zone: "x" }, expectedBehavior: "ok" }],
    }));
    assert.ok(result.isValid);
    assert.equal(codes(result.warnings).sort(), [
        "MISSING_REQUIRED_EVALUATION_INPUT",
        "UNKNOWN_EVALUATION_INPUT",
    ]);
    assert.ok(result.warnings.some((w) => w.path === "evaluations[0].sampleInput.zone"));
});
// ============================================================================
// Property testability
// ============================================================================
test("errors when a testable property has no invariant", () => {
    const result = validateSemantics(skill({
        parameters: { region: { type: "string" } },
        properties: [{ name: "p", description: "d", testable: true }],
    }));
    assert.not.ok(result.isValid);
    assert.equal(codes(result.errors), ["MISSING_PROPERTY_INVARIANT"]);
    assert.is(result.errors[0]?.path, "properties[0].invariant");
});
test("treats a blank invariant as missing", () => {
    const result = validateSemantics(skill({
        parameters: { region: { type: "string" } },
        properties: [{ name: "p", description: "d", testable: true, invariant: "   " }],
    }));
    assert.equal(codes(result.errors), ["MISSING_PROPERTY_INVARIANT"]);
});
test("accepts a testable property with an invariant", () => {
    const result = validateSemantics(skill({
        parameters: { region: { type: "string" } },
        properties: [
            { name: "p", description: "d", testable: true, invariant: "region is valid" },
        ],
    }));
    assert.ok(result.isValid);
    assert.is(result.warnings.length, 0);
});
test("does not require an invariant for non-testable properties", () => {
    const result = validateSemantics(skill({ properties: [{ name: "p", description: "d", testable: false }] }));
    assert.ok(result.isValid);
});
test("errors on non-string invariant and duplicate property names", () => {
    const result = validateSemantics(skill({
        parameters: { a: { type: "string" } },
        properties: [
            { name: "p", description: "d", testable: true, invariant: 5 },
            { name: "p", description: "d", testable: false },
        ],
    }));
    assert.equal(codes(result.errors), ["INVALID_INVARIANT_TYPE", "DUPLICATE_PROPERTY_NAME"]);
    assert.is(result.errors[1]?.path, "properties[1].name");
});
test("warns when a testable property has no parameters to draw inputs from", () => {
    const result = validateSemantics(skill({
        properties: [{ name: "p", description: "d", testable: true, invariant: "holds" }],
    }));
    assert.ok(result.isValid);
    assert.equal(codes(result.warnings), ["TESTABLE_WITHOUT_PARAMETERS"]);
});
// ============================================================================
// Custom rules
// ============================================================================
test("applies custom rules and reports string violations as errors", () => {
    const validator = new SemanticValidator({
        customRules: [(s) => (s.name === "Test Skill" ? ["name is reserved"] : [])],
    });
    const result = validator.check(skill());
    assert.not.ok(result.isValid);
    assert.equal(result.errors, [
        {
            message: "name is reserved",
            severity: "error",
            path: "customRules[0]",
            code: "CUSTOM_RULE_VIOLATION",
        },
    ]);
});
test("custom rules can set path, code and severity", () => {
    const validator = new SemanticValidator();
    validator.addRule(() => [
        { message: "soft", severity: "warning", path: "description", code: "STYLE" },
    ]);
    const result = validator.check(skill());
    assert.ok(result.isValid);
    assert.equal(result.warnings, [
        { message: "soft", severity: "warning", path: "description", code: "STYLE" },
    ]);
});
test("a throwing custom rule becomes a warning and later rules still run", () => {
    const result = validateSemantics(skill(), {
        customRules: [
            () => {
                throw new Error("boom");
            },
            () => ["second rule ran"],
        ],
    });
    assert.equal(codes(result.warnings), ["CUSTOM_RULE_ERROR"]);
    assert.ok(result.warnings[0]?.message.includes("boom"));
    assert.equal(result.errors.map((e) => e.path), ["customRules[1]"]);
});
test("custom rules do not run against non-object input", () => {
    let called = false;
    validateSemantics(null, {
        customRules: [
            () => {
                called = true;
                return [];
            },
        ],
    });
    assert.not.ok(called);
});
test.run();
//# sourceMappingURL=semantic_validator.test.js.map