/**
 * Code Analyzer
 *
 * Rule-based static analysis of generated skill artifacts (Python and
 * TypeScript source text, as produced by `synthesis/artifact_generator.ts`).
 * Finds likely correctness problems, anti-patterns and security
 * vulnerabilities without an external parser.
 *
 * Rules are configurable (Requirement 4.6): each rule can be enabled or
 * disabled and given a severity override. Findings carry a rule id, severity,
 * line number and remediation text (Requirement 4.3).
 *
 * The checks are heuristic. They work on masked views of the source (see
 * `source_scanner.ts`), so matches inside comments and string literals are
 * ignored unless a rule is about string contents (secrets, SQL).
 *
 * @module skillforge-core/diagnostics/code_analyzer
 */
import {
  columnOf,
  escapeRegExp,
  findClosing,
  isDynamicArgument,
  lineOf,
  linesOf,
  referencesIdentifier,
  scanSource,
  splitTopLevel,
  type CodeLanguage,
  type ScannedSource,
} from "./source_scanner.js";

export type { CodeLanguage } from "./source_scanner.js";

// ============================================================================
// Public types
// ============================================================================

/** Severity of a finding. */
export type CodeFindingSeverity = "low" | "medium" | "high" | "critical";

/** Category of a rule. */
export type CodeRuleCategory = "correctness" | "anti-pattern" | "security";

/** Identifier of a built-in rule. */
export type CodeRuleId =
  | "empty-catch"
  | "unreachable-code"
  | "unused-parameter"
  | "missing-input-validation"
  | "bare-except"
  | "mutable-default-argument"
  | "explicit-any"
  | "var-declaration"
  | "wildcard-import"
  | "missing-request-timeout"
  | "dynamic-code-execution"
  | "shell-command-execution"
  | "hardcoded-aws-credentials"
  | "hardcoded-secret"
  | "sql-injection"
  | "path-traversal"
  | "tls-verification-disabled"
  | "unsafe-deserialization";

/** Static description of a rule. */
export interface CodeRuleInfo {
  id: CodeRuleId;
  category: CodeRuleCategory;
  title: string;
  description: string;
  defaultSeverity: CodeFindingSeverity;
  languages: readonly CodeLanguage[];
  remediation: string;
}

/** Per-rule configuration. */
export interface CodeRuleSetting {
  /** Set to false to disable the rule. Defaults to true. */
  enabled?: boolean | undefined;
  /** Replace the severity of every finding the rule produces. */
  severity?: CodeFindingSeverity | undefined;
}

/** Analyzer configuration. */
export interface CodeAnalyzerConfig {
  /** Per-rule settings keyed by rule id. */
  rules?: Partial<Record<CodeRuleId, CodeRuleSetting>> | undefined;
  /** Disable every rule of these categories (a rule setting with `enabled: true` re-enables it). */
  disabledCategories?: readonly CodeRuleCategory[] | undefined;
  /** Drop findings below this severity. */
  minSeverity?: CodeFindingSeverity | undefined;
}

/** One issue found in a source text. */
export interface CodeFinding {
  ruleId: CodeRuleId;
  category: CodeRuleCategory;
  severity: CodeFindingSeverity;
  /** What was found, specific to this occurrence. */
  message: string;
  /** How to fix it. */
  remediation: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column. */
  column: number;
  /** The offending source line, trimmed. Secrets are masked. */
  snippet: string;
  language: CodeLanguage;
  /** File name or path, when known. */
  file?: string | undefined;
}

/** Findings for a single source text. */
export interface CodeFileAnalysis {
  file?: string | undefined;
  language: CodeLanguage;
  lineCount: number;
  findings: CodeFinding[];
}

/** Aggregated counts. */
export interface CodeAnalysisSummary {
  total: number;
  bySeverity: Record<CodeFindingSeverity, number>;
  byCategory: Record<CodeRuleCategory, number>;
  byRule: Partial<Record<CodeRuleId, number>>;
}

/** Result of analyzing one or more artifacts. */
export interface CodeAnalysisResult {
  files: CodeFileAnalysis[];
  /** All findings, ordered by file, line and column. */
  findings: CodeFinding[];
  summary: CodeAnalysisSummary;
  /** True when any finding is `critical`. Callers use this to fail the pipeline (Requirement 4.5). */
  hasCritical: boolean;
  /** Paths of artifacts that were not analyzed (JSON/IR or unknown languages). */
  skipped: string[];
}

/** Structural subset of `GeneratedArtifact` that the analyzer needs. */
export interface AnalyzableArtifact {
  name: string;
  extension: string;
  content: string;
  runtime: string;
  path?: string | undefined;
}

// ============================================================================
// Constants
// ============================================================================

const SEVERITY_ORDER: Record<CodeFindingSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

const SEVERITIES = Object.keys(SEVERITY_ORDER) as CodeFindingSeverity[];
const CATEGORIES: readonly CodeRuleCategory[] = ["correctness", "anti-pattern", "security"];

const BOTH: readonly CodeLanguage[] = ["python", "typescript"];
const PY: readonly CodeLanguage[] = ["python"];
const TS: readonly CodeLanguage[] = ["typescript"];

