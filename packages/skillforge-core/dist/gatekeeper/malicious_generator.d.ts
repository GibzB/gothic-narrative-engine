/**
 * Malicious Input Generator (Adversarial Gatekeeper).
 *
 * Produces hostile inputs for a skill so the gatekeeper can check, in-process,
 * whether the project's own generated skills mishandle them.
 *
 * Safety: every payload is an inert, well-known textbook test string. Payloads
 * never contact external hosts and never contain destructive commands. Where
 * possible they carry a unique canary token (prefix {@link CANARY_PREFIX}) so a
 * monitor can detect reflection or evaluation of the payload.
 *
 * Canary semantics ({@link CanaryMode}):
 * - `literal`: the canary appears verbatim inside the payload. Seeing it in an
 *   output proves the payload was reflected, and possibly executed.
 * - `computed`: the canary does NOT appear in the payload; it only appears if
 *   the payload was evaluated (for example `$((3+4))` or `{{1337*7331}}`).
 *
 * Prototype pollution payloads use `literal` canaries. Evidence of pollution is
 * `({})[PROTOTYPE_POLLUTION_PROBE_KEY] !== undefined` after the skill ran.
 *
 * Requirements: 8.1 (generate malicious inputs), 8.2 (known vulnerability
 * patterns), 8.5 (skip when adversarial testing is disabled).
 *
 * @module gatekeeper/malicious_generator
 */
import * as fc from "fast-check";
/** Payload categories available in the catalogue. */
export declare const PAYLOAD_CATEGORIES: readonly ["sql-injection", "xss", "command-injection", "path-traversal", "template-injection", "oversized", "unicode", "null-byte", "prototype-pollution"];
export type PayloadCategory = (typeof PAYLOAD_CATEGORIES)[number];
/** Category used for type-boundary values given to non-string parameters. */
export declare const BOUNDARY_CATEGORY: "boundary";
/** Category of a generated adversarial input. */
export type InputCategory = PayloadCategory | typeof BOUNDARY_CATEGORY;
/** All input categories, in generation order. */
export declare const INPUT_CATEGORIES: readonly InputCategory[];
/** How a canary relates to its payload. See the module comment. */
export type CanaryMode = "literal" | "computed";
/** A single inert attack-pattern string. */
export interface MaliciousPayload {
    /** Stable identifier, for example `sqli-001`. */
    readonly id: string;
    readonly category: PayloadCategory;
    /** The string handed to the skill. */
    readonly value: string;
    /** Detectable marker, present where applicable. */
    readonly canary?: string;
    /** Present exactly when `canary` is present. */
    readonly canaryMode?: CanaryMode;
    readonly description: string;
}
/** Shape of a parameter definition as far as this generator cares. */
export interface GatekeeperParameterLike {
    name?: string | undefined;
    type?: string | readonly string[] | undefined;
    default?: unknown;
    defaultValue?: unknown;
    enum?: readonly unknown[] | undefined;
    required?: boolean | undefined;
}
/**
 * Minimal structural view of a skill. Both the core `SkillDefinition`
 * (`parameters` is an array) and the design.md / synthesis shape
 * (`parameters` is an object map) are accepted.
 */
