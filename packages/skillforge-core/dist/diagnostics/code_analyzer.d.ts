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
import { type CodeLanguage } from "./source_scanner.js";
export type { CodeLanguage } from "./source_scanner.js";
/** Severity of a finding. */
export type CodeFindingSeverity = "low" | "medium" | "high" | "critical";
/** Category of a rule. */
export type CodeRuleCategory = "correctness" | "anti-pattern" | "security";
/** Identifier of a built-in rule. */
export type CodeRuleId = "empty-catch" | "unreachable-code" | "unused-parameter" | "missing-input-validation" | "bare-except" | "mutable-default-argument" | "explicit-any" | "var-declaration" | "wildcard-import" | "missing-request-timeout" | "dynamic-code-execution" | "shell-command-execution" | "hardcoded-aws-credentials" | "hardcoded-secret" | "sql-injection" | "path-traversal" | "tls-verification-disabled" | "unsafe-deserialization";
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
/** Metadata for every built-in rule. */
export declare const CODE_ANALYSIS_RULES: readonly CodeRuleInfo[];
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
export declare class CodeAnalyzer {
    private readonly settings;
    private readonly minSeverity;
    /**
     * @throws RangeError if the configuration names an unknown rule, severity or category.
     */
    constructor(config?: CodeAnalyzerConfig);
    /** Rules that are currently enabled. */
    getEnabledRules(): CodeRuleInfo[];
    /** Severity a rule reports at, taking overrides into account. */
    getEffectiveSeverity(id: CodeRuleId): CodeFindingSeverity;
    /** Analyze a single source text. */
    analyzeSource(source: string, language: CodeLanguage, file?: string): CodeFileAnalysis;
    /**
     * Analyze one generated artifact. Returns null for artifacts that are not
     * Python or TypeScript source (for example the JSON intermediate representation).
     */
    analyzeArtifact(artifact: AnalyzableArtifact): CodeFileAnalysis | null;
    /** Analyze several generated artifacts and aggregate the results. */
    analyzeArtifacts(artifacts: readonly AnalyzableArtifact[]): CodeAnalysisResult;
}
/** Create an analyzer. */
export declare function createCodeAnalyzer(config?: CodeAnalyzerConfig): CodeAnalyzer;
/** Analyze one source text with a one-off analyzer. */
export declare function analyzeCode(source: string, language: CodeLanguage, config?: CodeAnalyzerConfig): CodeFileAnalysis;
//# sourceMappingURL=code_analyzer.d.ts.map