/** Metadata for every built-in rule. */
export const CODE_ANALYSIS_RULES: readonly CodeRuleInfo[] = [
  {
    id: "empty-catch",
    category: "correctness",
    title: "Empty error handler",
    description: "An exception handler that does nothing hides failures.",
    defaultSeverity: "medium",
    languages: BOTH,
    remediation:
      "Handle the error, log it, or re-throw it. If ignoring it is intentional, add a comment that explains why.",
  },
  {
    id: "unreachable-code",
    category: "correctness",
    title: "Unreachable code",
    description: "Statements after return, throw, raise, break or continue never run.",
    defaultSeverity: "medium",
    languages: BOTH,
    remediation: "Remove the dead statements or move them before the terminating statement.",
  },
  {
    id: "unused-parameter",
    category: "correctness",
    title: "Unused parameter",
    description: "A function parameter is never referenced in the function body.",
    defaultSeverity: "low",
    languages: BOTH,
    remediation:
      "Use the parameter, remove it, or prefix its name with an underscore to mark it as intentionally unused.",
  },
  {
    id: "missing-input-validation",
    category: "correctness",
    title: "Missing input validation in execute()",
    description: "execute() reads its input but never checks that it is present or well formed.",
    defaultSeverity: "medium",
    languages: BOTH,
    remediation:
      "Validate required fields and types at the start of execute() and raise or throw a clear error for bad input.",
  },
  {
    id: "bare-except",
    category: "anti-pattern",
    title: "Bare except clause",
    description: "`except:` also catches KeyboardInterrupt and SystemExit.",
    defaultSeverity: "medium",
    languages: PY,
    remediation: "Catch a specific exception type, or `Exception` at the broadest.",
  },
  {
    id: "mutable-default-argument",
    category: "anti-pattern",
    title: "Mutable default argument",
    description: "A list, dict or set default is created once and shared between calls.",
    defaultSeverity: "medium",
    languages: PY,
    remediation: "Default to None and create the container inside the function.",
  },
  {
    id: "explicit-any",
    category: "anti-pattern",
    title: "Explicit any type",
    description: "`any` disables type checking for the value.",
    defaultSeverity: "low",
    languages: TS,
    remediation: "Use a specific type, `unknown` with a type guard, or a generic.",
  },
  {
    id: "var-declaration",
    category: "anti-pattern",
    title: "var declaration",
    description: "`var` is function scoped and hoisted, which causes subtle bugs.",
    defaultSeverity: "low",
    languages: TS,
    remediation: "Use `const`, or `let` when the variable is reassigned.",
  },
  {
    id: "wildcard-import",
    category: "anti-pattern",
    title: "Wildcard import",
    description: "`from x import *` pollutes the namespace and hides where names come from.",
    defaultSeverity: "low",
    languages: PY,
    remediation: "Import the names you need explicitly.",
  },
  {
    id: "missing-request-timeout",
    category: "anti-pattern",
    title: "HTTP request without timeout",
    description: "A request without a timeout can block forever.",
    defaultSeverity: "medium",
    languages: PY,
    remediation: "Pass an explicit `timeout=` argument.",
  },
  {
    id: "dynamic-code-execution",
    category: "security",
    title: "Dynamic code execution",
    description: "eval, exec, new Function and vm.run* execute text as code.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation:
      "Do not execute strings as code. Use a parser (for example json.loads, ast.literal_eval, JSON.parse) or a lookup table of allowed operations.",
  },
  {
    id: "shell-command-execution",
    category: "security",
    title: "Shell command execution",
    description:
      "os.system, subprocess with shell=True, and child_process exec or shell: true run input through a shell.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation:
      "Run the program directly with an argument list and no shell (subprocess.run([...]), execFile/spawn without shell), and validate arguments against an allow-list.",
  },
  {
    id: "hardcoded-aws-credentials",
    category: "security",
    title: "Hardcoded AWS credentials",
    description: "An AWS access key id or secret access key is embedded in the source.",
    defaultSeverity: "critical",
    languages: BOTH,
    remediation:
      "Revoke and rotate the key now. Use an IAM role or the default credential chain, and keep secrets in AWS Secrets Manager or environment variables.",
  },
  {
    id: "hardcoded-secret",
    category: "security",
    title: "Hardcoded secret",
    description: "A password, API key, token or private key is embedded in the source.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation:
      "Remove the value from the source and rotate it. Read it from an environment variable or a secrets manager at runtime.",
  },
  {
    id: "sql-injection",
    category: "security",
    title: "SQL built from strings",
    description: "A SQL statement is assembled with concatenation or string interpolation.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation:
      "Use parameterized queries (placeholders with bound values). Never interpolate input into SQL text.",
  },
  {
    id: "path-traversal",
    category: "security",
    title: "Path traversal",
    description: "A file path is built from caller input without normalisation or a base-directory check.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation:
      "Resolve the final path (os.path.realpath / path.resolve) and verify it stays inside an allowed base directory. Reject '..' segments and absolute paths from input, or use only the basename.",
  },
  {
    id: "tls-verification-disabled",
    category: "security",
    title: "TLS verification disabled",
    description: "Certificate verification is turned off, which allows man-in-the-middle attacks.",
    defaultSeverity: "high",
    languages: BOTH,
    remediation: "Leave certificate verification on. Add the private CA to the trust store if needed.",
  },
  {
    id: "unsafe-deserialization",
    category: "security",
    title: "Unsafe deserialization",
    description: "pickle, marshal and yaml.load can execute code while loading untrusted data.",
    defaultSeverity: "high",
    languages: PY,
    remediation: "Use json.loads or yaml.safe_load for untrusted data.",
  },
];

const RULE_INFO = new Map<CodeRuleId, CodeRuleInfo>(CODE_ANALYSIS_RULES.map((r) => [r.id, r]));

// ============================================================================
// Rule plumbing
// ============================================================================

interface RawFinding {
  offset: number;
  message: string;
  /** Severity chosen by the rule for this occurrence. A configured override wins. */
  severity?: CodeFindingSeverity;
  /** Replacement for the source line snippet (used to mask secrets). */
  snippet?: string;
}

interface ParamInfo {
  name: string;
  offset: number;
  defaultText: string | undefined;
}

interface FunctionInfo {
  name: string;
  nameOffset: number;
  params: ParamInfo[];
  /** Body in the `expr` view. */
  body: string;
  /** Body in the `code` view. */
  bodyCode: string;
}

interface RuleContext {
  scanned: ScannedSource;
  language: CodeLanguage;
  codeLines: string[];
  rawLines: string[];
  functions: FunctionInfo[];
  tainted: Set<string>;
}

type RuleCheck = (ctx: RuleContext) => RawFinding[];

const CHECKS: Record<CodeRuleId, RuleCheck> = {
  "empty-catch": checkEmptyCatch,
  "unreachable-code": checkUnreachableCode,
  "unused-parameter": checkUnusedParameter,
  "missing-input-validation": checkMissingInputValidation,
  "bare-except": checkBareExcept,
  "mutable-default-argument": checkMutableDefault,
  "explicit-any": checkExplicitAny,
  "var-declaration": checkVarDeclaration,
  "wildcard-import": checkWildcardImport,
  "missing-request-timeout": checkMissingTimeout,
  "dynamic-code-execution": checkDynamicExecution,
  "shell-command-execution": checkShellExecution,
  "hardcoded-aws-credentials": checkAwsCredentials,
  "hardcoded-secret": checkHardcodedSecret,
  "sql-injection": checkSqlInjection,
  "path-traversal": checkPathTraversal,
  "tls-verification-disabled": checkTlsVerification,
  "unsafe-deserialization": checkUnsafeDeserialization,
};