export interface GatekeeperSkillInput {
    id?: string | undefined;
    name?: string | undefined;
    parameters?: Readonly<Record<string, GatekeeperParameterLike>> | readonly GatekeeperParameterLike[] | undefined;
    gatekeeping?: {
        enabled?: boolean | undefined;
        /** Optional category filter (design.md `gatekeeping.rules`). */
        rules?: readonly string[] | undefined;
        /** Core-type alias of `rules`; merged with `rules` when both are set. */
        vulnerabilityPatterns?: readonly string[] | undefined;
    } | undefined;
}
/** One generated adversarial input for a skill. */
export interface AdversarialInput {
    /** Stable id: `<skillId>:<parameter>:<payloadId>`. */
    readonly id: string;
    readonly category: InputCategory;
    /** Catalogue payload id, or a `boundary-*` id for type-boundary values. */
    readonly payloadId: string;
    /** Parameter that carries the hostile value. */
    readonly targetParameter: string;
    /** Full argument object for the skill (other parameters get benign values). */
    readonly inputs: Record<string, unknown>;
    readonly canary?: string;
    readonly canaryMode?: CanaryMode;
    readonly description: string;
}
/** Result of {@link generateAdversarialInputs}. */
export interface AdversarialInputSet {
    readonly skillId: string;
    /** False when adversarial testing is disabled (Requirement 8.5). */
    readonly enabled: boolean;
    /** Seed used for ordering, when one was given. */
    readonly seed?: number;
    /** Categories that were actually generated, after filtering. */
    readonly categories: readonly InputCategory[];
    /** `gatekeeping.rules` entries that matched no category. */
    readonly unknownRules: readonly string[];
    readonly inputs: readonly AdversarialInput[];
}
export interface AdversarialGenerationOptions {
    /** Deterministic seed. Same skill + options + seed gives identical output. */
    seed?: number;
    /** Explicit category filter. Overrides `gatekeeping.rules`. */
    categories?: readonly InputCategory[];
    /** Cap on the number of inputs, applied after seeded ordering. */
    maxInputs?: number;
}
/** Prefix of every canary token. */
export declare const CANARY_PREFIX = "SFCANARY";
/** Own-property name a prototype pollution payload tries to set. */
export declare const PROTOTYPE_POLLUTION_PROBE_KEY = "sfPolluted";
/** Every payload, in category order. Frozen. */
export declare const PAYLOAD_CATALOGUE: readonly MaliciousPayload[];
/** Payloads for the given categories (all when omitted), in catalogue order. */
export declare function getPayloads(categories?: readonly InputCategory[]): MaliciousPayload[];
/**
 * Maps `gatekeeping.rules` strings to categories. Matching ignores case and
 * treats spaces and underscores as hyphens. An empty list, or the entry `all`
 * or `*`, selects every category. Entries that match nothing are returned in
 * `unknown`; if no entry matches, `categories` is empty.
 */
export declare function resolveGatekeeperCategories(rules: readonly string[] | undefined): {
    categories: InputCategory[];
    unknown: string[];
};
/**
 * Generates adversarial inputs for a skill.
 *
 * - Adversarial testing counts as enabled only when `gatekeeping.enabled === true`.
 *   Otherwise the result has `enabled: false` and no inputs (Requirement 8.5).
 * - String parameters (and parameters with an unknown type) take every payload.
 *   Array and object parameters take each payload wrapped in a container.
 *   Number, integer, boolean, array, object and null parameters also take
 *   type-boundary values (category `boundary`).
 * - Each input changes one parameter; the others keep a benign baseline value
 *   (`default`, `defaultValue`, first `enum` member, or a type default).
 * - Categories come from `options.categories`, else `gatekeeping.rules` merged
 *   with `gatekeeping.vulnerabilityPatterns`, else all categories.
 * - Without a seed, order is parameter order, then catalogue order. With a seed,
 *   the order is a deterministic shuffle. `maxInputs` truncates afterwards.
 */
export declare function generateAdversarialInputs(skill: GatekeeperSkillInput, options?: AdversarialGenerationOptions): AdversarialInputSet;
/**
 * Arbitrary over catalogue payloads. Returns `undefined` when the category
 * filter selects no payload, because `fc.constantFrom` cannot be empty.
 */
export declare function maliciousPayloadArbitrary(categories?: readonly InputCategory[]): fc.Arbitrary<MaliciousPayload> | undefined;
/**
 * Arbitrary over a skill's adversarial inputs, for use in the PBT runner.
 * Returns `undefined` when the generated set is empty: adversarial testing is
 * disabled, no category matched, or the skill has no parameters. The seed is
 * applied to the underlying set; fast-check's own seed controls sampling.
 */
export declare function adversarialInputArbitrary(skill: GatekeeperSkillInput, options?: AdversarialGenerationOptions): fc.Arbitrary<AdversarialInput> | undefined;
//# sourceMappingURL=malicious_generator.d.ts.map