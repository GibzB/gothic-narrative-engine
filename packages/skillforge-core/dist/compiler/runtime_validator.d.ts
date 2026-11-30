/**
 * Runtime validator for compiled artifacts.
 *
 * Checks that generated artifacts are well formed before they are written out:
 * - Python (`.py`): balanced brackets, terminated strings, consistent indentation,
 *   indented block bodies and a `def execute` entry point.
 * - TypeScript (`.ts`): balanced brackets, terminated strings, templates and
 *   comments, and an exported `execute` entry point.
 * - JSON outputs: intermediate representation, MCP tool definitions, hook
 *   definitions and JSON Schema files must parse and carry their required keys.
 * - Cross-runtime compilation: every configured runtime must have an artifact.
 *
 * The Python and TypeScript checks are text based. They do not need a Python
 * interpreter or the TypeScript compiler, so they are fast and deterministic. They
 * catch structural breakage, not every possible syntax error.
 *
 * @module compiler/runtime_validator
 * @see Requirements 5.4, 5.6
 */
import { Validator, type ValidationError, type ValidationResult, type ValidationWarning } from "../base/index.js";
/**
 * Kind of compiled artifact. Determines which checks run.
 */
export type RuntimeArtifactKind = "python" | "typescript" | "ir" | "mcp-tool" | "hook" | "json-schema" | "json";
/**
 * A compiled artifact to validate.
 *
 * `GeneratedArtifact` from the synthesis module is accepted as is: its
 * `runtime` field is used as a kind hint when `kind` is absent.
 */
export interface RuntimeArtifact {
    /** Output path of the artifact (used for kind detection and error reporting) */
    path: string;
    /** Full text of the artifact */
    content: string;
    /** Explicit kind. Overrides `runtime` and path based detection. */
    kind?: RuntimeArtifactKind | undefined;
    /** Runtime hint (`python`, `typescript` or `ir`). Overrides path based detection. */
    runtime?: string | undefined;
    /**
     * Whether this is an entry point that must define `execute`. Defaults to true,
     * except for helper modules such as `*_types.py`, `types.ts`, `__init__.py` and
     * `*.d.ts`.
     */
    entryPoint?: boolean | undefined;
}
/**
 * Options for the source checks.
 */
export interface SourceCheckOptions {
    /** Require an `execute` entry point (default true) */
    requireExecute?: boolean | undefined;
}
/**
 * Cross-runtime compilation settings. Both the core (`targets`) and the
 * synthesis (`runtimes`) spellings are accepted.
 */
export interface RuntimeCrossConfig {
    /** Whether cross-runtime compilation is enabled */
    enabled: boolean;
    /** Runtimes that must have an artifact (core spelling) */
    targets?: readonly string[] | undefined;
    /** Runtimes that must have an artifact (synthesis spelling) */
    runtimes?: readonly string[] | undefined;
}
/**
 * Input of the runtime validator.
 */
export interface RuntimeValidatorInput {
    /** Artifacts to validate */
    artifacts: readonly RuntimeArtifact[];
    /** Cross-runtime settings. When enabled, each listed runtime needs an artifact. */
    crossRuntime?: RuntimeCrossConfig | undefined;
}
/**
 * Error and warning codes reported by the runtime validator.
 */
export declare enum RuntimeValidationCode {
    INVALID_INPUT = "RUNTIME_INVALID_INPUT",
    EMPTY_ARTIFACT = "RUNTIME_EMPTY_ARTIFACT",
    UNSUPPORTED_ARTIFACT = "RUNTIME_UNSUPPORTED_ARTIFACT",
    MERGE_CONFLICT_MARKER = "RUNTIME_MERGE_CONFLICT_MARKER",
    UNTERMINATED_STRING = "RUNTIME_UNTERMINATED_STRING",
    UNTERMINATED_TEMPLATE = "RUNTIME_UNTERMINATED_TEMPLATE",
    UNTERMINATED_COMMENT = "RUNTIME_UNTERMINATED_COMMENT",
    UNBALANCED_BRACKET = "RUNTIME_UNBALANCED_BRACKET",
    MIXED_INDENTATION = "RUNTIME_MIXED_INDENTATION",
    INCONSISTENT_INDENTATION = "RUNTIME_INCONSISTENT_INDENTATION",
    MISSING_INDENTED_BLOCK = "RUNTIME_MISSING_INDENTED_BLOCK",
    MISSING_EXECUTE = "RUNTIME_MISSING_EXECUTE",
    EXECUTE_NOT_EXPORTED = "RUNTIME_EXECUTE_NOT_EXPORTED",
    UNRESOLVED_PLACEHOLDER = "RUNTIME_UNRESOLVED_PLACEHOLDER",
    INVALID_JSON = "RUNTIME_INVALID_JSON",
    MISSING_REQUIRED_KEY = "RUNTIME_MISSING_REQUIRED_KEY",
    INVALID_KEY_TYPE = "RUNTIME_INVALID_KEY_TYPE",
    INVALID_KEY_VALUE = "RUNTIME_INVALID_KEY_VALUE",
    MISSING_DESCRIPTION = "RUNTIME_MISSING_DESCRIPTION",
    UNKNOWN_SCHEMA_SHAPE = "RUNTIME_UNKNOWN_SCHEMA_SHAPE",
    MISSING_RUNTIME_ARTIFACT = "RUNTIME_MISSING_RUNTIME_ARTIFACT",
    UNKNOWN_RUNTIME = "RUNTIME_UNKNOWN_RUNTIME",
    NO_RUNTIME_TARGETS = "RUNTIME_NO_RUNTIME_TARGETS"
}
/**
 * A problem found in a single artifact, before it is turned into a
 * `ValidationError` or `ValidationWarning`.
 */
