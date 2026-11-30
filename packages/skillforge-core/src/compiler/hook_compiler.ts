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
import type {
  Hook,
  HookDefinition,
  HookTrigger,
  IntermediateRepresentation,
  SkillDefinition,
} from "../types/index.js";
import { ErrorCode, SkillForgeError } from "../utils/errors.js";

// ============================================================================
// Schema constants
// ============================================================================

/** Triggers allowed by the Hook Definition Schema. */
export const HOOK_SCHEMA_TRIGGERS = [
  "PreToolUse",
  "PostToolUse",
  "FileEdited",
  "AgentSpawn",
  "Stop",
] as const;

/** A trigger accepted by the Hook Definition Schema. */
export type HookSchemaTrigger = (typeof HOOK_SCHEMA_TRIGGERS)[number];

/** Action types allowed by the Hook Definition Schema. */
export const HOOK_SCHEMA_ACTION_TYPES = ["command", "agent"] as const;

/** Triggers for which this compiler generates default hooks. */
export const HOOK_COMPILER_DEFAULT_TRIGGERS = [
  "PreToolUse",
  "PostToolUse",
  "FileEdited",
] as const satisfies readonly HookSchemaTrigger[];

/** Default command run by the generated PreToolUse security gate. */
export const DEFAULT_GATE_COMMAND =
  "python3 packages/skillforge-core/src/security/gate.py";

/** Default command run by the generated FileEdited evaluation hook. */
export const DEFAULT_EVAL_COMMAND =
  "npm --prefix packages/skillforge-core run test";

const GATE_TIMEOUT_SECONDS = 5;
const EVAL_TIMEOUT_SECONDS = 30;
const TRACKING_TIMEOUT_SECONDS = 10;

const KNOWN_HOOK_KEYS = new Set([
  "name",
  "description",
  "trigger",
  "matcher",
  "timeout",
  "enabled",
  "action",
  "async",
]);

// ============================================================================
// Types
// ============================================================================

/** Error codes reported by hook validation and generation. */
export const HookIssueCode = {
  INVALID_SKILL: "HOOK_INVALID_SKILL",
  INVALID_SPEC: "HOOK_INVALID_SPEC",
  INVALID_TYPE: "HOOK_INVALID_TYPE",
  MISSING_FIELD: "HOOK_MISSING_FIELD",
  INVALID_VERSION: "HOOK_INVALID_VERSION",
  INVALID_TRIGGER: "HOOK_INVALID_TRIGGER",
  INVALID_MATCHER: "HOOK_INVALID_MATCHER",
  INVALID_TIMEOUT: "HOOK_INVALID_TIMEOUT",
  INVALID_ACTION_TYPE: "HOOK_INVALID_ACTION_TYPE",
  MISSING_COMMAND: "HOOK_MISSING_COMMAND",
  MISSING_PROMPT: "HOOK_MISSING_PROMPT",
  DUPLICATE_NAME: "HOOK_DUPLICATE_NAME",
  UNKNOWN_PROPERTY: "HOOK_UNKNOWN_PROPERTY",
  IGNORED_ACTION_FIELD: "HOOK_IGNORED_ACTION_FIELD",
  NO_HOOKS: "HOOK_NO_HOOKS",
  TRIGGER_SKIPPED: "HOOK_TRIGGER_SKIPPED",
} as const;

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
export type HookSpec = Omit<Hook, "name"> & { name?: string };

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

// ============================================================================
// Helpers
// ============================================================================

type PathSegment = string | number;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Escape a literal string for use inside a regular expression. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatPath(path: readonly PathSegment[]): string {
  let out = "";
  for (const segment of path) {
    if (typeof segment === "number") {
      out += `[${segment}]`;
    } else {
      out += out === "" ? segment : `.${segment}`;
    }
  }
  return out === "" ? "(root)" : out;
}

/**
 * Find the 1-based line of `path` in the lines of `JSON.stringify(x, null, 2)`.
 * Falls back to the deepest ancestor that exists.
 */
