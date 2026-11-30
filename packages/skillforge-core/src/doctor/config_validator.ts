/**
 * Config Validator
 *
 * Read-only check of the Kiro configuration files in a workspace:
 * - `.kiro/hooks/*.json`: JSON syntax (with line and column), then the Hook
 *   Definition Schema via `validateHookDefinition`.
 * - `.kiro/settings/mcp.json` (when present): JSON syntax, then the shape of
 *   `mcpServers`.
 * - The `.kiro/hooks/` directory itself: exists, holds only `.json` files, and
 *   is not empty.
 *
 * Nothing here writes to disk, and `validateWorkspace` never throws: I/O
 * problems are reported as issues.
 *
 * @module skillforge-core/doctor/config_validator
 * @see Requirements 12.4
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Validator } from "../base/index.js";
import type { ValidationError, ValidationResult, ValidationWarning } from "../base/index.js";
import { HOOK_SCHEMA_TRIGGERS, HookIssueCode, validateHookDefinition } from "../compiler/hook_compiler.js";
import { JsonSyntaxError, parseJsonLocated } from "../compiler/json_locator.js";
import type { LocatedJson } from "../compiler/json_locator.js";

// ============================================================================
// Types
// ============================================================================

/** How serious a configuration finding is. Only `error` makes the workspace invalid. */
export type ConfigIssueSeverity = "error" | "warning" | "info";

/** Codes for findings that originate in this module. Hook schema findings keep their `HOOK_*` codes. */
export const ConfigIssueCode = {
  INVALID_ROOT: "CONFIG_INVALID_ROOT",
  IO_ERROR: "CONFIG_IO_ERROR",
  FILE_TOO_LARGE: "CONFIG_FILE_TOO_LARGE",
  JSON_SYNTAX: "CONFIG_JSON_SYNTAX",
  HOOKS_DIR_MISSING: "CONFIG_HOOKS_DIR_MISSING",
  HOOKS_DIR_NOT_DIRECTORY: "CONFIG_HOOKS_DIR_NOT_DIRECTORY",
  HOOKS_DIR_EMPTY: "CONFIG_HOOKS_DIR_EMPTY",
  HOOKS_UNEXPECTED_FILE: "CONFIG_HOOKS_UNEXPECTED_FILE",
  HOOKS_UNEXPECTED_DIRECTORY: "CONFIG_HOOKS_UNEXPECTED_DIRECTORY",
  HOOK_POST_FILE_SAVE_TRIGGER: "CONFIG_HOOK_POST_FILE_SAVE_TRIGGER",
  MCP_INVALID_TYPE: "CONFIG_MCP_INVALID_TYPE",
  MCP_MISSING_SERVERS: "CONFIG_MCP_MISSING_SERVERS",
  MCP_MISSING_COMMAND: "CONFIG_MCP_MISSING_COMMAND",
  MCP_URL_ONLY_SERVER: "CONFIG_MCP_URL_ONLY_SERVER",
} as const;

/** A finding about one configuration file or directory. */
export interface ConfigIssue {
  severity: ConfigIssueSeverity;
  /** Stable code, a {@link ConfigIssueCode} value or a `HOOK_*` code from the hook compiler. */
  code: string;
  /** Absolute path of the file or directory the finding is about. */
  file: string;
  /** 1-based line of the problem, when known. */
  line?: number;
  /** 1-based column of the problem, when known (JSON syntax errors only). */
  column?: number;
  message: string;
  /** What to do about it. */
  remediation: string;
}

/** Result of {@link ConfigValidator.validateWorkspace}. */
export interface ConfigValidationReport {
  /** True when no issue has severity `error`. */
  valid: boolean;
  issues: ConfigIssue[];
}

// ============================================================================
// Constants and helpers
// ============================================================================

/** Largest configuration file that will be read. Real hook and MCP files are a few KB. */
const MAX_CONFIG_BYTES = 5 * 1024 * 1024;

