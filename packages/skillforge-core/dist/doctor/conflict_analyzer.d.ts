/**
 * Conflict Analyzer (Ecosystem Doctor).
 *
 * Scans a set of in-memory skill definitions for problems that only show up
 * when skills are considered together or in a given environment:
 *
 * 1. Identifier collisions
 *    - duplicate skill `id`s (exact match);
 *    - duplicate derived MCP tool names across skills. The MCP compiler names a
 *      tool after the skill `id`, so the derived name is `id`. An explicit
 *      `metadata.mcpToolName` (string) overrides it. Names collide when they are
 *      equal after lower-casing and treating `-` and `_` as the same character.
 *      Exact duplicate ids are reported once, as duplicate ids.
 * 2. Circular parameter dependencies
 *    - a parameter declares dependencies with `dependsOn` or `requires`; each is
 *      a parameter name or an array of parameter names. Both keys are merged.
 *      Cycles, including self-dependencies, are reported with their path, for
 *      example `a -> b -> a`. The walk is a depth-first search that reports one
 *      cycle per back edge, so overlapping cycles may be reported separately.
 *      Dependencies on names that are not parameters of the skill are ignored.
 * 3. Credentials
 *    - A parameter is a credential when `type` is `"secret"` (or `"credential"`),
 *      `secret` is `true`, `credential` is `true`, or, for string or untyped
 *      parameters only, its name contains the words api key, token(s), password
 *      or secret (so an integer `max_tokens` is not a credential). Entries in
 *      `metadata.credentials` (array of names or objects, or an object map) are
 *      credentials too.
 *    - A required credential (`required: true`; metadata entries default to
 *      required) is satisfied by a default that is a Secrets Manager reference
 *      (`{{resolve:secretsmanager:...}}`) or by a non-empty value in
 *      `options.env`. The env var is the explicit `envVar` key if given, else
 *      the parameter name, its UPPER_SNAKE form, or `<SKILL_ID>_<NAME>` in
 *      UPPER_SNAKE form.
 *    - A literal (non-reference) default on any credential is a hardcoded
 *      credential, which the repo forbids.
 *    - Credential values never appear in findings.
 *
 * Malformed skills never throw. They are reported as `malformed-skill` findings.
 *
 * Requirements: 12.6 (remediation guidance for issues found).
 *
 * @module doctor/conflict_analyzer
 */
export type ConflictSeverity = "critical" | "high" | "medium" | "low";
export type ConflictType = "duplicate-skill-id" | "tool-name-collision" | "circular-dependency" | "missing-credential" | "hardcoded-credential" | "malformed-skill";
/** One problem found by the analyzer. */
export interface ConflictFinding {
    readonly type: ConflictType;
    readonly severity: ConflictSeverity;
    /** Skills involved. Skills without a usable id are listed as `#<index>`. */
    readonly skillIds: readonly string[];
    readonly detail: string;
    /** What to do about it (Requirement 12.6). */
    readonly remediation: string;
}
export interface ConflictAnalysisResult {
    /** Findings, most severe first. Equal severities keep discovery order. */
    readonly conflicts: readonly ConflictFinding[];
    readonly hasConflicts: boolean;
}
export interface ConflictAnalyzerOptions {
    /** Environment used to satisfy required credentials. Defaults to `process.env`. */
    env?: Readonly<Record<string, string | undefined>> | undefined;
}
/** Parameter shape this analyzer reads. All fields are optional. */
export interface ConflictParameterInput {
    name?: string | undefined;
    type?: string | readonly string[] | undefined;
    required?: boolean | undefined;
    default?: unknown;
    defaultValue?: unknown;
    secret?: boolean | undefined;
    credential?: boolean | undefined;
    envVar?: string | undefined;
    dependsOn?: string | readonly string[] | undefined;
    requires?: string | readonly string[] | undefined;
}
/**
 * Skill shape this analyzer reads. The core `SkillDefinition` (`parameters` is
 * an array) and the design.md shape (`parameters` is an object map) are both
 * accepted.
 */
export interface ConflictSkillInput {
    id?: string | undefined;
    name?: string | undefined;
    parameters?: Readonly<Record<string, ConflictParameterInput>> | readonly ConflictParameterInput[] | undefined;
    metadata?: Readonly<Record<string, unknown>> | undefined;
}
export declare class ConflictAnalyzer {
    /**
     * Analyze skills for identifier collisions, circular parameter dependencies
     * and credential problems. Never throws.
     */
    analyze(skills: readonly ConflictSkillInput[], options?: ConflictAnalyzerOptions): ConflictAnalysisResult;
    private analyzeList;
    private findDuplicateIds;
    private findToolNameCollisions;
    private findCycles;
    private findCredentialProblems;
}
//# sourceMappingURL=conflict_analyzer.d.ts.map