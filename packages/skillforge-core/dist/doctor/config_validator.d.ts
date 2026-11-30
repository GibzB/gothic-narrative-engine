import { Validator } from "../base/index.js";
import type { ValidationResult } from "../base/index.js";
/** How serious a configuration finding is. Only `error` makes the workspace invalid. */
export type ConfigIssueSeverity = "error" | "warning" | "info";
/** Codes for findings that originate in this module. Hook schema findings keep their `HOOK_*` codes. */
export declare const ConfigIssueCode: {
    readonly INVALID_ROOT: "CONFIG_INVALID_ROOT";
    readonly IO_ERROR: "CONFIG_IO_ERROR";
    readonly FILE_TOO_LARGE: "CONFIG_FILE_TOO_LARGE";
    readonly JSON_SYNTAX: "CONFIG_JSON_SYNTAX";
    readonly HOOKS_DIR_MISSING: "CONFIG_HOOKS_DIR_MISSING";
    readonly HOOKS_DIR_NOT_DIRECTORY: "CONFIG_HOOKS_DIR_NOT_DIRECTORY";
    readonly HOOKS_DIR_EMPTY: "CONFIG_HOOKS_DIR_EMPTY";
    readonly HOOKS_UNEXPECTED_FILE: "CONFIG_HOOKS_UNEXPECTED_FILE";
    readonly HOOKS_UNEXPECTED_DIRECTORY: "CONFIG_HOOKS_UNEXPECTED_DIRECTORY";
    readonly HOOK_POST_FILE_SAVE_TRIGGER: "CONFIG_HOOK_POST_FILE_SAVE_TRIGGER";
    readonly MCP_INVALID_TYPE: "CONFIG_MCP_INVALID_TYPE";
    readonly MCP_MISSING_SERVERS: "CONFIG_MCP_MISSING_SERVERS";
    readonly MCP_MISSING_COMMAND: "CONFIG_MCP_MISSING_COMMAND";
    readonly MCP_URL_ONLY_SERVER: "CONFIG_MCP_URL_ONLY_SERVER";
};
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
/**
 * Validates the Kiro configuration files in a workspace.
 *
 * Extends the base `Validator` with the workspace root directory as input, so
 * `validate(rootDir)` returns the generic `ValidationResult`. Use
 * {@link ConfigValidator.validateWorkspace} for the full report, which carries
 * severities, columns and remediation text.
 */
export declare class ConfigValidator extends Validator<string> {
    protected readonly validatorId = "config-validator";
    protected readonly validatorName = "ConfigValidator";
    /**
     * Check `<rootDir>/.kiro/hooks/*.json` and `<rootDir>/.kiro/settings/mcp.json`.
     *
     * @param rootDir - Workspace root (the directory that contains `.kiro/`)
     * @returns Every finding. Never throws.
     */
    validateWorkspace(rootDir: string): Promise<ConfigValidationReport>;
    /** Base-class hook: maps the workspace report onto the generic validation result. */
    protected runValidation(rootDir: string): Promise<ValidationResult>;
    private checkHooksDirectory;
    private checkHookFile;
    private checkMcpConfig;
    /**
     * Read and parse a JSON file, recording any problem as an issue.
     *
     * @returns The located JSON, or undefined when the file is absent (optional
     *   files only) or could not be read or parsed.
     */
    private readJson;
    private ioIssue;
}
//# sourceMappingURL=config_validator.d.ts.map