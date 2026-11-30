/**
 * Hook Compiler
 *
 * Generates Kiro Agent Hook definitions (`.kiro/hooks/*.json`) from skill
 * specifications and validates them against the Hook Definition Schema in
 * design.md.
 *
 * Supported triggers for generation: PreToolUse, PostToolUse and FileEdited.
 * The validator accepts every trigger in the schema enum (PreToolUse,
 * PostToolUse, FileEdited, AgentSpawn, Stop), so hooks declared explicitly in
 * `skill.metadata.hooks` can use any of them.
 *
 * Note: design.md's configuration examples use the trigger `PostFileSave`, but
 * the schema enum uses `FileEdited`. This module follows the schema enum and
 * rejects `PostFileSave` with a hint.
 *
 * @module skillforge-core/compiler/hook_compiler
 */
import { Compiler } from "../base/index.js";
import type { Hook, HookDefinition, HookTrigger, IntermediateRepresentation, SkillDefinition } from "../types/index.js";
/** Triggers allowed by the Hook Definition Schema. */
export declare const HOOK_SCHEMA_TRIGGERS: readonly ["PreToolUse", "PostToolUse", "FileEdited", "AgentSpawn", "Stop"];
/** A trigger accepted by the Hook Definition Schema. */
export type HookSchemaTrigger = (typeof HOOK_SCHEMA_TRIGGERS)[number];
/** Action types allowed by the Hook Definition Schema. */
export declare const HOOK_SCHEMA_ACTION_TYPES: readonly ["command", "agent"];
/** Triggers for which this compiler generates default hooks. */
export declare const HOOK_COMPILER_DEFAULT_TRIGGERS: readonly ["PreToolUse", "PostToolUse", "FileEdited"];
/** Default command run by the generated PreToolUse security gate. */
export declare const DEFAULT_GATE_COMMAND = "python3 packages/skillforge-core/src/security/gate.py";
/** Default command run by the generated FileEdited evaluation hook. */
export declare const DEFAULT_EVAL_COMMAND = "npm --prefix packages/skillforge-core run test";
/** Error codes reported by hook validation and generation. */
export declare const HookIssueCode: {
    readonly INVALID_SKILL: "HOOK_INVALID_SKILL";
    readonly INVALID_SPEC: "HOOK_INVALID_SPEC";
    readonly INVALID_TYPE: "HOOK_INVALID_TYPE";
    readonly MISSING_FIELD: "HOOK_MISSING_FIELD";
    readonly INVALID_VERSION: "HOOK_INVALID_VERSION";
    readonly INVALID_TRIGGER: "HOOK_INVALID_TRIGGER";
    readonly INVALID_MATCHER: "HOOK_INVALID_MATCHER";
    readonly INVALID_TIMEOUT: "HOOK_INVALID_TIMEOUT";
    readonly INVALID_ACTION_TYPE: "HOOK_INVALID_ACTION_TYPE";
    readonly MISSING_COMMAND: "HOOK_MISSING_COMMAND";
    readonly MISSING_PROMPT: "HOOK_MISSING_PROMPT";
    readonly DUPLICATE_NAME: "HOOK_DUPLICATE_NAME";
    readonly UNKNOWN_PROPERTY: "HOOK_UNKNOWN_PROPERTY";
    readonly IGNORED_ACTION_FIELD: "HOOK_IGNORED_ACTION_FIELD";
    readonly NO_HOOKS: "HOOK_NO_HOOKS";
    readonly TRIGGER_SKIPPED: "HOOK_TRIGGER_SKIPPED";
};
/** An error or warning found while validating or generating hooks. */
export interface HookIssue {
    /** Issue code, one of {@link HookIssueCode}. */
    code: string;
    /** Human-readable description, including the expected value. */
    message: string;
    /** Location in the definition, e.g. `hooks[0].action.command`. */
    path: string;
    /**
     * 1-based line in the definition serialized with
     * {@link serializeHookDefinition}. Absent when the input is not serializable.
     */
    lineNumber?: number;
}
/** Result of validating a hook definition. */
export interface HookValidationResult {
    valid: boolean;
    errors: HookIssue[];
    warnings: HookIssue[];
}
/** Result of generating a hook definition from a skill. */
export interface HookCompileResult {
    success: boolean;
    /** The validated definition. Present only when `success` is true. */
    definition?: HookDefinition;
    errors: HookIssue[];
    warnings: HookIssue[];
}
/**
 * A hook declared in `skill.metadata.hooks`. Same shape as {@link Hook}, but
 * `name` may be omitted and is then generated.
 */
