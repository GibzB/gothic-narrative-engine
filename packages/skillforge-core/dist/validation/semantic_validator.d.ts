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
import { Validator, type ValidationResult } from "../base/index.js";
import type { SchemaValidationResult } from "./schema_validator.js";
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
export type CustomRuleViolation = string | {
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
export type CustomValidationRule = (skill: Record<string, unknown>) => readonly CustomRuleViolation[];
/**
 * Options for the semantic validator.
 */
export interface SemanticValidatorOptions {
    /** Custom rules applied after the built-in checks. */
    customRules?: readonly CustomValidationRule[];
}
/**
 * For each skill type, name fragments at least one parameter is expected to
 * contain. A miss produces a warning, not an error.
 */
export declare const SKILL_TYPE_PARAMETER_HINTS: Readonly<Record<string, {
    fragments: readonly string[];
    code: string;
    message: string;
}>>;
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
export declare class SemanticValidator extends Validator<unknown> {
    protected readonly validatorId = "semantic-validator";
    protected readonly validatorName = "Semantic Validator";
    private readonly customRules;
    constructor(options?: SemanticValidatorOptions);
    /**
     * Register an additional custom rule.
     */
    addRule(rule: CustomValidationRule): void;
    /**
     * Run the base `Validator` pipeline: maps the `check()` result onto the base
     * `ValidationResult` (`path` becomes `field`, `severity` moves to `details`).
     */
    protected runValidation(skill: unknown): Promise<ValidationResult>;
    /**
     * Check a skill definition for semantic correctness.
     *
     * @param skill - The skill definition to validate
     * @returns Validation result with errors and warnings
     */
    check(skill: unknown): SemanticValidationResult;
    private checkParameterConsistency;
    private checkParameter;
    private checkEvaluationConsistency;
    private checkPropertyTestability;
    private applyCustomRules;
}
/**
 * Check a skill definition for semantic correctness.
 *
 * @param skill - The skill definition to validate
 * @param options - Optional custom rules
 * @returns Validation result with errors and warnings
 */
export declare function validateSemantics(skill: unknown, options?: SemanticValidatorOptions): SemanticValidationResult;
//# sourceMappingURL=semantic_validator.d.ts.map