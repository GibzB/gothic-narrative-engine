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
import { Validator, } from "../base/index.js";
import { JsonSyntaxError, parseJsonLocated } from "./json_locator.js";
/**
 * Error and warning codes reported by the runtime validator.
 */
export var RuntimeValidationCode;
(function (RuntimeValidationCode) {
    RuntimeValidationCode["INVALID_INPUT"] = "RUNTIME_INVALID_INPUT";
    RuntimeValidationCode["EMPTY_ARTIFACT"] = "RUNTIME_EMPTY_ARTIFACT";
    RuntimeValidationCode["UNSUPPORTED_ARTIFACT"] = "RUNTIME_UNSUPPORTED_ARTIFACT";
    RuntimeValidationCode["MERGE_CONFLICT_MARKER"] = "RUNTIME_MERGE_CONFLICT_MARKER";
    RuntimeValidationCode["UNTERMINATED_STRING"] = "RUNTIME_UNTERMINATED_STRING";
    RuntimeValidationCode["UNTERMINATED_TEMPLATE"] = "RUNTIME_UNTERMINATED_TEMPLATE";
    RuntimeValidationCode["UNTERMINATED_COMMENT"] = "RUNTIME_UNTERMINATED_COMMENT";
    RuntimeValidationCode["UNBALANCED_BRACKET"] = "RUNTIME_UNBALANCED_BRACKET";
    RuntimeValidationCode["MIXED_INDENTATION"] = "RUNTIME_MIXED_INDENTATION";
    RuntimeValidationCode["INCONSISTENT_INDENTATION"] = "RUNTIME_INCONSISTENT_INDENTATION";
    RuntimeValidationCode["MISSING_INDENTED_BLOCK"] = "RUNTIME_MISSING_INDENTED_BLOCK";
    RuntimeValidationCode["MISSING_EXECUTE"] = "RUNTIME_MISSING_EXECUTE";
    RuntimeValidationCode["EXECUTE_NOT_EXPORTED"] = "RUNTIME_EXECUTE_NOT_EXPORTED";
    RuntimeValidationCode["UNRESOLVED_PLACEHOLDER"] = "RUNTIME_UNRESOLVED_PLACEHOLDER";
    RuntimeValidationCode["INVALID_JSON"] = "RUNTIME_INVALID_JSON";
    RuntimeValidationCode["MISSING_REQUIRED_KEY"] = "RUNTIME_MISSING_REQUIRED_KEY";
    RuntimeValidationCode["INVALID_KEY_TYPE"] = "RUNTIME_INVALID_KEY_TYPE";
    RuntimeValidationCode["INVALID_KEY_VALUE"] = "RUNTIME_INVALID_KEY_VALUE";
    RuntimeValidationCode["MISSING_DESCRIPTION"] = "RUNTIME_MISSING_DESCRIPTION";
    RuntimeValidationCode["UNKNOWN_SCHEMA_SHAPE"] = "RUNTIME_UNKNOWN_SCHEMA_SHAPE";
    RuntimeValidationCode["MISSING_RUNTIME_ARTIFACT"] = "RUNTIME_MISSING_RUNTIME_ARTIFACT";
    RuntimeValidationCode["UNKNOWN_RUNTIME"] = "RUNTIME_UNKNOWN_RUNTIME";
    RuntimeValidationCode["NO_RUNTIME_TARGETS"] = "RUNTIME_NO_RUNTIME_TARGETS";
})(RuntimeValidationCode || (RuntimeValidationCode = {}));
// ============================================================================
// Kind detection
// ============================================================================
/** Runtimes that have executable artifacts. */
const EXECUTABLE_RUNTIMES = ["python", "typescript"];
/**
 * Detect the artifact kind from its path.
 *
 * @param path - Artifact path
 * @returns The kind, or `undefined` when the extension is not supported
 */
export function detectArtifactKind(path) {
    const lower = path.toLowerCase().replace(/\\/g, "/");
    const base = lower.slice(lower.lastIndexOf("/") + 1);
    if (base.endsWith(".py")) {
        return "python";
    }
    if (base.endsWith(".ts") || base.endsWith(".mts") || base.endsWith(".cts")) {
        return "typescript";
    }
    if (!base.endsWith(".json")) {
        return undefined;
    }
    if (base.endsWith("schema.json")) {
        return "json-schema";
    }
    if (/(^|[._-])(ir|intermediate)([._-]|$)/.test(base)) {
        return "ir";
    }
    if (base.includes("hook") || lower.includes("/hooks/")) {
        return "hook";
    }
    if (base.includes("mcp") || base.includes("tool")) {
        return "mcp-tool";
    }
    return "json";
}
const HELPER_MODULE_PATTERN = /(?:(?:^|[._-])types?\.(?:py|[mc]?ts)|^__init__\.py|\.d\.[mc]?ts)$/;
/**
 * Whether the artifact is an entry point that must define `execute`.
 * Helper modules (type definitions, package markers) are not.
 */