export type HookSpec = Omit<Hook, "name"> & {
    name?: string;
};
/** Options for the hook compiler. */
export interface HookCompilerOptions {
    /**
     * Which default hooks to generate. Defaults to PreToolUse, PostToolUse and
     * FileEdited. Hooks declared in `skill.metadata.hooks` are always included.
     */
    triggers?: readonly HookTrigger[];
    /** Command for the PreToolUse gate. Defaults to {@link DEFAULT_GATE_COMMAND}. */
    gateCommand?: string;
    /** Command for the FileEdited hook. Defaults to {@link DEFAULT_EVAL_COMMAND}. */
    evalCommand?: string;
    /** Matcher for PreToolUse/PostToolUse hooks. Defaults to the escaped skill id. */
    toolMatcher?: string;
    /** Matcher for the FileEdited hook. Defaults to the escaped `skill.sourcePath`. */
    fileMatcher?: string;
}
/**
 * Serialize a hook definition as pretty-printed JSON with a trailing newline.
 * Line numbers in {@link HookIssue} refer to this format.
 */
export declare function serializeHookDefinition(definition: HookDefinition): string;
/**
 * Validate a value against the Hook Definition Schema.
 *
 * Beyond the schema's type checks, this also requires `action.command` for
 * command actions and `action.prompt` for agent actions, requires `matcher` to
 * be a valid regular expression, and rejects duplicate hook names.
 *
 * @param input - Value to validate (typically parsed JSON)
 * @returns Errors and warnings with paths and line numbers
 */
export declare function validateHookDefinition(input: unknown): HookValidationResult;
/**
 * Generate and validate a hook definition from a skill definition.
 *
 * Default hooks (controlled by `options.triggers`):
 * - PreToolUse: security gate command. Generated only when
 *   `skill.gatekeeping.enabled` is true.
 * - PostToolUse: agent prompt that records execution evidence.
 * - FileEdited: runs the evaluation command when the skill source changes.
 *   Needs `skill.sourcePath` or `options.fileMatcher`.
 *
 * Hooks listed in `skill.metadata.hooks` (an array of {@link HookSpec}) are
 * appended after the defaults.
 *
 * @param skill - Skill to generate hooks for
 * @param options - Generation options
 * @returns The validated definition, or the errors that prevented it
 */
export declare function generateHookDefinition(skill: SkillDefinition, options?: HookCompilerOptions): HookCompileResult;
/**
 * Compiler that turns a skill's intermediate representation into a hook
 * definition. `compile()` throws nothing: failures are returned as a
 * `CompilationResult` whose error carries the issues in `details.errors`.
 */
export declare class HookCompiler extends Compiler<HookDefinition> {
    private readonly options;
    protected readonly compilerId = "hook-compiler";
    protected readonly compilerName = "HookCompiler";
    constructor(options?: HookCompilerOptions);
    /**
     * Generate hooks and return all errors and warnings.
     *
     * @param ir - Intermediate representation holding the skill
     */
    generate(ir: IntermediateRepresentation): HookCompileResult;
    protected runCompilation(ir: IntermediateRepresentation): Promise<HookDefinition>;
}
/** Create a {@link HookCompiler}. */
export declare function createHookCompiler(options?: HookCompilerOptions): HookCompiler;
//# sourceMappingURL=hook_compiler.d.ts.map