function locateLine(
  lines: readonly string[],
  path: readonly PathSegment[]
): number | undefined {
  let cursor = 0;
  let found: number | undefined = lines.length > 0 ? 1 : undefined;
  for (let i = 0; i < path.length; i++) {
    const segment = path[i] as PathSegment;
    const indent = " ".repeat(2 * (i + 1));
    const key = typeof segment === "string" ? `${JSON.stringify(segment)}:` : "";
    let count = 0;
    let match = -1;
    for (let l = cursor + 1; l < lines.length; l++) {
      const line = lines[l] as string;
      if (!line.startsWith(indent)) break;
      if (line.charAt(indent.length) === " ") continue;
      const rest = line.slice(indent.length);
      if (typeof segment === "string") {
        if (rest.startsWith(key)) {
          match = l;
          break;
        }
      } else if (!rest.startsWith("}") && !rest.startsWith("]")) {
        if (count === segment) {
          match = l;
          break;
        }
        count++;
      }
    }
    if (match === -1) return found;
    cursor = match;
    found = match + 1;
  }
  return found;
}

/**
 * Serialize a hook definition as pretty-printed JSON with a trailing newline.
 * Line numbers in {@link HookIssue} refer to this format.
 */
export function serializeHookDefinition(definition: HookDefinition): string {
  return `${JSON.stringify(definition, null, 2)}\n`;
}

// ============================================================================
// Validation
// ============================================================================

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
export function validateHookDefinition(input: unknown): HookValidationResult {
  let lines: string[] | undefined;
  try {
    const text = JSON.stringify(input, null, 2);
    lines = typeof text === "string" ? text.split("\n") : undefined;
  } catch {
    lines = undefined;
  }

  const errors: HookIssue[] = [];
  const warnings: HookIssue[] = [];

  const make = (
    code: string,
    message: string,
    path: readonly PathSegment[]
  ): HookIssue => {
    const issue: HookIssue = { code, message, path: formatPath(path) };
    const line = lines ? locateLine(lines, path) : undefined;
    if (line !== undefined) issue.lineNumber = line;
    return issue;
  };
  const error = (code: string, message: string, path: readonly PathSegment[]) =>
    errors.push(make(code, message, path));
  const warn = (code: string, message: string, path: readonly PathSegment[]) =>
    warnings.push(make(code, message, path));

  if (!isRecord(input)) {
    error(
      HookIssueCode.INVALID_TYPE,
      "Hook definition must be an object with 'version' and 'hooks'.",
      []
    );
    return { valid: false, errors, warnings };
  }

  if (input["version"] === undefined) {
    error(HookIssueCode.MISSING_FIELD, "Missing required field 'version' (must be \"v1\").", [
      "version",
    ]);
  } else if (input["version"] !== "v1") {
    error(
      HookIssueCode.INVALID_VERSION,
      `Invalid version ${JSON.stringify(input["version"])}; must be "v1".`,
      ["version"]
    );
  }

  const hooks = input["hooks"];
  if (hooks === undefined) {
    error(HookIssueCode.MISSING_FIELD, "Missing required field 'hooks' (must be an array).", [
      "hooks",
    ]);
  } else if (!Array.isArray(hooks)) {
    error(HookIssueCode.INVALID_TYPE, "'hooks' must be an array.", ["hooks"]);
  } else {
    const seenNames = new Map<string, number>();
    hooks.forEach((hook: unknown, index) => {
      validateHook(hook, index, error, warn);
      if (isRecord(hook) && isNonEmptyString(hook["name"])) {
        const first = seenNames.get(hook["name"]);
        if (first === undefined) {
          seenNames.set(hook["name"], index);
        } else {
          error(
            HookIssueCode.DUPLICATE_NAME,
            `Hook name ${JSON.stringify(hook["name"])} is already used by hooks[${first}]; names must be unique.`,
            ["hooks", index, "name"]
          );
        }
      }
    });
  }

  return { valid: errors.length === 0, errors, warnings };
}

type Report = (code: string, message: string, path: readonly PathSegment[]) => unknown;

