/**
 * Semantic Validator for Skill Definitions.
 *
 * Checks logical consistency that syntax and schema validation cannot catch:
 * - Parameter consistency across skill types
 * - Testability of property definitions
 * - Custom validation rules
 *
 * Implements Task 2.3.4: Create semantic validator
 *
 * @module validation/semantic_validator
 * @see Requirements 10.4
 */

import {
  Validator,
  type ValidationResult,
  type ValidationError as BaseValidationError,
  type ValidationWarning as BaseValidationWarning,
} from "../base/index.js";
import type { ValidationError, SchemaValidationResult } from "./schema_validator.js";

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Result of semantic validation, returned by `check()` and `validateSemantics()`.
 * Same shape as the schema validation result. The inherited async `validate()`
 * returns the base `ValidationResult` instead.
 */
export type SemanticValidationResult = SchemaValidationResult;

/**
 * A violation reported by a custom rule.
 * A plain string is shorthand for `{ message }`.
 */
export type CustomRuleViolation =
  | string
  | {
      message: string;
      /** JSON path to the offending field. Defaults to `customRules[i]`. */
      path?: string;
      /** Error code. Defaults to `CUSTOM_RULE_VIOLATION`. */
      code?: string;
      /** Defaults to `error`. */
      severity?: "error" | "warning";
    };

/**
 * A custom validation rule. Receives the skill definition and returns the
 * violations found (an empty array means the skill passes).
 */
export type CustomValidationRule = (
  skill: Record<string, unknown>
) => readonly CustomRuleViolation[];

/**
 * Options for the semantic validator.
 */
export interface SemanticValidatorOptions {
  /** Custom rules applied after the built-in checks. */
  customRules?: readonly CustomValidationRule[];
}

// ============================================================================
// Constants
// ============================================================================

/** Parameter types accepted without a warning (JSON Schema primitive types). */
const KNOWN_PARAMETER_TYPES: ReadonlySet<string> = new Set([
  "string",
  "integer",
  "number",
  "boolean",
  "array",
  "object",
  "null",
]);

/**
 * For each skill type, name fragments at least one parameter is expected to
 * contain. A miss produces a warning, not an error.
 */
export const SKILL_TYPE_PARAMETER_HINTS: Readonly<
  Record<string, { fragments: readonly string[]; code: string; message: string }>
> = {
  "cloud-infrastructure": {
    fragments: ["resource", "arn", "region"],
    code: "CLOUD_PARAM_RECOMMENDATION",
    message: "Cloud infrastructure skills should include a resource, ARN, or region parameter",
  },
  narrative: {
    fragments: ["content", "story", "plot"],
    code: "NARRATIVE_PARAM_RECOMMENDATION",
    message: "Narrative skills should include a content, story, or plot parameter",
  },
  "data-processing": {
    fragments: ["input", "source", "data"],
    code: "DATA_PARAM_RECOMMENDATION",
    message: "Data processing skills should include an input, source, or data parameter",
  },
  "api-client": {
    fragments: ["endpoint", "url", "method"],
    code: "API_PARAM_RECOMMENDATION",
    message: "API client skills should include an endpoint, url, or method parameter",
  },
};

// ============================================================================
// Helpers
// ============================================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ============================================================================
// Semantic Validator Implementation
// ============================================================================

/**
 * Semantic Validator for Skill Definitions.
 *
 * Extends the base `Validator`, so `validate()` is async and returns the base
 * `ValidationResult`. Use `check()` for the synchronous, richer result (severity
 * and JSON path per finding).
 *
 * Intended to run after the schema validator. It tolerates malformed input by
 * skipping the checks that need the missing structure, so it never throws.
 *
 * @example
 * ```typescript
 * const validator = new SemanticValidator({
 *   customRules: [(skill) => (skill.name === "" ? ["name must not be empty"] : [])],
 * });
 * const result = validator.check(skill);
 * ```
 */
export class SemanticValidator extends Validator<unknown> {
  protected readonly validatorId = "semantic-validator";
  protected readonly validatorName = "Semantic Validator";

  private readonly customRules: CustomValidationRule[];

  constructor(options: SemanticValidatorOptions = {}) {
    super();
    this.customRules = [...(options.customRules ?? [])];
  }

  /**
   * Register an additional custom rule.
   */
  addRule(rule: CustomValidationRule): void {
    this.customRules.push(rule);
  }