/** Files that the OS creates by itself and that are never worth a warning. */
const IGNORED_ENTRIES = new Set([".DS_Store", "Thumbs.db"]);

type PathSegment = string | number;
type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errnoCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Turn `hooks[0].action.command` (the format used by the hook compiler) into path segments. */
function parseIssuePath(path: string): PathSegment[] {
  if (path === "(root)") return [];
  const segments: PathSegment[] = [];
  const pattern = /\[(\d+)\]|([^.[\]]+)/g;
  for (const match of path.matchAll(pattern)) {
    if (match[1] !== undefined) {
      segments.push(Number(match[1]));
    } else if (match[2] !== undefined) {
      segments.push(match[2]);
    }
  }
  return segments;
}

function valueAt(root: unknown, path: readonly PathSegment[]): unknown {
  let current: unknown = root;
  for (const segment of path) {
    if (typeof segment === "number") {
      if (!Array.isArray(current)) return undefined;
      current = current[segment];
    } else {
      if (!isRecord(current)) return undefined;
      current = current[segment];
    }
  }
  return current;
}

function remediationForHookIssue(code: string, path: string): string {
  switch (code) {
    case HookIssueCode.MISSING_FIELD:
      return `Add the missing field (see ${path}). A hook file needs "version": "v1" and a "hooks" array; each hook needs "name", "trigger" and "action".`;
    case HookIssueCode.INVALID_VERSION:
      return 'Set "version" to "v1".';
    case HookIssueCode.INVALID_TRIGGER:
      return `Set "trigger" to one of: ${HOOK_SCHEMA_TRIGGERS.join(", ")}.`;
    case HookIssueCode.INVALID_MATCHER:
      return 'Make "matcher" a valid regular expression, for example ".*\\\\.ts$".';
    case HookIssueCode.INVALID_TIMEOUT:
      return 'Set "timeout" to a whole number of seconds, 0 or greater.';
    case HookIssueCode.INVALID_ACTION_TYPE:
      return 'Set "action.type" to "command" or "agent".';
    case HookIssueCode.MISSING_COMMAND:
      return 'Give the "command" action a non-empty "command" string.';
    case HookIssueCode.MISSING_PROMPT:
      return 'Give the "agent" action a non-empty "prompt" string.';
    case HookIssueCode.DUPLICATE_NAME:
      return "Rename one of the hooks so every hook name in the file is unique.";
    case HookIssueCode.UNKNOWN_PROPERTY:
      return `Remove ${path} or fix its spelling. Kiro ignores properties the schema does not define.`;
    case HookIssueCode.IGNORED_ACTION_FIELD:
      return `Remove ${path}; it has no effect for this action type.`;
    default:
      return `Fix ${path} so it matches the hook definition schema.`;
  }
}

// ============================================================================
// Validator
// ============================================================================

/**
 * Validates the Kiro configuration files in a workspace.
 *
 * Extends the base `Validator` with the workspace root directory as input, so
 * `validate(rootDir)` returns the generic `ValidationResult`. Use
 * {@link ConfigValidator.validateWorkspace} for the full report, which carries
 * severities, columns and remediation text.
 */
export class ConfigValidator extends Validator<string> {
  protected readonly validatorId = "config-validator";
  protected readonly validatorName = "ConfigValidator";