function validateHook(hook: unknown, index: number, error: Report, warn: Report): void {
  const base: PathSegment[] = ["hooks", index];
  if (!isRecord(hook)) {
    error(HookIssueCode.INVALID_TYPE, "Each hook must be an object.", base);
    return;
  }

  for (const key of Object.keys(hook)) {
    if (!KNOWN_HOOK_KEYS.has(key)) {
      warn(
        HookIssueCode.UNKNOWN_PROPERTY,
        `Unknown property '${key}' is not part of the hook schema.`,
        [...base, key]
      );
    }
  }

  // name
  if (hook["name"] === undefined) {
    error(HookIssueCode.MISSING_FIELD, "Missing required field 'name'.", base);
  } else if (!isNonEmptyString(hook["name"])) {
    error(HookIssueCode.INVALID_TYPE, "'name' must be a non-empty string.", [...base, "name"]);
  }

  // description
  if (hook["description"] !== undefined && typeof hook["description"] !== "string") {
    error(HookIssueCode.INVALID_TYPE, "'description' must be a string.", [
      ...base,
      "description",
    ]);
  }

  // trigger
  const trigger = hook["trigger"];
  if (trigger === undefined) {
    error(
      HookIssueCode.MISSING_FIELD,
      `Missing required field 'trigger' (one of ${HOOK_SCHEMA_TRIGGERS.join(", ")}).`,
      base
    );
  } else if (
    typeof trigger !== "string" ||
    !(HOOK_SCHEMA_TRIGGERS as readonly string[]).includes(trigger)
  ) {
    const hint =
      trigger === "PostFileSave"
        ? " 'PostFileSave' is not in the schema enum; use 'FileEdited'."
        : "";
    error(
      HookIssueCode.INVALID_TRIGGER,
      `Invalid trigger ${JSON.stringify(trigger)}; must be one of ${HOOK_SCHEMA_TRIGGERS.join(", ")}.${hint}`,
      [...base, "trigger"]
    );
  }

  // matcher
  if (hook["matcher"] !== undefined) {
    if (typeof hook["matcher"] !== "string") {
      error(HookIssueCode.INVALID_TYPE, "'matcher' must be a string.", [...base, "matcher"]);
    } else {
      try {
        new RegExp(hook["matcher"]);
      } catch (e) {
        error(
          HookIssueCode.INVALID_MATCHER,
          `'matcher' is not a valid regular expression: ${e instanceof Error ? e.message : String(e)}`,
          [...base, "matcher"]
        );
      }
    }
  }

  // timeout
  const timeout = hook["timeout"];
  if (timeout !== undefined && (typeof timeout !== "number" || !Number.isInteger(timeout) || timeout < 0)) {
    error(
      HookIssueCode.INVALID_TIMEOUT,
      `'timeout' must be an integer >= 0 (seconds); got ${JSON.stringify(timeout) ?? String(timeout)}.`,
      [...base, "timeout"]
    );
  }

  // enabled / async
  for (const key of ["enabled", "async"] as const) {
    if (hook[key] !== undefined && typeof hook[key] !== "boolean") {
      error(HookIssueCode.INVALID_TYPE, `'${key}' must be a boolean.`, [...base, key]);
    }
  }

  // action
  const action = hook["action"];
  if (action === undefined) {
    error(HookIssueCode.MISSING_FIELD, "Missing required field 'action'.", base);
    return;
  }
  const actionPath = [...base, "action"];
  if (!isRecord(action)) {
    error(HookIssueCode.INVALID_TYPE, "'action' must be an object with a 'type'.", actionPath);
    return;
  }
  const type = action["type"];
  if (type === undefined) {
    error(
      HookIssueCode.MISSING_FIELD,
      `Missing required field 'action.type' (one of ${HOOK_SCHEMA_ACTION_TYPES.join(", ")}).`,
      actionPath
    );
    return;
  }
  if (type !== "command" && type !== "agent") {
    error(
      HookIssueCode.INVALID_ACTION_TYPE,
      `Invalid action type ${JSON.stringify(type)}; must be one of ${HOOK_SCHEMA_ACTION_TYPES.join(", ")}.`,
      [...actionPath, "type"]
    );
    return;
  }
  for (const key of ["command", "prompt"] as const) {
    if (action[key] !== undefined && typeof action[key] !== "string") {
      error(HookIssueCode.INVALID_TYPE, `'action.${key}' must be a string.`, [
        ...actionPath,
        key,
      ]);
    }
  }
  const other = type === "command" ? "prompt" : "command";
  if (type === "command" && !isNonEmptyString(action["command"])) {
    if (action["command"] === undefined) {
      error(HookIssueCode.MISSING_COMMAND, "Action of type 'command' requires a non-empty 'command'.", actionPath);
    } else if (typeof action["command"] === "string") {
      error(HookIssueCode.MISSING_COMMAND, "'action.command' must not be empty.", [...actionPath, "command"]);
    }
  }
  if (type === "agent" && !isNonEmptyString(action["prompt"])) {
    if (action["prompt"] === undefined) {
      error(HookIssueCode.MISSING_PROMPT, "Action of type 'agent' requires a non-empty 'prompt'.", actionPath);
    } else if (typeof action["prompt"] === "string") {
      error(HookIssueCode.MISSING_PROMPT, "'action.prompt' must not be empty.", [...actionPath, "prompt"]);
    }
  }
  if (action[other] !== undefined) {
    warn(
      HookIssueCode.IGNORED_ACTION_FIELD,
      `'action.${other}' is ignored for actions of type '${type}'.`,
      [...actionPath, other]
    );
  }
}