export interface SourceProblem {
    /** Problem code */
    code: RuntimeValidationCode;
    /** Human-readable message */
    message: string;
    /** 1-indexed line of the problem, when known */
    lineNumber?: number | undefined;
    /** JSON key path of the problem for JSON artifacts, e.g. `hooks[0].trigger` */
    keyPath?: string | undefined;
}
/**
 * Result of checking one artifact's text.
 */
export interface SourceCheckResult {
    /** Problems that make the artifact invalid */
    errors: SourceProblem[];
    /** Problems worth reporting that do not make the artifact invalid */
    warnings: SourceProblem[];
}
/**
 * Validation outcome for a single artifact.
 */
export interface ArtifactValidationReport {
    /** Artifact path */
    path: string;
    /** Detected or declared kind. `undefined` when the kind is not supported. */
    kind?: RuntimeArtifactKind | undefined;
    /** Whether the artifact passed */
    valid: boolean;
    /** Errors found in the artifact */
    errors: ValidationError[];
    /** Warnings found in the artifact */
    warnings: ValidationWarning[];
}
/**
 * Full report of a runtime validation.
 */
export interface RuntimeValidationReport extends ValidationResult {
    /** Errors across all artifacts and the cross-runtime check */
    errors: ValidationError[];
    /** Warnings across all artifacts and the cross-runtime check */
    warnings: ValidationWarning[];
    /** Per-artifact results, in input order */
    artifacts: ArtifactValidationReport[];
    /** Runtimes required by the cross-runtime config that have no artifact */
    missingRuntimes: string[];
}
/**
 * Detect the artifact kind from its path.
 *
 * @param path - Artifact path
 * @returns The kind, or `undefined` when the extension is not supported
 */
export declare function detectArtifactKind(path: string): RuntimeArtifactKind | undefined;
/**
 * Check Python source text.
 *
 * Errors: unterminated strings, unbalanced brackets, mixed or inconsistent
 * tab/space indentation, block headers without an indented body, merge conflict
 * markers and a missing `def execute`. Unrendered `{{ placeholder }}` text is a
 * warning.
 *
 * @param source - Python source
 * @param options - Check options
 * @returns Errors and warnings with 1-indexed line numbers
 */
export declare function checkPythonSource(source: string, options?: SourceCheckOptions): SourceCheckResult;
/**
 * Check TypeScript source text.
 *
 * Errors: unterminated strings, templates and block comments, unbalanced
 * brackets, merge conflict markers and a missing exported `execute`. Unrendered
 * `{{ placeholder }}` text is a warning.
 *
 * @param source - TypeScript source
 * @param options - Check options
 * @returns Errors and warnings with 1-indexed line numbers
 */
export declare function checkTypeScriptSource(source: string, options?: SourceCheckOptions): SourceCheckResult;
/**
 * Check a JSON artifact: it must parse and, depending on `kind`, carry the keys
 * its consumers need.
 *
 * - `ir`: `id`, `name`, `description`, `skillType`, `version`, `parameters`, or the
 *   pipeline shape `version`, `skill`, `createdAt`.
 * - `mcp-tool`: `name` and an object `inputSchema` per tool. A single tool, an
 *   array of tools and `{ "tools": [...] }` are accepted.
 * - `hook`: `version: "v1"` and `hooks[]` entries with `name`, a known `trigger`
 *   and an `action` whose `type` is `command` or `agent`.
 * - `json-schema`: well-formed JSON Schema keywords.
 * - `json`: parseable only.
 *
 * @param content - JSON text
 * @param kind - Artifact kind
 * @returns Errors and warnings with 1-indexed line numbers
 */
export declare function checkJsonArtifact(content: string, kind: "ir" | "mcp-tool" | "hook" | "json-schema" | "json"): SourceCheckResult;
/**
 * Validates compiled artifacts per runtime (Requirement 5.4) and, when
 * cross-runtime compilation is enabled, that every listed runtime has an
 * artifact (Requirement 5.6).
 *
 * `validate()` returns the base `ValidationResult`. Use `validateReport()` for
 * per-artifact results and the list of missing runtimes.
 */
export declare class RuntimeValidator extends Validator<RuntimeValidatorInput> {
    protected readonly validatorId = "runtime-validator";
    protected readonly validatorName = "RuntimeValidator";
    protected runValidation(input: RuntimeValidatorInput): Promise<ValidationResult>;
    /**
     * Validate artifacts and return the detailed report.
     *
     * @param input - Artifacts and optional cross-runtime settings
     */
    validateReport(input: RuntimeValidatorInput): RuntimeValidationReport;
    private validateArtifact;
    private checkCrossRuntime;
}
/**
 * Create a runtime validator.
 */
export declare function createRuntimeValidator(): RuntimeValidator;
/**
 * Validate compiled artifacts and return the detailed report.
 *
 * @param input - Artifacts and optional cross-runtime settings
 */
export declare function validateRuntimeArtifacts(input: RuntimeValidatorInput): RuntimeValidationReport;
//# sourceMappingURL=runtime_validator.d.ts.map