  /**
   * Run the base `Validator` pipeline: maps the `check()` result onto the base
   * `ValidationResult` (`path` becomes `field`, `severity` moves to `details`).
   */
  protected async runValidation(skill: unknown): Promise<ValidationResult> {
    const result = this.check(skill);
    const errors: BaseValidationError[] = result.errors.map((e) => ({
      code: e.code,
      message: e.message,
      ...(e.path !== "" ? { field: e.path } : {}),
      details: { severity: e.severity },
    }));
    const warnings: BaseValidationWarning[] = result.warnings.map((w) => ({
      code: w.code,
      message: w.message,
      ...(w.path !== "" ? { field: w.path } : {}),
    }));
    return {
      valid: result.isValid,
      ...(errors.length > 0 ? { errors } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }
  /**
   * Check a skill definition for semantic correctness.
   *
   * @param skill - The skill definition to validate
   * @returns Validation result with errors and warnings
   */
  check(skill: unknown): SemanticValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationError[] = [];

    if (!isRecord(skill)) {
      errors.push({
        message: "Skill definition must be an object",
        severity: "error",
        path: "",
        code: "INVALID_TYPE",
      });
      return { isValid: false, errors, warnings };
    }

    this.checkParameterConsistency(skill, errors, warnings);
    this.checkEvaluationConsistency(skill, warnings);
    this.checkPropertyTestability(skill, errors, warnings);
    this.applyCustomRules(skill, errors, warnings);

    return { isValid: errors.length === 0, errors, warnings };
  }

  // ========================================================================
  // Parameter Consistency
  // ========================================================================

  private checkParameterConsistency(
    skill: Record<string, unknown>,
    errors: ValidationError[],
    warnings: ValidationError[]
  ): void {
    if (!isRecord(skill.parameters)) return;

    const parameters = skill.parameters;
    const names = Object.keys(parameters);

    // Skill-type-specific expectations
    if (typeof skill.skillType === "string" && names.length > 0) {
      const hint = SKILL_TYPE_PARAMETER_HINTS[skill.skillType];
      if (hint !== undefined) {
        const matches = names.some((n) =>
          hint.fragments.some((f) => n.toLowerCase().includes(f))
        );
        if (!matches) {
          warnings.push({
            message: hint.message,
            severity: "warning",
            path: "parameters",
            code: hint.code,
          });
        }
      }
    }

    for (const [name, def] of Object.entries(parameters)) {
      if (!isRecord(def)) continue; // Reported by the schema validator
      this.checkParameter(name, def, errors, warnings);
    }
  }

  private checkParameter(
    name: string,
    def: Record<string, unknown>,
    errors: ValidationError[],
    warnings: ValidationError[]
  ): void {
    const path = `parameters.${name}`;
    const type = typeof def.type === "string" ? def.type : undefined;

    if (type !== undefined && !KNOWN_PARAMETER_TYPES.has(type)) {
      warnings.push({
        message: `Parameter "${name}" has unusual type: ${type}`,
        severity: "warning",
        path: `${path}.type`,
        code: "UNKNOWN_PARAM_TYPE",
      });
    }

    // Conflicting numeric bounds
    const rangeKeys: Record<string, [string, string]> = {
      string: ["minLength", "maxLength"],
      array: ["minItems", "maxItems"],
      number: ["minimum", "maximum"],
      integer: ["minimum", "maximum"],
    };
    const keys = type !== undefined ? rangeKeys[type] : undefined;
    if (keys !== undefined) {
      const [lowKey, highKey] = keys;
      const low = def[lowKey];
      const high = def[highKey];
      if (typeof low === "number" && typeof high === "number" && low > high) {
        errors.push({
          message: `Parameter "${name}" has ${lowKey} (${low}) greater than ${highKey} (${high})`,
          severity: "error",
          path,
          code: "CONSTRAINT_CONFLICT",
        });
      }
    }

    // Constraints that do not apply to the declared type
    if (type !== undefined && "pattern" in def && type !== "string") {
      warnings.push({
        message: `Parameter "${name}" has a pattern but its type is "${type}"`,
        severity: "warning",
        path: `${path}.pattern`,
        code: "PATTERN_TYPE_MISMATCH",
      });
    }

    if (typeof def.pattern === "string") {
      try {
        new RegExp(def.pattern);
      } catch {
        errors.push({
          message: `Parameter "${name}" has an invalid regular expression pattern: ${def.pattern}`,
          severity: "error",
          path: `${path}.pattern`,
          code: "INVALID_PATTERN",
        });
      }
    }

    // Enum consistency
    if (Array.isArray(def.enum)) {
      if (def.enum.length === 0) {
        errors.push({
          message: `Parameter "${name}" has an empty enum, so no value can satisfy it`,
          severity: "error",
          path: `${path}.enum`,
          code: "EMPTY_ENUM",
        });
      } else if (new Set(def.enum).size !== def.enum.length) {
        warnings.push({
          message: `Parameter "${name}" enum contains duplicate values`,
          severity: "warning",
          path: `${path}.enum`,
          code: "DUPLICATE_ENUM_VALUE",
        });
      }

      // Enum values are strings, so they only fit string parameters
      if (type !== undefined && type !== "string") {
        errors.push({
          message: `Parameter "${name}" has string enum values but its type is "${type}"`,
          severity: "error",
          path: `${path}.enum`,
          code: "ENUM_TYPE_MISMATCH",
        });
      }
    }
  }

  // ========================================================================
  // Evaluation / Parameter Consistency
  // ========================================================================

  private checkEvaluationConsistency(
    skill: Record<string, unknown>,
    warnings: ValidationError[]
  ): void {
    if (!isRecord(skill.parameters) || !Array.isArray(skill.evaluations)) return;

    const parameters = skill.parameters;
    const requiredNames = Object.entries(parameters)
      .filter(([, def]) => isRecord(def) && def.required === true)
      .map(([name]) => name);

    skill.evaluations.forEach((evaluation: unknown, i: number) => {
      if (!isRecord(evaluation) || !isRecord(evaluation.sampleInput)) return;
      const input = evaluation.sampleInput;
      const base = `evaluations[${i}].sampleInput`;

      for (const key of Object.keys(input)) {
        if (!(key in parameters)) {
          warnings.push({
            message: `Evaluation ${i} sampleInput uses "${key}", which is not a declared parameter`,
            severity: "warning",
            path: `${base}.${key}`,
            code: "UNKNOWN_EVALUATION_INPUT",
          });
        }
      }

      for (const name of requiredNames) {
        if (!(name in input)) {
          warnings.push({
            message: `Evaluation ${i} sampleInput is missing required parameter "${name}"`,
            severity: "warning",
            path: base,
            code: "MISSING_REQUIRED_EVALUATION_INPUT",
          });
        }
      }
    });
  }

  // ========================================================================
  // Property Testability
  // ========================================================================

  private checkPropertyTestability(
    skill: Record<string, unknown>,
    errors: ValidationError[],
    warnings: ValidationError[]
  ): void {
    if (!Array.isArray(skill.properties)) return;

    const hasParameters = isRecord(skill.parameters) && Object.keys(skill.parameters).length > 0;
    const seen = new Map<string, number>();

    skill.properties.forEach((prop: unknown, i: number) => {
      if (!isRecord(prop)) return; // Reported by the schema validator
      const path = `properties[${i}]`;
      const propName = typeof prop.name === "string" ? prop.name : `#${i}`;

      if (typeof prop.name === "string") {
        const first = seen.get(prop.name);
        if (first !== undefined) {
          errors.push({
            message: `Property "${prop.name}" is already defined at properties[${first}]`,
            severity: "error",
            path: `${path}.name`,
            code: "DUPLICATE_PROPERTY_NAME",
          });
        } else {
          seen.set(prop.name, i);
        }
      }

      if ("invariant" in prop && prop.invariant !== undefined && typeof prop.invariant !== "string") {
        errors.push({
          message: `Property "${propName}" invariant must be a string`,
          severity: "error",
          path: `${path}.invariant`,
          code: "INVALID_INVARIANT_TYPE",
        });
        return;
      }

      if (prop.testable === true) {
        const invariant = typeof prop.invariant === "string" ? prop.invariant.trim() : "";
        if (invariant === "") {
          errors.push({
            message: `Property "${propName}" is marked testable but has no invariant`,
            severity: "error",
            path: `${path}.invariant`,
            code: "MISSING_PROPERTY_INVARIANT",
          });
        }

        if (!hasParameters) {
          warnings.push({
            message: `Property "${propName}" is testable but the skill defines no parameters to generate inputs from`,
            severity: "warning",
            path,
            code: "TESTABLE_WITHOUT_PARAMETERS",
          });
        }
      }
    });
  }

  // ========================================================================
  // Custom Rules
  // ========================================================================

  private applyCustomRules(
    skill: Record<string, unknown>,
    errors: ValidationError[],
    warnings: ValidationError[]
  ): void {
    this.customRules.forEach((rule, i) => {
      const defaultPath = `customRules[${i}]`;
      let violations: readonly CustomRuleViolation[];
      try {
        violations = rule(skill);
      } catch (e) {
        warnings.push({
          message: `Custom rule ${i} threw an exception: ${e instanceof Error ? e.message : String(e)}`,
          severity: "warning",
          path: defaultPath,
          code: "CUSTOM_RULE_ERROR",
        });
        return;
      }

      for (const violation of violations) {
        const v = typeof violation === "string" ? { message: violation } : violation;
        const severity = v.severity ?? "error";
        const entry: ValidationError = {
          message: v.message,
          severity,
          path: v.path ?? defaultPath,
          code: v.code ?? "CUSTOM_RULE_VIOLATION",
        };
        (severity === "error" ? errors : warnings).push(entry);
      }
    });
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

/**
 * Check a skill definition for semantic correctness.
 *
 * @param skill - The skill definition to validate
 * @param options - Optional custom rules
 * @returns Validation result with errors and warnings
 */
export function validateSemantics(
  skill: unknown,
  options: SemanticValidatorOptions = {}
): SemanticValidationResult {
  return new SemanticValidator(options).check(skill);
}