function isEntryPoint(artifact) {
    if (artifact.entryPoint !== undefined) {
        return artifact.entryPoint;
    }
    const lower = artifact.path.toLowerCase().replace(/\\/g, "/");
    return !HELPER_MODULE_PATTERN.test(lower.slice(lower.lastIndexOf("/") + 1));
}
function resolveKind(artifact) {
    if (artifact.kind !== undefined) {
        return artifact.kind;
    }
    if (artifact.runtime === "python" || artifact.runtime === "typescript" || artifact.runtime === "ir") {
        return artifact.runtime;
    }
    return detectArtifactKind(artifact.path);
}
// ============================================================================
// Shared text checks
// ============================================================================
/** Bracket pairs shared by Python and TypeScript. */
const CLOSER_FOR = { "(": ")", "[": "]", "{": "}" };
const OPENERS = "([{";
const CLOSERS = ")]}";
function normalizeNewlines(text) {
    return text.replace(/\r\n?/g, "\n");
}
/**
 * Report leftover merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`).
 */
function findConflictMarkers(lines) {
    const problems = [];
    lines.forEach((line, index) => {
        if (/^(<{7}|>{7})(\s|$)/.test(line) || /^={7}\s*$/.test(line)) {
            problems.push({
                code: RuntimeValidationCode.MERGE_CONFLICT_MARKER,
                message: `Merge conflict marker "${line.slice(0, 7)}" found`,
                lineNumber: index + 1,
            });
        }
    });
    return problems;
}
/**
 * Report unrendered `{{ name }}` template placeholders in code outside strings.
 */
function findPlaceholders(sanitized) {
    const problems = [];
    sanitized.forEach((line, index) => {
        const match = /\{\{\s*[A-Za-z_][\w.]*\s*\}\}/.exec(line);
        if (match) {
            problems.push({
                code: RuntimeValidationCode.UNRESOLVED_PLACEHOLDER,
                message: `Unresolved template placeholder ${match[0]}`,
                lineNumber: index + 1,
            });
        }
    });
    return problems;
}
/**
 * Handle a closing bracket against the stack of open brackets.
 *
 * @returns The popped entry, if any
 */
function closeBracket(stack, ch, line, problems) {
    const top = stack.pop();
    if (top === undefined) {
        problems.push({
            code: RuntimeValidationCode.UNBALANCED_BRACKET,
            message: `Unexpected closing "${ch}" with no matching opening bracket`,
            lineNumber: line,
        });
        return undefined;
    }
    if (CLOSER_FOR[top.ch] !== ch) {
        problems.push({
            code: RuntimeValidationCode.UNBALANCED_BRACKET,
            message: `Mismatched "${ch}": expected "${CLOSER_FOR[top.ch] ?? "?"}" to close "${top.ch}" opened on line ${top.line}`,
            lineNumber: line,
        });
    }
    return top;
}
function reportUnclosed(stack, problems) {
    for (const open of stack) {
        problems.push({
            code: RuntimeValidationCode.UNBALANCED_BRACKET,
            message: `Unclosed "${open.ch}" (expected "${CLOSER_FOR[open.ch] ?? "?"}")`,
            lineNumber: open.line,
        });
    }
}
/**
 * Scan Python source: strip comments, blank string contents and track brackets.
 *
 * Limitation: string prefixes are ignored, and f-strings that reuse their own
 * quote character inside `{}` (allowed since Python 3.12) are not understood.
 */