// ============================================================================
// Analyzer
// ============================================================================

/**
 * Static code analyzer for generated skill artifacts.
 *
 * @example
 * ```ts
 * const analyzer = new CodeAnalyzer({
 *   rules: { "unused-parameter": { enabled: false }, "explicit-any": { severity: "medium" } },
 * });
 * const result = analyzer.analyzeArtifacts(generation.artifacts);
 * if (result.hasCritical) throw new Error("critical code issues");
 * ```
 */
export class CodeAnalyzer {
  private readonly settings: Map<CodeRuleId, { enabled: boolean; severity: CodeFindingSeverity | undefined }>;
  private readonly minSeverity: CodeFindingSeverity | undefined;

  /**
   * @throws RangeError if the configuration names an unknown rule, severity or category.
   */
  constructor(config: CodeAnalyzerConfig = {}) {
    const disabled = new Set<CodeRuleCategory>();
    for (const cat of config.disabledCategories ?? []) {
      if (!CATEGORIES.includes(cat)) throw new RangeError(`Unknown rule category: ${String(cat)}`);
      disabled.add(cat);
    }
    if (config.minSeverity !== undefined && !SEVERITIES.includes(config.minSeverity)) {
      throw new RangeError(`Unknown severity: ${String(config.minSeverity)}`);
    }
    const rules = config.rules ?? {};
    for (const [id, setting] of Object.entries(rules)) {
      if (!RULE_INFO.has(id as CodeRuleId)) throw new RangeError(`Unknown rule id: ${id}`);
      const sev = (setting as CodeRuleSetting | undefined)?.severity;
      if (sev !== undefined && !SEVERITIES.includes(sev)) {
        throw new RangeError(`Unknown severity for rule ${id}: ${String(sev)}`);
      }
    }
    this.minSeverity = config.minSeverity;
    this.settings = new Map();
    for (const info of CODE_ANALYSIS_RULES) {
      const setting = rules[info.id];
      const enabled = setting?.enabled ?? !disabled.has(info.category);
      this.settings.set(info.id, { enabled, severity: setting?.severity });
    }
  }

  /** Rules that are currently enabled. */
  getEnabledRules(): CodeRuleInfo[] {
    return CODE_ANALYSIS_RULES.filter((r) => this.settings.get(r.id)?.enabled === true);
  }

  /** Severity a rule reports at, taking overrides into account. */
  getEffectiveSeverity(id: CodeRuleId): CodeFindingSeverity {
    const info = RULE_INFO.get(id);
    if (info === undefined) throw new RangeError(`Unknown rule id: ${id}`);
    return this.settings.get(id)?.severity ?? info.defaultSeverity;
  }