// ============================================================================
// Generation
// ============================================================================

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
export function generateHookDefinition(
  skill: SkillDefinition,
  options: HookCompilerOptions = {}
): HookCompileResult {
  const errors: HookIssue[] = [];
  const warnings: HookIssue[] = [];

  if (!isRecord(skill) || !isNonEmptyString(skill.id) || !isNonEmptyString(skill.name)) {
    errors.push({
      code: HookIssueCode.INVALID_SKILL,
      message: "Skill must have a non-empty 'id' and 'name' to generate hooks.",
      path: "skill",
    });
    return { success: false, errors, warnings };
  }

  const triggers = options.triggers ?? HOOK_COMPILER_DEFAULT_TRIGGERS;
  const prefix = `SkillForge ${skill.name}`;
  const toolMatcher = options.toolMatcher ?? `.*${escapeRegex(skill.id)}.*`;
  const hooks: unknown[] = [];

  for (const trigger of new Set(triggers)) {
    switch (trigger) {
      case "PreToolUse":
        if (skill.gatekeeping?.enabled === true) {
          hooks.push({
            name: `${prefix} PreToolUse Gate`,
            description: `Evaluates tool calls for the "${skill.name}" skill against security policies before they run.`,
            trigger: "PreToolUse",
            matcher: toolMatcher,
            timeout: GATE_TIMEOUT_SECONDS,
            enabled: true,
            action: { type: "command", command: options.gateCommand ?? DEFAULT_GATE_COMMAND },
          } satisfies Hook);
        } else {
          warnings.push({
            code: HookIssueCode.TRIGGER_SKIPPED,
            message:
              "PreToolUse hook skipped: the skill does not enable gatekeeping (set gatekeeping.enabled).",
            path: "skill.gatekeeping",
          });
        }
        break;
      case "PostToolUse":
        hooks.push({
          name: `${prefix} PostToolUse Tracker`,
          description: `Records execution evidence after tool calls for the "${skill.name}" skill.`,
          trigger: "PostToolUse",
          matcher: toolMatcher,
          timeout: TRACKING_TIMEOUT_SECONDS,
          enabled: true,
          action: {
            type: "agent",
            prompt: `Record execution evidence (inputs, outputs and pass/fail status) for the "${skill.name}" skill tool call that just finished.`,
          },
        } satisfies Hook);
        break;
      case "FileEdited": {
        const matcher =
          options.fileMatcher ??
          (isNonEmptyString(skill.sourcePath)
            ? `.*${escapeRegex(skill.sourcePath)}$`
            : undefined);
        if (matcher === undefined) {
          warnings.push({
            code: HookIssueCode.TRIGGER_SKIPPED,
            message:
              "FileEdited hook skipped: set skill.sourcePath or options.fileMatcher to say which files to watch.",
            path: "skill.sourcePath",
          });
        } else {
          hooks.push({
            name: `${prefix} FileEdited Evaluator`,
            description: `Re-runs evaluations when the "${skill.name}" skill source is edited.`,
            trigger: "FileEdited",
            matcher,
            timeout: EVAL_TIMEOUT_SECONDS,
            enabled: true,
            action: { type: "command", command: options.evalCommand ?? DEFAULT_EVAL_COMMAND },
          } satisfies Hook);
        }
        break;
      }
      default:
        warnings.push({
          code: HookIssueCode.TRIGGER_SKIPPED,
          message: `No default hook is generated for trigger '${trigger}'. Declare it in skill.metadata.hooks.`,
          path: "options.triggers",
        });
    }
  }

  const declared = skill.metadata?.["hooks"];
  if (declared !== undefined) {
    if (!Array.isArray(declared)) {
      errors.push({
        code: HookIssueCode.INVALID_SPEC,
        message: "skill.metadata.hooks must be an array of hook specifications.",
        path: "skill.metadata.hooks",
      });
    } else {
      declared.forEach((spec: unknown, i) => {
        hooks.push(
          isRecord(spec) ? { name: `${prefix} Custom Hook ${i + 1}`, ...spec } : spec
        );
      });
    }
  }

  if (errors.length > 0) return { success: false, errors, warnings };

  const candidate = { version: "v1", hooks };
  const validation = validateHookDefinition(candidate);
  warnings.push(...validation.warnings);
  if (!validation.valid) {
    return { success: false, errors: validation.errors, warnings };
  }
  if (hooks.length === 0) {
    warnings.push({
      code: HookIssueCode.NO_HOOKS,
      message: "No hooks were generated for this skill.",
      path: "hooks",
    });
  }
  return { success: true, definition: candidate as HookDefinition, errors, warnings };
}