  /**
   * Check `<rootDir>/.kiro/hooks/*.json` and `<rootDir>/.kiro/settings/mcp.json`.
   *
   * @param rootDir - Workspace root (the directory that contains `.kiro/`)
   * @returns Every finding. Never throws.
   */
  public async validateWorkspace(rootDir: string): Promise<ConfigValidationReport> {
    const issues: ConfigIssue[] = [];
    try {
      if (typeof rootDir !== "string" || rootDir.trim() === "") {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.INVALID_ROOT,
          file: String(rootDir),
          message: "The workspace root must be a non-empty directory path.",
          remediation: "Pass the path of the directory that contains the .kiro/ folder.",
        });
      } else {
        await this.checkHooksDirectory(join(rootDir, ".kiro", "hooks"), issues);
        await this.checkMcpConfig(join(rootDir, ".kiro", "settings", "mcp.json"), issues);
      }
    } catch (error) {
      // Defensive: every expected failure is handled above.
      issues.push({
        severity: "error",
        code: ConfigIssueCode.IO_ERROR,
        file: typeof rootDir === "string" ? rootDir : String(rootDir),
        message: `Unexpected failure while validating the workspace: ${describeError(error)}`,
        remediation: "Check that the workspace is readable and run the check again.",
      });
    }
    return { valid: !issues.some((issue) => issue.severity === "error"), issues };
  }

  /** Base-class hook: maps the workspace report onto the generic validation result. */
  protected async runValidation(rootDir: string): Promise<ValidationResult> {
    const report = await this.validateWorkspace(rootDir);
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    for (const issue of report.issues) {
      if (issue.severity === "info") continue;
      const entry: ValidationError & ValidationWarning = {
        code: issue.code,
        message: `${issue.message} ${issue.remediation}`,
        field: issue.file,
      };
      if (issue.line !== undefined) entry.lineNumber = issue.line;
      if (issue.severity === "error") {
        errors.push(entry);
      } else {
        warnings.push(entry);
      }
    }
    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  // --------------------------------------------------------------------------
  // .kiro/hooks
  // --------------------------------------------------------------------------

  private async checkHooksDirectory(hooksDir: string, issues: ConfigIssue[]): Promise<void> {
    let names: string[];
    try {
      names = await readdir(hooksDir);
    } catch (error) {
      const code = errnoCode(error);
      if (code === "ENOENT") {
        issues.push({
          severity: "warning",
          code: ConfigIssueCode.HOOKS_DIR_MISSING,
          file: hooksDir,
          message: "The .kiro/hooks/ directory does not exist, so no hooks are configured.",
          remediation: "Create .kiro/hooks/ and add hook definition files (*.json) if you want hooks to run.",
        });
      } else if (code === "ENOTDIR") {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.HOOKS_DIR_NOT_DIRECTORY,
          file: hooksDir,
          message: ".kiro/hooks exists but is not a directory.",
          remediation: "Remove or rename the file and create a .kiro/hooks/ directory instead.",
        });
      } else {
        issues.push(this.ioIssue(hooksDir, error));
      }
      return;
    }

    names.sort();
    let hookFileCount = 0;
    for (const name of names) {
      if (IGNORED_ENTRIES.has(name)) continue;
      const path = join(hooksDir, name);
      let isDirectory: boolean;
      let isFile: boolean;
      try {
        const info = await stat(path);
        isDirectory = info.isDirectory();
        isFile = info.isFile();
      } catch (error) {
        issues.push(this.ioIssue(path, error));
        continue;
      }

      if (isDirectory) {
        issues.push({
          severity: "warning",
          code: ConfigIssueCode.HOOKS_UNEXPECTED_DIRECTORY,
          file: path,
          message: `Unexpected subdirectory "${name}" in .kiro/hooks/. Hooks are only read from files directly inside it.`,
          remediation: "Move any hook files up into .kiro/hooks/ or remove the subdirectory.",
        });
      } else if (!isFile || !name.toLowerCase().endsWith(".json")) {
        issues.push({
          severity: "warning",
          code: ConfigIssueCode.HOOKS_UNEXPECTED_FILE,
          file: path,
          message: `"${name}" is not a .json file. Only .json files are loaded as hooks from .kiro/hooks/.`,
          remediation: "Rename it to end in .json if it is a hook definition, otherwise move it out of .kiro/hooks/.",
        });
      } else {
        hookFileCount++;
        await this.checkHookFile(path, issues);
      }
    }

    if (hookFileCount === 0) {
      issues.push({
        severity: "info",
        code: ConfigIssueCode.HOOKS_DIR_EMPTY,
        file: hooksDir,
        message: ".kiro/hooks/ contains no hook files.",
        remediation: "Add a hook definition (*.json) here, or ignore this note if you do not use hooks.",
      });
    }
  }

  private async checkHookFile(file: string, issues: ConfigIssue[]): Promise<void> {
    const parsed = await this.readJson(file, issues);
    if (parsed === undefined) return;

    const result = validateHookDefinition(parsed.value);
    const report = (severity: "error" | "warning", list: typeof result.errors): void => {
      for (const hookIssue of list) {
        const segments = parseIssuePath(hookIssue.path);
        const line = parsed.locate(segments);
        const where = hookIssue.path === "(root)" ? "" : `${hookIssue.path}: `;

        if (
          hookIssue.code === HookIssueCode.INVALID_TRIGGER &&
          valueAt(parsed.value, segments) === "PostFileSave"
        ) {
          issues.push({
            severity,
            code: ConfigIssueCode.HOOK_POST_FILE_SAVE_TRIGGER,
            file,
            line,
            message: `${where}Trigger "PostFileSave" is not accepted by the hook schema. Some design examples use it, but the schema enum names this trigger "FileEdited".`,
            remediation: 'Change "trigger": "PostFileSave" to "trigger": "FileEdited".',
          });
          continue;
        }

        issues.push({
          severity,
          code: hookIssue.code,
          file,
          line,
          message: `${where}${hookIssue.message}`,
          remediation: remediationForHookIssue(hookIssue.code, hookIssue.path),
        });
      }
    };
    report("error", result.errors);
    report("warning", result.warnings);
  }

  // --------------------------------------------------------------------------
  // .kiro/settings/mcp.json
  // --------------------------------------------------------------------------

  private async checkMcpConfig(file: string, issues: ConfigIssue[]): Promise<void> {
    const parsed = await this.readJson(file, issues, { optional: true });
    if (parsed === undefined) return;

    const add = (
      code: string,
      path: readonly PathSegment[],
      message: string,
      remediation: string,
      severity: ConfigIssueSeverity = "error"
    ): void => {
      issues.push({ severity, code, file, line: parsed.locate(path), message, remediation });
    };

    const root = parsed.value;
    if (!isRecord(root)) {
      add(
        ConfigIssueCode.MCP_INVALID_TYPE,
        [],
        "mcp.json must contain a JSON object.",
        'Use the form { "mcpServers": { "name": { "command": "..." } } }.'
      );
      return;
    }
    const servers = root["mcpServers"];
    if (servers === undefined) {
      add(
        ConfigIssueCode.MCP_MISSING_SERVERS,
        [],
        'mcp.json is missing the required "mcpServers" field.',
        'Add "mcpServers": {} and list each server under its name.'
      );
      return;
    }
    if (!isRecord(servers)) {
      add(
        ConfigIssueCode.MCP_INVALID_TYPE,
        ["mcpServers"],
        '"mcpServers" must be an object that maps server names to server entries.',
        'Use "mcpServers": { "name": { "command": "..." } }.'
      );
      return;
    }

    for (const [name, entry] of Object.entries(servers)) {
      const base: PathSegment[] = ["mcpServers", name];
      const label = `mcpServers.${name}`;
      if (!isRecord(entry)) {
        add(
          ConfigIssueCode.MCP_INVALID_TYPE,
          base,
          `${label} must be an object.`,
          'Use { "command": "...", "args": [...] } for the server entry.'
        );
        continue;
      }

      const command = entry["command"];
      if (command === undefined) {
        if (typeof entry["url"] === "string") {
          add(
            ConfigIssueCode.MCP_URL_ONLY_SERVER,
            base,
            `${label} has a "url" and no "command". It looks like a remote server, which this check does not validate.`,
            'Ignore this warning for a remote server. For a local server, add a "command" string.',
            "warning"
          );
        } else {
          add(
            ConfigIssueCode.MCP_MISSING_COMMAND,
            base,
            `${label} is missing the required "command" string.`,
            'Add "command", for example "command": "npx".'
          );
        }
      } else if (typeof command !== "string" || command.trim() === "") {
        add(
          ConfigIssueCode.MCP_INVALID_TYPE,
          [...base, "command"],
          `${label}.command must be a non-empty string.`,
          'Set "command" to the executable that starts the server.'
        );
      }

      const args = entry["args"];
      if (args !== undefined) {
        if (!Array.isArray(args)) {
          add(
            ConfigIssueCode.MCP_INVALID_TYPE,
            [...base, "args"],
            `${label}.args must be an array of strings.`,
            'Use "args": ["first", "second"].'
          );
        } else {
          const bad = args.findIndex((arg: unknown) => typeof arg !== "string");
          if (bad !== -1) {
            add(
              ConfigIssueCode.MCP_INVALID_TYPE,
              [...base, "args", bad],
              `${label}.args[${bad}] must be a string.`,
              "Quote every argument as a string, including numbers."
            );
          }
        }
      }

      if (entry["env"] !== undefined && !isRecord(entry["env"])) {
        add(
          ConfigIssueCode.MCP_INVALID_TYPE,
          [...base, "env"],
          `${label}.env must be an object of environment variables.`,
          'Use "env": { "NAME": "value" }.'
        );
      }

      if (entry["disabled"] !== undefined && typeof entry["disabled"] !== "boolean") {
        add(
          ConfigIssueCode.MCP_INVALID_TYPE,
          [...base, "disabled"],
          `${label}.disabled must be true or false.`,
          'Use "disabled": true or "disabled": false, without quotes.'
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // Shared file reading
  // --------------------------------------------------------------------------

  /**
   * Read and parse a JSON file, recording any problem as an issue.
   *
   * @returns The located JSON, or undefined when the file is absent (optional
   *   files only) or could not be read or parsed.
   */
  private async readJson(
    file: string,
    issues: ConfigIssue[],
    options: { optional?: boolean } = {}
  ): Promise<LocatedJson | undefined> {
    let text: string;
    try {
      const info = await stat(file);
      if (info.isDirectory()) {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.IO_ERROR,
          file,
          message: "Expected a file but found a directory.",
          remediation: "Remove the directory and create the configuration file in its place.",
        });
        return undefined;
      }
      if (info.size > MAX_CONFIG_BYTES) {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.FILE_TOO_LARGE,
          file,
          message: `File is ${info.size} bytes, over the ${MAX_CONFIG_BYTES} byte limit for configuration files.`,
          remediation: "Check that this is the right file; configuration files are normally a few kilobytes.",
        });
        return undefined;
      }
      text = await readFile(file, "utf8");
    } catch (error) {
      if (options.optional === true && errnoCode(error) === "ENOENT") return undefined;
      issues.push(this.ioIssue(file, error));
      return undefined;
    }

    try {
      return parseJsonLocated(text);
    } catch (error) {
      if (error instanceof JsonSyntaxError) {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.JSON_SYNTAX,
          file,
          line: error.line,
          column: error.column,
          message: `Invalid JSON: ${error.message}`,
          remediation: text.startsWith("\uFEFF")
            ? "Remove the byte order mark at the start of the file and save it as UTF-8 without BOM."
            : "Fix the syntax at that position. Common causes are a trailing comma, a missing quote or comment text.",
        });
      } else {
        issues.push({
          severity: "error",
          code: ConfigIssueCode.JSON_SYNTAX,
          file,
          message: `Could not parse JSON: ${describeError(error)}`,
          remediation: "Check that the file is valid JSON.",
        });
      }
      return undefined;
    }
  }

  private ioIssue(file: string, error: unknown): ConfigIssue {
    const code = errnoCode(error);
    return {
      severity: "error",
      code: ConfigIssueCode.IO_ERROR,
      file,
      message: `Could not read ${file}: ${describeError(error)}`,
      remediation:
        code === "EACCES" || code === "EPERM"
          ? "Grant read permission on the file or directory."
          : "Check that the path exists and is readable, then run the check again.",
    };
  }
}