function scanPython(text) {
    const sanitized = [];
    const infos = [];
    const problems = [];
    const stack = [];
    let line = 1;
    let current = "";
    let pendingContinuation = false;
    let quote = null;
    let triple = false;
    let quoteLine = 0;
    let info = { startsInString: false, startDepth: 0, continuation: false };
    const endLine = () => {
        sanitized.push(current);
        infos.push(info);
        current = "";
        line++;
        info = {
            startsInString: quote !== null,
            startDepth: stack.length,
            continuation: pendingContinuation,
        };
        pendingContinuation = false;
    };
    let i = 0;
    while (i < text.length) {
        const c = text.charAt(i);
        if (quote !== null) {
            if (c === "\\") {
                // The escaped character is skipped. An escaped newline still ends the line.
                if (text.charAt(i + 1) === "\n") {
                    current += " ";
                    i++;
                }
                else {
                    current += "  ";
                    i += 2;
                }
                continue;
            }
            if (c === "\n") {
                if (!triple) {
                    problems.push({
                        code: RuntimeValidationCode.UNTERMINATED_STRING,
                        message: "Unterminated string literal",
                        lineNumber: quoteLine,
                    });
                    quote = null;
                }
                endLine();
                i++;
                continue;
            }
            const closer = triple ? quote.repeat(3) : quote;
            if (text.startsWith(closer, i)) {
                current += closer;
                i += closer.length;
                quote = null;
                continue;
            }
            current += " ";
            i++;
            continue;
        }
        if (c === "\n") {
            endLine();
            i++;
        }
        else if (c === "#") {
            while (i < text.length && text.charAt(i) !== "\n") {
                i++;
            }
        }
        else if (c === '"' || c === "'") {
            triple = text.startsWith(c.repeat(3), i);
            quote = c;
            quoteLine = line;
            const opener = triple ? c.repeat(3) : c;
            current += opener;
            i += opener.length;
        }
        else if (c === "\\" && text.charAt(i + 1) === "\n") {
            pendingContinuation = true;
            current += " ";
            i++;
        }
        else if (OPENERS.includes(c)) {
            stack.push({ ch: c, line, template: false });
            current += c;
            i++;
        }
        else if (CLOSERS.includes(c)) {
            closeBracket(stack, c, line, problems);
            current += c;
            i++;
        }
        else {
            current += c;
            i++;
        }
    }
    if (quote !== null) {
        problems.push({
            code: RuntimeValidationCode.UNTERMINATED_STRING,
            message: triple ? "Unterminated triple-quoted string" : "Unterminated string literal",
            lineNumber: quoteLine,
        });
    }
    sanitized.push(current);
    infos.push(info);
    reportUnclosed(stack, problems);
    return { sanitized, infos, problems };
}
const PYTHON_BLOCK_HEADER = /^(?:async\s+)?(?:def|class|if|elif|else|for|while|try|except|finally|with|match|case)\b/;
function indentWidth(lead) {
    let width = 0;
    for (const ch of lead) {
        width += ch === "\t" ? 8 : 1;
    }
    return width;
}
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
export function checkPythonSource(source, options = {}) {
    const errors = [];
    const warnings = [];
    if (source.trim().length === 0) {
        errors.push({ code: RuntimeValidationCode.EMPTY_ARTIFACT, message: "Python artifact is empty" });
        return { errors, warnings };
    }
    const text = normalizeNewlines(source);
    const rawLines = text.split("\n");
    errors.push(...findConflictMarkers(rawLines));
    const scan = scanPython(text);
    errors.push(...scan.problems);
    // Lines that begin a logical statement: not inside a string, a bracket pair
    // or a backslash continuation, and not blank or comment-only.
    const statementLines = [];
    scan.sanitized.forEach((sanitizedLine, index) => {
        const info = scan.infos[index];
        if (info !== undefined &&
            !info.startsInString &&
            info.startDepth === 0 &&
            !info.continuation &&
            sanitizedLine.trim().length > 0) {
            statementLines.push(index);
        }
    });
    let firstStyle;
    let reportedInconsistent = false;
    for (const index of statementLines) {
        const lead = /^[ \t]*/.exec(rawLines[index] ?? "")?.[0] ?? "";
        if (lead.length === 0) {
            continue;
        }
        if (lead.includes("\t") && lead.includes(" ")) {
            errors.push({
                code: RuntimeValidationCode.MIXED_INDENTATION,
                message: "Indentation mixes tabs and spaces",
                lineNumber: index + 1,
            });
            continue;
        }
        const style = lead.startsWith("\t") ? "tab" : "space";
        if (firstStyle === undefined) {
            firstStyle = { style, line: index + 1 };
        }
        else if (firstStyle.style !== style && !reportedInconsistent) {
            reportedInconsistent = true;
            errors.push({
                code: RuntimeValidationCode.INCONSISTENT_INDENTATION,
                message: `Indentation uses ${style}s here but ${firstStyle.style}s on line ${firstStyle.line}`,
                lineNumber: index + 1,
            });
        }
    }
    statementLines.forEach((index, position) => {
        const header = (scan.sanitized[index] ?? "").trim();
        if (!header.endsWith(":") || !PYTHON_BLOCK_HEADER.test(header)) {
            return;
        }
        const headerIndent = indentWidth(/^[ \t]*/.exec(rawLines[index] ?? "")?.[0] ?? "");
        const nextIndex = statementLines[position + 1];
        const nextIndent = nextIndex === undefined ? -1 : indentWidth(/^[ \t]*/.exec(rawLines[nextIndex] ?? "")?.[0] ?? "");
        if (nextIndent <= headerIndent) {
            errors.push({
                code: RuntimeValidationCode.MISSING_INDENTED_BLOCK,
                message: `Expected an indented block after "${header}"`,
                lineNumber: index + 1,
            });
        }
    });
    if (options.requireExecute !== false &&
        !/^[ \t]*(?:async[ \t]+)?def[ \t]+execute[ \t]*\(/m.test(scan.sanitized.join("\n"))) {
        errors.push({
            code: RuntimeValidationCode.MISSING_EXECUTE,
            message: "Python artifact does not define `def execute`",
        });
    }
    warnings.push(...findPlaceholders(scan.sanitized));
    return { errors, warnings };
}
/** Characters after which a `/` starts a regular expression instead of a division. */
const REGEX_PRECEDERS = "(,=:[!&|?{};+-*%<>~^";
const REGEX_KEYWORDS = new Set([
    "return",
    "typeof",
    "case",
    "in",
    "of",
    "delete",
    "void",
    "throw",
    "new",
    "else",
    "do",
    "yield",
    "await",
]);
function isWordChar(c) {
    return /[A-Za-z0-9_$]/.test(c);
}
/**
 * Scan TypeScript source: strip comments, blank string, template and regex
 * contents, and track brackets including `${ }` template expressions.
 *
 * Limitation: regex literal detection is heuristic. A `/` after `)` or `}` is
 * treated as division.
 */
function scanTypeScript(text) {
    const sanitized = [];
    const problems = [];
    const stack = [];
    let line = 1;
    let current = "";
    let mode = "code";
    let templateLine = 0;
    let quote = null;
    let quoteLine = 0;
    let lastSig = "";
    let word = "";
    let inWord = false;
    const endLine = () => {
        sanitized.push(current);
        current = "";
        line++;
    };
    let i = 0;
    while (i < text.length) {
        const c = text.charAt(i);
        if (quote !== null) {
            if (c === "\\") {
                if (text.charAt(i + 1) === "\n") {
                    current += " ";
                    i++;
                }
                else {
                    current += "  ";
                    i += 2;
                }
            }
            else if (c === "\n") {
                problems.push({
                    code: RuntimeValidationCode.UNTERMINATED_STRING,
                    message: "Unterminated string literal",
                    lineNumber: quoteLine,
                });
                quote = null;
                endLine();
                i++;
            }
            else if (c === quote) {
                current += c;
                quote = null;
                lastSig = c;
                i++;
            }
            else {
                current += " ";
                i++;
            }
            continue;
        }
        if (mode === "template") {
            if (c === "\\") {
                if (text.charAt(i + 1) === "\n") {
                    current += " ";
                    i++;
                }
                else {
                    current += "  ";
                    i += 2;
                }
            }
            else if (c === "`") {
                current += c;
                mode = "code";
                lastSig = c;
                i++;
            }
            else if (c === "$" && text.charAt(i + 1) === "{") {
                stack.push({ ch: "{", line, template: true });
                current += "${";
                mode = "code";
                lastSig = "{";
                i += 2;
            }
            else if (c === "\n") {
                endLine();
                i++;
            }
            else {
                current += " ";
                i++;
            }
            continue;
        }
        // Code mode
        if (c === "\n") {
            endLine();
            i++;
        }
        else if (c === " " || c === "\t") {
            current += c;
            i++;
        }
        else if (c === "/" && text.charAt(i + 1) === "/") {
            while (i < text.length && text.charAt(i) !== "\n") {
                i++;
            }
        }
        else if (c === "/" && text.charAt(i + 1) === "*") {
            const startLine = line;
            const end = text.indexOf("*/", i + 2);
            const stop = end === -1 ? text.length : end + 2;
            if (end === -1) {
                problems.push({
                    code: RuntimeValidationCode.UNTERMINATED_COMMENT,
                    message: "Unterminated block comment",
                    lineNumber: startLine,
                });
            }
            for (; i < stop; i++) {
                if (text.charAt(i) === "\n") {
                    endLine();
                }
            }
        }
        else if (c === "/" &&
            (lastSig === "" ||
                REGEX_PRECEDERS.includes(lastSig) ||
                (isWordChar(lastSig) && REGEX_KEYWORDS.has(word)))) {
            // Regular expression literal. A newline before the closing slash means the
            // slash was a division after all, so the scan stops quietly.
            let j = i + 1;
            let inClass = false;
            while (j < text.length && text.charAt(j) !== "\n") {
                const r = text.charAt(j);
                if (r === "\\") {
                    j++;
                }
                else if (r === "[") {
                    inClass = true;
                }
                else if (r === "]") {
                    inClass = false;
                }
                else if (r === "/" && !inClass) {
                    break;
                }
                j++;
            }
            current += "/ /";
            i = text.charAt(j) === "/" ? j + 1 : j;
            lastSig = "/";
            inWord = false;
            word = "";
        }
        else if (c === '"' || c === "'") {
            quote = c;
            quoteLine = line;
            current += c;
            i++;
        }
        else if (c === "`") {
            mode = "template";
            templateLine = line;
            current += c;
            i++;
        }
        else if (OPENERS.includes(c)) {
            stack.push({ ch: c, line, template: false });
            current += c;
            lastSig = c;
            inWord = false;
            word = "";
            i++;
        }
        else if (CLOSERS.includes(c)) {
            const popped = closeBracket(stack, c, line, problems);
            current += c;
            lastSig = c;
            inWord = false;
            word = "";
            i++;
            if (popped?.template === true && c === "}") {
                mode = "template";
            }
        }
        else if (isWordChar(c)) {
            word = inWord ? word + c : c;
            inWord = true;
            lastSig = c;
            current += c;
            i++;
        }
        else {
            inWord = false;
            word = "";
            lastSig = c;
            current += c;
            i++;
        }
    }
    if (quote !== null) {
        problems.push({
            code: RuntimeValidationCode.UNTERMINATED_STRING,
            message: "Unterminated string literal",
            lineNumber: quoteLine,
        });
    }
    if (mode === "template") {
        problems.push({
            code: RuntimeValidationCode.UNTERMINATED_TEMPLATE,
            message: "Unterminated template literal",
            lineNumber: templateLine,
        });
    }
    sanitized.push(current);
    reportUnclosed(stack, problems);
    return { sanitized, problems };
}
/**
 * Whether sanitized TypeScript exports a binding named `execute`.
 */
function exportsExecute(code) {
    if (/\bexport\s+(?:async\s+)?function\s*\*?\s*execute\b/.test(code) ||
        /\bexport\s+(?:const|let|var)\s+execute\b/.test(code)) {
        return true;
    }
    const lists = code.matchAll(/\bexport\s*(?:type\s+)?\{([^}]*)\}/g);
    for (const list of lists) {
        const names = (list[1] ?? "").split(",").map((part) => part.trim());
        if (names.some((name) => /^(?:[\w$]+\s+as\s+)?execute$/.test(name))) {
            return true;
        }
    }
    return false;
}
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
export function checkTypeScriptSource(source, options = {}) {
    const errors = [];
    const warnings = [];
    if (source.trim().length === 0) {
        errors.push({ code: RuntimeValidationCode.EMPTY_ARTIFACT, message: "TypeScript artifact is empty" });
        return { errors, warnings };
    }
    const text = normalizeNewlines(source);
    errors.push(...findConflictMarkers(text.split("\n")));
    const scan = scanTypeScript(text);
    errors.push(...scan.problems);
    const code = scan.sanitized.join("\n");
    if (options.requireExecute !== false && !exportsExecute(code)) {
        const declared = /\b(?:async\s+)?function\s*\*?\s*execute\b|\b(?:const|let|var)\s+execute\b/.exec(code);
        errors.push(declared
            ? {
                code: RuntimeValidationCode.EXECUTE_NOT_EXPORTED,
                message: "`execute` is declared but not exported",
                lineNumber: code.slice(0, declared.index).split("\n").length,
            }
            : {
                code: RuntimeValidationCode.MISSING_EXECUTE,
                message: "TypeScript artifact does not export `execute`",
            });
    }
    warnings.push(...findPlaceholders(scan.sanitized));
    return { errors, warnings };
}
// ============================================================================
// JSON
// ============================================================================
/**
 * Hook triggers accepted in hook definitions. `Record` makes the compiler fail
 * if `HookTrigger` gains a member that is missing here.
 */