// ============================================================================
// Compiler
// ============================================================================

/**
 * Compiler that turns a skill's intermediate representation into a hook
 * definition. `compile()` throws nothing: failures are returned as a
 * `CompilationResult` whose error carries the issues in `details.errors`.
 */
export class HookCompiler extends Compiler<HookDefinition> {
  protected readonly compilerId = "hook-compiler";
  protected readonly compilerName = "HookCompiler";

  constructor(private readonly options: HookCompilerOptions = {}) {
    super();
  }

  /**
   * Generate hooks and return all errors and warnings.
   *
   * @param ir - Intermediate representation holding the skill
   */
  public generate(ir: IntermediateRepresentation): HookCompileResult {
    if (!isRecord(ir) || !isRecord(ir.skill)) {
      return {
        success: false,
        errors: [
          {
            code: HookIssueCode.INVALID_SKILL,
            message: "Intermediate representation must contain a 'skill'.",
            path: "ir.skill",
          },
        ],
        warnings: [],
      };
    }
    return generateHookDefinition(ir.skill, this.options);
  }

  protected async runCompilation(ir: IntermediateRepresentation): Promise<HookDefinition> {
    const result = this.generate(ir);
    for (const warning of result.warnings) {
      this.logger.warn(`${warning.path}: ${warning.message}`);
    }
    if (!result.success || result.definition === undefined) {
      const summary = result.errors.map((e) => `${e.path}: ${e.message}`).join("; ");
      throw new SkillForgeError(
        ErrorCode.COMPILATION_ERROR,
        `Hook compilation failed with ${result.errors.length} error(s): ${summary}`,
        {
          details: { errors: result.errors, warnings: result.warnings },
          filePath: ir.skill?.sourcePath,
          lineNumber: result.errors.find((e) => e.lineNumber !== undefined)?.lineNumber,
          remediation: ["Fix the listed hook fields and compile again."],
        }
      );
    }
    return result.definition;
  }
}

/** Create a {@link HookCompiler}. */
export function createHookCompiler(options: HookCompilerOptions = {}): HookCompiler {
  return new HookCompiler(options);
}