  /** Analyze a single source text. */
  analyzeSource(source: string, language: CodeLanguage, file?: string): CodeFileAnalysis {
    const scanned = scanSource(source, language);
    const ctx = buildContext(scanned);
    const findings: CodeFinding[] = [];
    const seen = new Set<string>();

    for (const info of CODE_ANALYSIS_RULES) {
      const setting = this.settings.get(info.id);
      if (setting === undefined || !setting.enabled) continue;
      if (!info.languages.includes(language)) continue;
      for (const raw of CHECKS[info.id](ctx)) {
        const severity = setting.severity ?? raw.severity ?? info.defaultSeverity;
        if (this.minSeverity !== undefined && SEVERITY_ORDER[severity] < SEVERITY_ORDER[this.minSeverity]) {
          continue;
        }
        const line = lineOf(scanned, raw.offset);
        const column = columnOf(scanned, raw.offset);
        const key = `${info.id}:${line}:${column}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push({
          ruleId: info.id,
          category: info.category,
          severity,
          message: raw.message,
          remediation: info.remediation,
          line,
          column,
          snippet: raw.snippet ?? snippetAt(ctx, line),
          language,
          ...(file !== undefined ? { file } : {}),
        });
      }
    }
    findings.sort((a, b) => a.line - b.line || a.column - b.column || a.ruleId.localeCompare(b.ruleId));
    return {
      ...(file !== undefined ? { file } : {}),
      language,
      lineCount: ctx.rawLines.length,
      findings,
    };
  }

  /**
   * Analyze one generated artifact. Returns null for artifacts that are not
   * Python or TypeScript source (for example the JSON intermediate representation).
   */
  analyzeArtifact(artifact: AnalyzableArtifact): CodeFileAnalysis | null {
    const language = detectLanguage(artifact);
    if (language === null) return null;
    return this.analyzeSource(artifact.content, language, artifact.path ?? `${artifact.name}${artifact.extension}`);
  }

  /** Analyze several generated artifacts and aggregate the results. */
  analyzeArtifacts(artifacts: readonly AnalyzableArtifact[]): CodeAnalysisResult {
    const files: CodeFileAnalysis[] = [];
    const skipped: string[] = [];
    for (const artifact of artifacts) {
      const analysis = this.analyzeArtifact(artifact);
      if (analysis === null) skipped.push(artifact.path ?? `${artifact.name}${artifact.extension}`);
      else files.push(analysis);
    }
    const findings = files.flatMap((f) => f.findings);
    return {
      files,
      findings,
      summary: summarize(findings),
      hasCritical: findings.some((f) => f.severity === "critical"),
      skipped,
    };
  }
}

/** Create an analyzer. */
export function createCodeAnalyzer(config?: CodeAnalyzerConfig): CodeAnalyzer {
  return new CodeAnalyzer(config);
}

/** Analyze one source text with a one-off analyzer. */
export function analyzeCode(
  source: string,
  language: CodeLanguage,
  config?: CodeAnalyzerConfig
): CodeFileAnalysis {
  return new CodeAnalyzer(config).analyzeSource(source, language);
}

function detectLanguage(artifact: AnalyzableArtifact): CodeLanguage | null {
  if (artifact.runtime === "python" || artifact.extension === ".py") return "python";
  if (artifact.runtime === "typescript" || artifact.extension === ".ts") return "typescript";
  return null;
}

function summarize(findings: readonly CodeFinding[]): CodeAnalysisSummary {
  const summary: CodeAnalysisSummary = {
    total: findings.length,
    bySeverity: { low: 0, medium: 0, high: 0, critical: 0 },
    byCategory: { correctness: 0, "anti-pattern": 0, security: 0 },
    byRule: {},
  };
  for (const f of findings) {
    summary.bySeverity[f.severity]++;
    summary.byCategory[f.category]++;
    summary.byRule[f.ruleId] = (summary.byRule[f.ruleId] ?? 0) + 1;
  }
  return summary;
}

function snippetAt(ctx: RuleContext, line: number): string {
  const text = (ctx.rawLines[line - 1] ?? "").trim();
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

// ============================================================================
// Context construction
// ============================================================================

function buildContext(scanned: ScannedSource): RuleContext {
  const functions =
    scanned.language === "python" ? extractPythonFunctions(scanned) : extractTypeScriptFunctions(scanned);
  const codeLines = linesOf(scanned.code);
  return {
    scanned,
    language: scanned.language,
    codeLines,
    rawLines: linesOf(scanned.source).map((l) => l.replace(/\r$/, "")),
    functions,
    tainted: collectTaintedNames(codeLines, scanned.language, functions),
  };
}

function leadingWhitespace(line: string): string {
  return /^[ \t]*/.exec(line)?.[0] ?? "";
}

function isBlank(line: string): boolean {
  return line.trim() === "";
}

function lineText(scanned: ScannedSource, view: string, line: number): string {
  const start = scanned.lineStarts[line - 1] ?? 0;
  const next = scanned.lineStarts[line];
  return view.slice(start, next === undefined ? view.length : next - 1);
}

function parseParams(
  pieces: ReturnType<typeof splitTopLevel>,
  baseOffset: number,
  language: CodeLanguage
): ParamInfo[] {
  const params: ParamInfo[] = [];
  for (const piece of pieces) {
    const lead = piece.text.length - piece.text.trimStart().length;
    let text = piece.text.trim();
    let offset = baseOffset + piece.start + lead;
    if (text === "" || text === "/" || text === "*") continue;
    const stars = /^(\*{1,2}|\.\.\.)/.exec(text)?.[0] ?? "";
    text = text.slice(stars.length);
    offset += stars.length;
    if (language === "typescript") {
      const modifier = /^(?:public|private|protected|readonly)\s+/.exec(text)?.[0] ?? "";
      text = text.slice(modifier.length);
      offset += modifier.length;
    }
    const name = /^[A-Za-z_$][\w$]*/.exec(text)?.[0];
    if (name === undefined) continue; // destructuring pattern
    params.push({ name, offset, defaultText: defaultOf(text) });
  }
  return params;
}

/** Text after the first top-level `=` of a parameter, if any. */
function defaultOf(text: string): string | undefined {
  let depth = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text.charAt(k);
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "=" && depth === 0 && text.charAt(k + 1) !== "=" && text.charAt(k + 1) !== ">") {
      return text.slice(k + 1).trim();
    }
  }
  return undefined;
}

function extractPythonFunctions(scanned: ScannedSource): FunctionInfo[] {
  const { code, expr } = scanned;
  const functions: FunctionInfo[] = [];
  const re = /^([ \t]*)(?:async[ \t]+)?def[ \t]+(\w+)[ \t]*\(/gm;
  for (const m of code.matchAll(re)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const close = findClosing(code, open);
    if (close === -1) continue;
    const colon = findSignatureColon(code, close + 1);
    if (colon === -1) continue;
    const indent = (m[1] ?? "").length;
    const colonLine = lineOf(scanned, colon);
    let lastLine = colonLine;
    for (let l = colonLine + 1; l <= scanned.lineStarts.length; l++) {
      const text = lineText(scanned, code, l);
      if (isBlank(text)) continue;
      if (leadingWhitespace(text).length <= indent) break;
      lastLine = l;
    }
    const lastStart = scanned.lineStarts[lastLine - 1] ?? 0;
    const bodyEnd = lastStart + lineText(scanned, code, lastLine).length;
    const pieces = splitTopLevel(code.slice(open + 1, close), false);
    functions.push({
      name: m[2] ?? "",
      nameOffset: (m.index ?? 0) + m[0].lastIndexOf(m[2] ?? ""),
      params: parseParams(pieces, open + 1, "python"),
      body: expr.slice(colon + 1, bodyEnd),
      bodyCode: code.slice(colon + 1, bodyEnd),
    });
  }
  return functions;
}

function findSignatureColon(code: string, from: number): number {
  let depth = 0;
  for (let k = from; k < code.length; k++) {
    const c = code.charAt(k);
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === ":" && depth === 0) return k;
    else if (c === "\n" && depth <= 0 && code.charAt(k - 1) !== "\\") return -1;
  }
  return -1;
}

function extractTypeScriptFunctions(scanned: ScannedSource): FunctionInfo[] {
  const { code, expr } = scanned;
  const functions: FunctionInfo[] = [];
  const decl = /(?<![\w$.])function\s*\*?\s*([A-Za-z_$][\w$]*)\s*(?:<[^(]*>)?\s*\(/g;
  const arrow =
    /(?<![\w$.])(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:<[^(]*>\s*)?\(/g;
  for (const [re, isArrow] of [
    [decl, false],
    [arrow, true],
  ] as const) {
    for (const m of code.matchAll(re)) {
      const start = m.index ?? 0;
      const open = start + m[0].length - 1;
      const close = findClosing(code, open);
      if (close === -1) continue;
      const bodyOpen = findBodyOpen(code, close + 1, isArrow);
      if (bodyOpen === -1) continue;
      const bodyClose = findClosing(code, bodyOpen);
      const end = bodyClose === -1 ? code.length : bodyClose;
      const name = m[1] ?? "";
      functions.push({
        name,
        nameOffset: start + m[0].indexOf(name),
        params: parseParams(splitTopLevel(code.slice(open + 1, close), true), open + 1, "typescript"),
        body: expr.slice(bodyOpen + 1, end),
        bodyCode: code.slice(bodyOpen + 1, end),
      });
    }
  }
  return functions;
}

/** Find the `{` that opens a function body, skipping object types in the signature. */
function findBodyOpen(code: string, from: number, arrow: boolean): number {
  let depth = 0;
  let sawArrow = false;
  let awaitingBody = false;
  let prev = ")";
  for (let k = from; k < code.length; k++) {
    const c = code.charAt(k);
    if (c === "(" || c === "[") {
      depth++;
      prev = c;
      continue;
    }
    if (c === ")" || c === "]") {
      depth--;
      if (depth < 0) return -1;
      prev = c;
      continue;
    }
    if (depth > 0 || /\s/.test(c)) continue;
    if (awaitingBody && c !== "{") return -1;
    if (c === ";" || c === "}") return -1;
    if (c === "=" && code.charAt(k + 1) === ">") {
      sawArrow = true;
      awaitingBody = arrow;
      prev = ">";
      k++;
      continue;
    }
    if (c === "=" && arrow) return -1;
    if (c === "{") {
      awaitingBody = false;
      if (":|&<,(".includes(prev)) {
        const e = findClosing(code, k);
        if (e === -1) return -1;
        k = e;
        prev = "}";
        continue;
      }
      if (arrow && !sawArrow) return -1;
      return k;
    }
    prev = c;
  }
  return -1;
}

const TAINT_ROOTS = [
  "params",
  "input",
  "inputs",
  "request",
  "req",
  "args",
  "kwargs",
  "event",
  "payload",
  "body",
  "query",
  "form",
  "user_input",
  "userInput",
];
const ENTRY_POINT_NAMES = /^(execute|handler|handle|lambda_handler|main|run|process)$/;

/** Names that hold caller-controlled data: well-known roots, entry point parameters and anything derived from them. */
function collectTaintedNames(
  codeLines: string[],
  language: CodeLanguage,
  functions: readonly FunctionInfo[]
): Set<string> {
  const tainted = new Set<string>(TAINT_ROOTS);
  for (const fn of functions) {
    if (ENTRY_POINT_NAMES.test(fn.name)) for (const p of fn.params) tainted.add(p.name);
  }
  const isTainted = (text: string): boolean => [...tainted].some((t) => referencesIdentifier(text, t));
  const simple =
    language === "python"
      ? /^\s*([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)\s*(.+)$/
      : /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(.+)$/;
  const destructure = /^\s*(?:export\s+)?(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(.+)$/;
  for (let pass = 0; pass < 2; pass++) {
    for (const line of codeLines) {
      const d = language === "typescript" ? destructure.exec(line) : null;
      if (d?.[2] !== undefined && isTainted(d[2])) {
        for (const part of (d[1] ?? "").split(",")) {
          const renamed = part.split("=")[0]?.split(":");
          const name = renamed?.[renamed.length - 1]?.trim();
          if (name !== undefined && /^[A-Za-z_$][\w$]*$/.test(name)) tainted.add(name);
        }
        continue;
      }
      const m = simple.exec(line);
      if (m?.[1] !== undefined && m[2] !== undefined && isTainted(m[2])) tainted.add(m[1]);
    }
  }
  return tainted;
}

// ============================================================================
// Helpers shared by rules
// ============================================================================

/** Run `re` over `view` and map every match to a finding (or skip it by returning null). */
function scan(
  view: string,
  re: RegExp,
  make: (m: RegExpMatchArray, offset: number) => RawFinding | null
): RawFinding[] {
  const out: RawFinding[] = [];
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  for (const m of view.matchAll(new RegExp(re.source, flags))) {
    const f = make(m, m.index ?? 0);
    if (f !== null) out.push(f);
  }
  return out;
}

/**
 * Text of the argument list of the call whose `(` is at `open`, taken from
 * `textView` (a view with the same offsets as `codeView`).
 */
function callArguments(codeView: string, textView: string, open: number): string {
  const close = findClosing(codeView, open);
  return textView.slice(open + 1, close === -1 ? codeView.length : close);
}

function firstArgument(codeView: string, textView: string, open: number): string {
  const close = findClosing(codeView, open);
  const end = close === -1 ? codeView.length : close;
  const pieces = splitTopLevel(codeView.slice(open + 1, end), false);
  const first = pieces[0];
  if (first === undefined) return "";
  return textView.slice(open + 1 + first.start, open + 1 + first.start + first.text.length);
}

function lineStartOffset(ctx: RuleContext, line: number): number {
  return ctx.scanned.lineStarts[line - 1] ?? 0;
}

// ============================================================================
// Correctness rules
// ============================================================================

function checkEmptyCatch(ctx: RuleContext): RawFinding[] {
  const { scanned } = ctx;
  if (ctx.language === "typescript") {
    const found: RawFinding[] = [];
    const patterns = [
      /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g,
      /\.catch\s*\(\s*(?:async\s*)?\(\s*[\w$]*\s*\)\s*=>\s*\{\s*\}\s*\)/g,
    ];
    for (const re of patterns) {
      for (const m of scanned.code.matchAll(re)) {
        const start = m.index ?? 0;
        const open = start + m[0].indexOf("{", m[0].startsWith(".catch") ? m[0].indexOf("=>") : 0);
        const close = findClosing(scanned.code, open);
        // A comment inside the braces means the author ignored the error on purpose.
        if (close !== -1 && /\S/.test(scanned.source.slice(open + 1, close))) continue;
        found.push({ offset: start, message: "Empty catch block swallows the error." });
      }
    }
    return found;
  }

  const found: RawFinding[] = [];
  for (let i = 0; i < ctx.codeLines.length; i++) {
    const line = ctx.codeLines[i] ?? "";
    const m = /^([ \t]*)except\b[^\n:]*:(.*)$/.exec(line);
    if (m === null) continue;
    const indent = m[1] ?? "";
    const rest = (m[2] ?? "").trim();
    let bodyLine = i;
    let body = rest;
    if (rest === "") {
      let j = i + 1;
      while (j < ctx.codeLines.length && isBlank(ctx.codeLines[j] ?? "")) j++;
      const candidate = ctx.codeLines[j] ?? "";
      if (j >= ctx.codeLines.length || leadingWhitespace(candidate).length <= indent.length) continue;
      body = candidate.trim();
      bodyLine = j;
      // The handler must be that single statement.
      let after = j + 1;
      while (after < ctx.codeLines.length && isBlank(ctx.codeLines[after] ?? "")) after++;
      const next = ctx.codeLines[after];
      if (next !== undefined && leadingWhitespace(next).length > indent.length) continue;
    }
    if (body !== "pass" && body !== "...") continue;
    const commented = ctx.rawLines.slice(i, bodyLine + 1).some((l) => l.includes("#"));
    if (commented) continue;
    found.push({
      offset: lineStartOffset(ctx, i + 1) + indent.length,
      message: "Exception handler only contains `pass` and swallows the error.",
    });
  }
  return found;
}

function bracketBalance(line: string): number {
  let balance = 0;
  for (const c of line) {
    if (c === "(" || c === "[" || c === "{") balance++;
    else if (c === ")" || c === "]" || c === "}") balance--;
  }
  return balance;
}

function checkUnreachableCode(ctx: RuleContext): RawFinding[] {
  const python = ctx.language === "python";
  const terminator = python
    ? /^([ \t]*)(return|raise|break|continue)\b/
    : /^([ \t]*)(return|throw|break|continue)\b/;
  const found: RawFinding[] = [];
  const lines = ctx.codeLines;
  for (let i = 0; i < lines.length; i++) {
    const m = terminator.exec(lines[i] ?? "");
    if (m === null) continue;
    const indent = m[1] ?? "";
    let balance = 0;
    let end = i;
    for (let e = i; e < lines.length && e < i + 200; e++) {
      balance += bracketBalance(lines[e] ?? "");
      end = e;
      if (balance <= 0 && !(python && (lines[e] ?? "").trimEnd().endsWith("\\"))) break;
    }
    if (balance !== 0) continue;
    if (!python && /[,+\-*/&|?:=<]$/.test((lines[end] ?? "").trimEnd())) continue;
    let j = end + 1;
    while (j < lines.length && isBlank(lines[j] ?? "")) j++;
    const next = lines[j];
    if (next === undefined || leadingWhitespace(next) !== indent) continue;
    const text = next.trim();
    const sibling = python
      ? /^(?:elif|else|except|finally)\b/
      : /^(?:\}|\)|\]|case\b|default\b|else\b|function\b)/;
    if (sibling.test(text)) continue;
    found.push({
      offset: lineStartOffset(ctx, j + 1) + indent.length,
      message: `Unreachable code after \`${m[2] ?? ""}\` on line ${i + 1}.`,
    });
  }
  return found;
}

function checkUnusedParameter(ctx: RuleContext): RawFinding[] {
  const found: RawFinding[] = [];
  for (const fn of ctx.functions) {
    const stub = fn.bodyCode.replace(/["'\s]/g, "");
    if (stub === "" || stub === "pass" || stub === "...") continue; // interface-style stub
    if (/(?<![\w$.])(?:locals|vars|arguments)\b/.test(fn.bodyCode)) continue;
    for (const p of fn.params) {
      if (p.name.startsWith("_") || p.name === "self" || p.name === "cls" || p.name === "this") continue;
      if (referencesIdentifier(fn.body, p.name)) continue;
      found.push({
        offset: p.offset,
        message: `Parameter '${p.name}' of ${fn.name}() is never used.`,
      });
    }
  }
  return found;
}

function checkMissingInputValidation(ctx: RuleContext): RawFinding[] {
  const found: RawFinding[] = [];
  const python = ctx.language === "python";
  for (const fn of ctx.functions) {
    if (fn.name !== "execute") continue;
    const input = fn.params[0]?.name;
    if (input === undefined || !referencesIdentifier(fn.body, input)) continue;
    const name = escapeRegExp(input);
    const indicators: RegExp[] = python
      ? [
          /\braise\b/,
          /\bisinstance\s*\(/,
          /\bassert\b/,
          /\bvalidate\w*\s*\(/i,
          new RegExp(`\\bif\\b[^\\n]*(?<![\\w$])${name}(?![\\w$])`),
          new RegExp(`\\b(?:not\\s+)?in\\s+${name}\\b`),
        ]
      : [
          /\bthrow\b/,
          /\btypeof\b/,
          /\binstanceof\b/,
          /\bArray\.isArray\s*\(/,
          /\bassert\w*\s*\(/,
          /\bvalidate\w*\s*\(/i,
          /\.(?:safeParse|parse)\s*\(/,
          new RegExp(`\\bif\\s*\\([^\\n]*(?<![\\w$])${name}(?![\\w$])`),
        ];
    if (indicators.some((re) => re.test(fn.bodyCode))) continue;
    found.push({
      offset: fn.nameOffset,
      message: `execute() reads '${input}' but never validates that required fields are present or have the right type.`,
    });
  }
  return found;
}

// ============================================================================
// Anti-pattern rules
// ============================================================================

function checkBareExcept(ctx: RuleContext): RawFinding[] {
  return scan(ctx.scanned.code, /^[ \t]*(except)[ \t]*:/m, (m, offset) => ({
    offset: offset + m[0].indexOf("except"),
    message: "Bare `except:` catches every exception, including KeyboardInterrupt and SystemExit.",
  }));
}

function checkMutableDefault(ctx: RuleContext): RawFinding[] {
  const found: RawFinding[] = [];
  for (const fn of ctx.functions) {
    for (const p of fn.params) {
      if (p.defaultText === undefined) continue;
      if (/^(?:\[|\{|(?:list|dict|set|bytearray|defaultdict|deque)\s*\()/.test(p.defaultText)) {
        found.push({
          offset: p.offset,
          message: `Parameter '${p.name}' of ${fn.name}() has a mutable default that is shared between calls.`,
        });
      }
    }
  }
  return found;
}

function checkExplicitAny(ctx: RuleContext): RawFinding[] {
  return scan(
    ctx.scanned.code,
    /(?::\s*any(?![\w$])|\bas\s+any(?![\w$])|<\s*any\s*[,>]|,\s*any\s*>)/,
    (m, offset) => ({ offset, message: `Explicit \`any\` type (\`${m[0].trim()}\`).` })
  );
}

function checkVarDeclaration(ctx: RuleContext): RawFinding[] {
  return scan(ctx.scanned.code, /^[ \t]*(?:export[ \t]+)?(var)[ \t]+[\w$]/m, (m, offset) => ({
    offset: offset + m[0].indexOf("var"),
    message: "`var` declaration.",
  }));
}

function checkWildcardImport(ctx: RuleContext): RawFinding[] {
  return scan(ctx.scanned.code, /^[ \t]*from[ \t]+[\w.]+[ \t]+import[ \t]+\*/m, (m, offset) => ({
    offset,
    message: `Wildcard import (\`${m[0].trim()}\`).`,
  }));
}

function checkMissingTimeout(ctx: RuleContext): RawFinding[] {
  const { code, noComments } = ctx.scanned;
  return scan(
    code,
    /(?<![\w.])(?:requests\.(?:get|post|put|patch|delete|head|options|request)|urllib\.request\.urlopen|urlopen)\s*\(/,
    (m, offset) => {
      const open = offset + m[0].length - 1;
      const args = callArguments(code, noComments, open);
      if (/\btimeout\s*=/.test(args)) return null;
      return { offset, message: `${m[0].replace(/\s*\($/, "")}() is called without a timeout.` };
    }
  );
}

// ============================================================================
// Security rules
// ============================================================================

function checkDynamicExecution(ctx: RuleContext): RawFinding[] {
  const { code, noComments } = ctx.scanned;
  const re =
    ctx.language === "python"
      ? /(?<![\w.])(eval|exec)\s*\(/
      : /(?:(?<![\w$.])eval\s*\(|new\s+Function\s*\(|(?<![\w$.])Function\s*\(|\bvm\.(?:runInNewContext|runInThisContext|runInContext)\s*\()/;
  return scan(code, re, (m, offset) => {
    const open = offset + m[0].length - 1;
    const dynamic = isDynamicArgument(firstArgument(code, noComments, open));
    const what = m[0].replace(/\s*\($/, "");
    return {
      offset,
      severity: dynamic ? "critical" : "high",
      message: dynamic
        ? `\`${what}\` runs text built at runtime as code.`
        : `\`${what}\` executes code from a string.`,
    };
  });
}

function checkShellExecution(ctx: RuleContext): RawFinding[] {
  const { code, noComments } = ctx.scanned;
  const found: RawFinding[] = [];
  if (ctx.language === "python") {
    found.push(
      ...scan(code, /(?<![\w.])(?:os\.(?:system|popen)|commands\.getoutput)\s*\(/, (m, offset) => {
        const dynamic = isDynamicArgument(firstArgument(code, noComments, offset + m[0].length - 1));
        return {
          offset,
          severity: dynamic ? "critical" : "high",
          message: `\`${m[0].replace(/\s*\($/, "")}\` runs its argument through a shell.`,
        };
      })
    );
    found.push(
      ...scan(
        code,
        /(?<![\w.])subprocess\.(?:run|call|Popen|check_output|check_call|getoutput|getstatusoutput)\s*\(/,
        (m, offset) => {
          const open = offset + m[0].length - 1;
          const name = m[0].replace(/\s*\($/, "");
          if (/\bgetoutput\b|\bgetstatusoutput\b/.test(name)) {
            const dynamic = isDynamicArgument(firstArgument(code, noComments, open));
            return {
              offset,
              severity: dynamic ? "critical" : "high",
              message: `\`${name}\` runs its argument through a shell.`,
            };
          }
          if (!/\bshell\s*=\s*True\b/.test(callArguments(code, noComments, open))) return null;
          const dynamic = isDynamicArgument(firstArgument(code, noComments, open));
          return {
            offset,
            severity: dynamic ? "critical" : "high",
            message: `\`${name}\` is called with shell=True.`,
          };
        }
      )
    );
    return found;
  }

  if (!/\bchild_process\b/.test(noComments)) return found;
  found.push(
    ...scan(
      code,
      /(?:(?<![\w$.])|\b(?:child_?[pP]rocess|cp)\.)(?:execSync|exec)\s*\(/,
      (m, offset) => {
        const open = offset + m[0].length - 1;
        const dynamic = isDynamicArgument(firstArgument(code, noComments, open));
        return {
          offset,
          severity: dynamic ? "critical" : "high",
          message: `\`${m[0].replace(/\s*\($/, "")}\` runs its command through a shell.`,
        };
      }
    )
  );
  found.push(
    ...scan(
      code,
      /(?:(?<![\w$.])|\b(?:child_?[pP]rocess|cp)\.)(?:spawnSync|spawn|execFileSync|execFile)\s*\(/,
      (m, offset) => {
        const open = offset + m[0].length - 1;
        if (!/\bshell\s*:\s*true\b/.test(callArguments(code, noComments, open))) return null;
        return {
          offset,
          severity: "high",
          message: `\`${m[0].replace(/\s*\($/, "")}\` is called with shell: true.`,
        };
      }
    )
  );
  return found;
}

/** Keep the first four characters of a secret and hide the rest. */
function maskSecret(value: string): string {
  return value.length <= 4 ? "****" : `${value.slice(0, 4)}${"*".repeat(Math.min(value.length - 4, 12))}`;
}

function maskedSnippet(ctx: RuleContext, offset: number, secret: string): string {
  const line = lineOf(ctx.scanned, offset);
  const text = snippetAt(ctx, line);
  return text.split(secret).join(maskSecret(secret));
}

const AWS_ACCESS_KEY_ID = /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|AIPA)[0-9A-Z]{16}\b/g;
const AWS_SECRET_KEY =
  /(?:aws_?secret_?access_?key|secret_?access_?key)\w*["']?\s*[:=]\s*["']([A-Za-z0-9/+=]{40})["']/gi;

function checkAwsCredentials(ctx: RuleContext): RawFinding[] {
  const { source } = ctx.scanned;
  const found: RawFinding[] = [];
  for (const m of source.matchAll(AWS_ACCESS_KEY_ID)) {
    const offset = m.index ?? 0;
    found.push({
      offset,
      message: "AWS access key id is hardcoded.",
      snippet: maskedSnippet(ctx, offset, m[0]),
    });
  }
  for (const m of source.matchAll(AWS_SECRET_KEY)) {
    const offset = m.index ?? 0;
    const secret = m[1] ?? "";
    found.push({
      offset,
      message: "AWS secret access key is hardcoded.",
      snippet: maskedSnippet(ctx, offset, secret),
    });
  }
  return found;
}

const TOKEN_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { label: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { label: "Stripe secret key", re: /\bsk_live_[0-9a-zA-Z]{16,}\b/g },
  { label: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { label: "JSON web token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { label: "Private key", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/g },
];

const SECRET_NAME = /(passw(?:or)?d|pwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|auth|token|credential|bearer)/i;
const NOT_A_SECRET_NAME = /(name|id|arn|url|uri|path|file|header|field|type|env|prefix|endpoint|label|key_?name)$/i;
const PLACEHOLDER_VALUE =
  /^(?:your|my|<|changeme|change_me|xxx|\*{3,}|example|placeholder|dummy|sample|test|todo|none|null|undefined|process\.env|os\.environ|env\.)|[{}<>]|\$\{|%s/i;
const ASSIGNED_STRING =
  /\b([A-Za-z_][\w-]*)(["']?)(?:\s*:\s*[A-Za-z_][\w[\], .|]*)?\s*[:=]\s*(["'])([^"'\s]{8,})\3/g;

function checkHardcodedSecret(ctx: RuleContext): RawFinding[] {
  const { source } = ctx.scanned;
  const found: RawFinding[] = [];
  for (const { label, re } of TOKEN_PATTERNS) {
    for (const m of source.matchAll(new RegExp(re.source, re.flags))) {
      const offset = m.index ?? 0;
      found.push({
        offset,
        message: `${label} is hardcoded.`,
        snippet: maskedSnippet(ctx, offset, m[0]),
      });
    }
  }
  for (const m of source.matchAll(ASSIGNED_STRING)) {
    const name = m[1] ?? "";
    const value = m[4] ?? "";
    if (!SECRET_NAME.test(name) || NOT_A_SECRET_NAME.test(name)) continue;
    if (PLACEHOLDER_VALUE.test(value) || /^(.)\1+$/.test(value)) continue;
    if (/^(?:AKIA|ASIA)[0-9A-Z]{16}$/.test(value)) continue; // reported by hardcoded-aws-credentials
    if (/aws.*secret/i.test(name) && /^[A-Za-z0-9/+=]{40}$/.test(value)) continue;
    if (TOKEN_PATTERNS.some(({ re }) => new RegExp(re.source).test(value))) continue; // already reported above
    const offset = m.index ?? 0;
    found.push({
      offset,
      message: `Value assigned to '${name}' looks like a hardcoded secret.`,
      snippet: maskedSnippet(ctx, offset, value),
    });
  }
  return found;
}

const SQL_STATEMENT =
  /\b(?:SELECT\b[\s\S]*?\bFROM\b|INSERT\s+INTO\b|UPDATE\s+[\w."`\[\]]+\s+SET\b|DELETE\s+FROM\b)/i;

function checkSqlInjection(ctx: RuleContext): RawFinding[] {
  const { scanned } = ctx;
  const found: RawFinding[] = [];
  for (const token of scanned.strings) {
    if (!SQL_STATEMENT.test(token.body)) continue;
    const following = scanned.noComments.slice(token.end, token.end + 200);
    const formatted =
      token.interpolated ||
      /^\s*\+\s*(?!["'`])\S/.test(following) ||
      (ctx.language === "python" && /^\s*(?:%\s*[\w(\[{]|\.format\s*\()/.test(following)) ||
      (ctx.language === "typescript" && /^\s*\.concat\s*\(/.test(following));
    if (!formatted) continue;
    found.push({
      offset: token.start,
      message: "SQL statement is built with string concatenation or interpolation.",
    });
  }
  return found;
}

const PY_FILE_CALL =
  /(?<![\w.])(?:open|Path|send_file|send_from_directory)\s*\(|\bos\.path\.join\s*\(|\bos\.(?:remove|unlink|listdir|makedirs|mkdir|rmdir|rename|scandir|walk)\s*\(|\bshutil\.(?:copy|copy2|copyfile|move|rmtree)\s*\(/;
const TS_FILE_CALL =
  /\b(?:fs|fsp|fsPromises|promises)\.(?:readFile|readFileSync|writeFile|writeFileSync|appendFile|appendFileSync|createReadStream|createWriteStream|unlink|unlinkSync|rm|rmSync|readdir|readdirSync|mkdir|mkdirSync|rmdir|rmdirSync|copyFile|copyFileSync|rename|renameSync|stat|statSync|access|open)\s*\(|(?<![\w$.])(?:readFile|readFileSync|writeFile|writeFileSync|createReadStream|createWriteStream)\s*\(|\bpath\.(?:join|resolve)\s*\(/;
const PATH_SANITIZER =
  /\b(?:basename|secure_filename|realpath|is_relative_to|commonpath|normalize|sanitize\w*|relative)\b/;

function checkPathTraversal(ctx: RuleContext): RawFinding[] {
  const { code, expr, noComments } = ctx.scanned;
  const re = ctx.language === "python" ? PY_FILE_CALL : TS_FILE_CALL;
  return scan(code, re, (m, offset) => {
    const open = offset + m[0].length - 1;
    const exprArgs = callArguments(code, expr, open);
    const used = [...ctx.tainted].filter((t) => referencesIdentifier(exprArgs, t));
    if (used.length === 0) return null;
    if (PATH_SANITIZER.test(callArguments(code, noComments, open))) return null;
    return {
      offset,
      message: `\`${m[0].replace(/\s*\($/, "")}\` uses a path built from caller input (${used
        .slice(0, 3)
        .map((u) => `'${u}'`)
        .join(", ")}).`,
    };
  });
}

function checkTlsVerification(ctx: RuleContext): RawFinding[] {
  const { noComments, code } = ctx.scanned;
  if (ctx.language === "python") {
    return scan(
      code,
      /\bverify\s*=\s*False\b|\bssl\._create_unverified_context\b|\bCERT_NONE\b|\bcheck_hostname\s*=\s*False\b/,
      (m, offset) => ({ offset, message: `TLS verification disabled (\`${m[0]}\`).` })
    );
  }
  return [
    ...scan(code, /\brejectUnauthorized\s*:\s*false\b/, (m, offset) => ({
      offset,
      message: `TLS verification disabled (\`${m[0]}\`).`,
    })),
    ...scan(noComments, /process\.env\.NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0["']?/, (_m, offset) => ({
      offset,
      message: "TLS verification disabled (NODE_TLS_REJECT_UNAUTHORIZED=0).",
    })),
  ];
}

function checkUnsafeDeserialization(ctx: RuleContext): RawFinding[] {
  const { code, noComments } = ctx.scanned;
  return scan(
    code,
    /(?<![\w.])(?:c?[pP]ickle\.loads?|marshal\.loads?|dill\.loads?|yaml\.(?:load|load_all|unsafe_load))\s*\(/,
    (m, offset) => {
      if (/^yaml\.load/.test(m[0])) {
        const args = callArguments(code, noComments, offset + m[0].length - 1);
        if (/\bLoader\s*=\s*(?:yaml\.)?(?:Safe|CSafe)Loader\b/.test(args)) return null;
      }
      return { offset, message: `\`${m[0].replace(/\s*\($/, "")}\` can execute code from untrusted data.` };
    }
  );
}