const HOOK_TRIGGER_SET = {
    PreToolUse: true,
    PostToolUse: true,
    SessionStart: true,
    Stop: true,
    UserPromptSubmit: true,
    PreTaskExec: true,
    PostTaskExec: true,
    PreCompact: true,
    PostCompact: true,
    PostFileCreate: true,
    PostFileSave: true,
    FileEdited: true,
    AgentSpawn: true,
    PostFileDelete: true,
    PermissionRequest: true,
};
const HOOK_ACTION_TYPES = ["command", "agent"];
const JSON_SCHEMA_TYPES = [
    "string",
    "number",
    "integer",
    "boolean",
    "object",
    "array",
    "null",
];
const JSON_SCHEMA_KEYWORDS = [
    "type",
    "properties",
    "$ref",
    "anyOf",
    "oneOf",
    "allOf",
    "enum",
    "const",
    "items",
    "not",
    "if",
    "$defs",
    "definitions",
];
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function formatPath(path) {
    let out = "";
    for (const part of path) {
        out += typeof part === "number" ? `[${part}]` : out === "" ? part : `.${part}`;
    }
    return out === "" ? "(root)" : out;
}
/**
 * Collects problems for one JSON document and resolves their line numbers.
 */
class JsonProblems {
    located;
    errors = [];
    warnings = [];
    constructor(located) {
        this.located = located;
    }
    error(code, path, message) {
        this.errors.push(this.make(code, path, message));
    }
    warn(code, path, message) {
        this.warnings.push(this.make(code, path, message));
    }
    /**
     * Require `key` on `obj` with the given type.
     *
     * @returns The value when present and well typed, otherwise `undefined`
     */
    require(obj, parent, key, type) {
        const path = [...parent, key];
        if (!(key in obj)) {
            this.error(RuntimeValidationCode.MISSING_REQUIRED_KEY, parent, `Missing required key "${key}" at ${formatPath(parent)}`);
            return undefined;
        }
        const value = obj[key];
        const ok = type === "string"
            ? typeof value === "string" && value.trim().length > 0
            : type === "object"
                ? isRecord(value)
                : Array.isArray(value);
        if (!ok) {
            const expected = type === "string" ? "a non-empty string" : type === "object" ? "an object" : "an array";
            this.error(RuntimeValidationCode.INVALID_KEY_TYPE, path, `"${formatPath(path)}" must be ${expected}`);
            return undefined;
        }
        return value;
    }
    make(code, path, message) {
        return { code, message, lineNumber: this.located.locate(path), keyPath: formatPath(path) };
    }
}
function checkIr(value, p) {
    if (!isRecord(value)) {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [], "Intermediate representation must be a JSON object");
        return;
    }
    if ("skill" in value) {
        // Pipeline IR: { version, skill, createdAt }
        p.require(value, [], "version", "string");
        p.require(value, [], "createdAt", "string");
        const skill = p.require(value, [], "skill", "object");
        if (isRecord(skill)) {
            p.require(skill, ["skill"], "id", "string");
            p.require(skill, ["skill"], "name", "string");
        }
        return;
    }
    // Synthesis IR: flat skill description
    for (const key of ["id", "name", "description", "skillType", "version"]) {
        p.require(value, [], key, "string");
    }
    p.require(value, [], "parameters", "object");
}
function checkMcpTool(tool, path, p) {
    if (!isRecord(tool)) {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, path, `MCP tool at ${formatPath(path)} must be an object`);
        return;
    }
    const name = p.require(tool, path, "name", "string");
    if (typeof name === "string" && !/^[A-Za-z0-9_.-]{1,128}$/.test(name)) {
        p.warn(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "name"], `Tool name "${name}" should use only letters, digits, "_", "-" and "." (max 128 characters)`);
    }
    if (!("description" in tool)) {
        p.warn(RuntimeValidationCode.MISSING_DESCRIPTION, path, `Tool at ${formatPath(path)} has no description`);
    }
    else if (typeof tool["description"] !== "string") {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [...path, "description"], `"${formatPath([...path, "description"])}" must be a string`);
    }
    const schema = p.require(tool, path, "inputSchema", "object");
    if (!isRecord(schema)) {
        return;
    }
    const schemaPath = [...path, "inputSchema"];
    if (schema["type"] !== "object") {
        p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...schemaPath, "type"], `"${formatPath(schemaPath)}.type" must be "object"`);
    }
    checkSchemaNode(schema, schemaPath, p, 0);
}
function checkMcpTools(value, p) {
    if (Array.isArray(value)) {
        value.forEach((tool, index) => checkMcpTool(tool, [index], p));
        return;
    }
    if (isRecord(value) && Array.isArray(value["tools"])) {
        value["tools"].forEach((tool, index) => checkMcpTool(tool, ["tools", index], p));
        return;
    }
    checkMcpTool(value, [], p);
}
function checkHooks(value, p) {
    if (!isRecord(value)) {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [], "Hook definition must be a JSON object");
        return;
    }
    if (!("version" in value)) {
        p.error(RuntimeValidationCode.MISSING_REQUIRED_KEY, [], 'Missing required key "version" at (root)');
    }
    else if (value["version"] !== "v1") {
        p.error(RuntimeValidationCode.INVALID_KEY_VALUE, ["version"], 'Hook definition "version" must be "v1"');
    }
    const hooks = p.require(value, [], "hooks", "array");
    if (!Array.isArray(hooks)) {
        return;
    }
    if (hooks.length === 0) {
        p.warn(RuntimeValidationCode.INVALID_KEY_VALUE, ["hooks"], "Hook definition contains no hooks");
    }
    hooks.forEach((hook, index) => {
        const path = ["hooks", index];
        if (!isRecord(hook)) {
            p.error(RuntimeValidationCode.INVALID_KEY_TYPE, path, `Hook at ${formatPath(path)} must be an object`);
            return;
        }
        p.require(hook, path, "name", "string");
        const trigger = p.require(hook, path, "trigger", "string");
        if (typeof trigger === "string" && !Object.prototype.hasOwnProperty.call(HOOK_TRIGGER_SET, trigger)) {
            p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "trigger"], `Unknown hook trigger "${trigger}"`);
        }
        const action = p.require(hook, path, "action", "object");
        if (isRecord(action)) {
            const actionPath = [...path, "action"];
            const type = p.require(action, actionPath, "type", "string");
            if (typeof type === "string") {
                if (!HOOK_ACTION_TYPES.includes(type)) {
                    p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...actionPath, "type"], `Hook action type must be "command" or "agent", got "${type}"`);
                }
                else {
                    p.require(action, actionPath, type === "command" ? "command" : "prompt", "string");
                }
            }
        }
        if ("matcher" in hook) {
            const matcher = hook["matcher"];
            let valid = typeof matcher === "string";
            if (typeof matcher === "string") {
                try {
                    new RegExp(matcher);
                }
                catch {
                    valid = false;
                }
            }
            if (!valid) {
                p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "matcher"], "Hook matcher must be a string holding a valid regular expression");
            }
        }
        if ("timeout" in hook) {
            const timeout = hook["timeout"];
            if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0) {
                p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "timeout"], "Hook timeout must be a positive number of seconds");
            }
        }
    });
}
/** Maximum schema nesting that is inspected. */
const MAX_SCHEMA_DEPTH = 32;
function checkSchemaNode(node, path, p, depth) {
    if (typeof node === "boolean") {
        return;
    }
    if (!isRecord(node)) {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, path, `Schema at ${formatPath(path)} must be an object or a boolean`);
        return;
    }
    if (depth > MAX_SCHEMA_DEPTH) {
        return;
    }
    if ("$schema" in node && typeof node["$schema"] !== "string") {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [...path, "$schema"], '"$schema" must be a string');
    }
    if ("type" in node) {
        const type = node["type"];
        const types = Array.isArray(type) ? type : [type];
        if (types.length === 0 || !types.every((t) => typeof t === "string" && JSON_SCHEMA_TYPES.includes(t))) {
            p.error(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "type"], `"type" must be one of ${JSON_SCHEMA_TYPES.join(", ")} (or an array of them)`);
        }
    }
    if ("required" in node) {
        const required = node["required"];
        if (!Array.isArray(required) || !required.every((r) => typeof r === "string")) {
            p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [...path, "required"], '"required" must be an array of strings');
        }
        else if (isRecord(node["properties"])) {
            for (const name of required) {
                if (!(name in node["properties"])) {
                    p.warn(RuntimeValidationCode.INVALID_KEY_VALUE, [...path, "required"], `Required property "${String(name)}" is not declared in "properties"`);
                }
            }
        }
    }
    for (const mapKey of ["properties", "$defs", "definitions"]) {
        if (!(mapKey in node)) {
            continue;
        }
        const map = node[mapKey];
        if (!isRecord(map)) {
            p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [...path, mapKey], `"${mapKey}" must be an object`);
            continue;
        }
        for (const [name, child] of Object.entries(map)) {
            checkSchemaNode(child, [...path, mapKey, name], p, depth + 1);
        }
    }
    for (const listKey of ["anyOf", "oneOf", "allOf"]) {
        if (!(listKey in node)) {
            continue;
        }
        const list = node[listKey];
        if (!Array.isArray(list) || list.length === 0) {
            p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [...path, listKey], `"${listKey}" must be a non-empty array`);
            continue;
        }
        list.forEach((child, index) => checkSchemaNode(child, [...path, listKey, index], p, depth + 1));
    }
    for (const childKey of ["items", "additionalProperties", "not"]) {
        if (childKey in node) {
            const child = node[childKey];
            if (Array.isArray(child)) {
                child.forEach((entry, index) => checkSchemaNode(entry, [...path, childKey, index], p, depth + 1));
            }
            else {
                checkSchemaNode(child, [...path, childKey], p, depth + 1);
            }
        }
    }
}
function checkJsonSchemaFile(value, p) {
    if (!isRecord(value)) {
        p.error(RuntimeValidationCode.INVALID_KEY_TYPE, [], "JSON Schema file must contain a JSON object");
        return;
    }
    if (!JSON_SCHEMA_KEYWORDS.some((keyword) => keyword in value)) {
        p.warn(RuntimeValidationCode.UNKNOWN_SCHEMA_SHAPE, [], "Schema has none of the usual keywords (type, properties, $ref, anyOf, ...)");
    }
    checkSchemaNode(value, [], p, 0);
}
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
export function checkJsonArtifact(content, kind) {
    if (content.trim().length === 0) {
        return {
            errors: [{ code: RuntimeValidationCode.EMPTY_ARTIFACT, message: "JSON artifact is empty" }],
            warnings: [],
        };
    }
    let located;
    try {
        located = parseJsonLocated(content);
    }
    catch (error) {
        if (error instanceof JsonSyntaxError) {
            return {
                errors: [
                    { code: RuntimeValidationCode.INVALID_JSON, message: error.message, lineNumber: error.line },
                ],
                warnings: [],
            };
        }
        throw error;
    }
    const problems = new JsonProblems(located);
    switch (kind) {
        case "ir":
            checkIr(located.value, problems);
            break;
        case "mcp-tool":
            checkMcpTools(located.value, problems);
            break;
        case "hook":
            checkHooks(located.value, problems);
            break;
        case "json-schema":
            checkJsonSchemaFile(located.value, problems);
            break;
        case "json":
            break;
    }
    return { errors: problems.errors, warnings: problems.warnings };
}
// ============================================================================
// Validator
// ============================================================================
function toError(problem, path, kind) {
    const error = {
        code: problem.code,
        message: problem.message,
        field: path,
        details: { artifactPath: path, kind, keyPath: problem.keyPath },
    };
    if (problem.lineNumber !== undefined) {
        error.lineNumber = problem.lineNumber;
    }
    return error;
}
function toWarning(problem, path) {
    const warning = { code: problem.code, message: problem.message, field: path };
    if (problem.lineNumber !== undefined) {
        warning.lineNumber = problem.lineNumber;
    }
    return warning;
}
function checkArtifact(artifact, kind) {
    switch (kind) {
        case "python":
            return checkPythonSource(artifact.content, { requireExecute: isEntryPoint(artifact) });
        case "typescript":
            return checkTypeScriptSource(artifact.content, { requireExecute: isEntryPoint(artifact) });
        default:
            return checkJsonArtifact(artifact.content, kind);
    }
}
/**
 * Validates compiled artifacts per runtime (Requirement 5.4) and, when
 * cross-runtime compilation is enabled, that every listed runtime has an
 * artifact (Requirement 5.6).
 *
 * `validate()` returns the base `ValidationResult`. Use `validateReport()` for
 * per-artifact results and the list of missing runtimes.
 */
export class RuntimeValidator extends Validator {
    validatorId = "runtime-validator";
    validatorName = "RuntimeValidator";
    async runValidation(input) {
        return this.validateReport(input);
    }
    /**
     * Validate artifacts and return the detailed report.
     *
     * @param input - Artifacts and optional cross-runtime settings
     */
    validateReport(input) {
        const report = {
            valid: true,
            errors: [],
            warnings: [],
            artifacts: [],
            missingRuntimes: [],
        };
        if (!isRecord(input) || !Array.isArray(input.artifacts)) {
            report.errors.push({
                code: RuntimeValidationCode.INVALID_INPUT,
                message: "Runtime validator input must have an `artifacts` array",
            });
            report.valid = false;
            return report;
        }
        const present = new Set();
        for (const artifact of input.artifacts) {
            const result = this.validateArtifact(artifact);
            report.artifacts.push(result);
            report.errors.push(...result.errors);
            report.warnings.push(...result.warnings);
            if (result.kind !== undefined &&
                (result.kind === "python" || result.kind === "typescript") &&
                artifact.content.trim().length > 0 &&
                isEntryPoint(artifact)) {
                present.add(result.kind);
            }
        }
        this.checkCrossRuntime(input.crossRuntime, present, report);
        report.valid = report.errors.length === 0;
        return report;
    }
    validateArtifact(artifact) {
        if (!isRecord(artifact) || typeof artifact.path !== "string" || typeof artifact.content !== "string") {
            return {
                path: isRecord(artifact) && typeof artifact["path"] === "string" ? artifact["path"] : "(unknown)",
                valid: false,
                errors: [
                    {
                        code: RuntimeValidationCode.INVALID_INPUT,
                        message: "Artifact must have string `path` and `content`",
                    },
                ],
                warnings: [],
            };
        }
        const kind = resolveKind(artifact);
        if (kind === undefined) {
            return {
                path: artifact.path,
                valid: true,
                errors: [],
                warnings: [
                    {
                        code: RuntimeValidationCode.UNSUPPORTED_ARTIFACT,
                        message: `No runtime validation for "${artifact.path}" (unsupported file type)`,
                        field: artifact.path,
                    },
                ],
            };
        }
        const check = checkArtifact(artifact, kind);
        const errors = check.errors.map((problem) => toError(problem, artifact.path, kind));
        return {
            path: artifact.path,
            kind,
            valid: errors.length === 0,
            errors,
            warnings: check.warnings.map((problem) => toWarning(problem, artifact.path)),
        };
    }
    checkCrossRuntime(config, present, report) {
        if (config === undefined || !config.enabled) {
            return;
        }
        const requested = [...(config.targets ?? []), ...(config.runtimes ?? [])];
        const required = [...new Set(requested)];
        if (required.length === 0) {
            report.warnings.push({
                code: RuntimeValidationCode.NO_RUNTIME_TARGETS,
                message: "Cross-runtime compilation is enabled but no runtimes are listed",
            });
            return;
        }
        for (const runtime of required) {
            if (!EXECUTABLE_RUNTIMES.includes(runtime)) {
                report.errors.push({
                    code: RuntimeValidationCode.UNKNOWN_RUNTIME,
                    message: `Unknown runtime "${runtime}". Supported runtimes: ${EXECUTABLE_RUNTIMES.join(", ")}`,
                    field: runtime,
                });
            }
            else if (!present.has(runtime)) {
                report.missingRuntimes.push(runtime);
                report.errors.push({
                    code: RuntimeValidationCode.MISSING_RUNTIME_ARTIFACT,
                    message: `Cross-runtime compilation lists "${runtime}" but no ${runtime} artifact was produced`,
                    field: runtime,
                });
            }
        }
    }
}
/**
 * Create a runtime validator.
 */
export function createRuntimeValidator() {
    return new RuntimeValidator();
}
/**
 * Validate compiled artifacts and return the detailed report.
 *
 * @param input - Artifacts and optional cross-runtime settings
 */
export function validateRuntimeArtifacts(input) {
    return new RuntimeValidator().validateReport(input);
}
//# sourceMappingURL=runtime_validator.js.map