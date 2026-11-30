/**
 * Type definitions for the Synthesis Engine.
 *
 * These types define the Abstract Syntax Tree (AST) structures
 * used to represent parsed skill specifications.
 *
 * @module synthesis/types
 */

// ============================================================================
// Skill Type Identifiers
// ============================================================================

/**
 * Supported skill type identifiers that determine generation strategy.
 */
export type SkillType =
  | "cloud-infrastructure"
  | "narrative"
  | "data-processing"
  | "api-client";

/**
 * Generation strategy based on skill type.
 */
export type GenerationType =
  | "infrastructure-as-code"
  | "interactive-narrative"
  | "data-pipeline"
  | "api-wrapper";

/**
 * Mapping from skill type to generation strategy.
 */
export const SKILL_TYPE_STRATEGY: Record<SkillType, GenerationType> = {
  "cloud-infrastructure": "infrastructure-as-code",
  narrative: "interactive-narrative",
  "data-processing": "data-pipeline",
  "api-client": "api-wrapper",
} as const;

// ============================================================================
// AST Node Types
// ============================================================================

/**
 * Position information for error reporting.
 */
export interface Position {
  /** Line number (1-indexed) */
  line: number;
  /** Column number (1-indexed) */
  column: number;
}

/**
 * Source location for a node.
 */
export interface SourceLocation {
  start: Position;
  end: Position;
}

/**
 * Base AST node with location information.
 */
export interface BaseNode {
  /** Source location in the original document */
  location?: SourceLocation;
}

/**
 * Parameter definition in a skill specification.
 */
export interface ParameterDefinition extends BaseNode {
  name: string;
  type: string;
  description?: string | undefined;
  required?: boolean;
  default?: unknown;
  enum?: string[] | undefined;
  pattern?: string | undefined;
  minimum?: number | undefined;
  maximum?: number | undefined;
}

/**
 * Property definition for property-based testing.
 */
export interface PropertyDefinition extends BaseNode {
  name: string;
  description: string;
  testable: boolean;
  invariant?: string | undefined;
}

/**
 * Evaluation case definition.
 */
export interface EvaluationCase extends BaseNode {
  sampleInput: Record<string, unknown>;
  expectedBehavior: string;
}

/**
 * Gatekeeping configuration.
 */
export interface GatekeepingConfig extends BaseNode {
  enabled: boolean;
  rules?: string[] | undefined;
}

/**
 * Cross-runtime compilation configuration.
 */
export interface CrossRuntimeConfig extends BaseNode {
  enabled: boolean;
  runtimes: ("python" | "typescript")[];
}

// ============================================================================
// AST Root Types
// ============================================================================

/**
 * Frontmatter metadata parsed from YAML.
 */
export interface FrontmatterMetadata extends BaseNode {
  id: string;
  name: string;
  description: string;
  version?: string;
  skillType?: SkillType;
  triggers?: string[];
  parameters?: Record<string, ParameterDefinition>;
  evaluations?: EvaluationCase[];
  properties?: PropertyDefinition[];
  gatekeeping?: GatekeepingConfig;
  crossRuntime?: CrossRuntimeConfig;
}

/**
 * Section node in the Markdown body.
 */
export interface SectionNode extends BaseNode {
  type: "section";
  level: number;
  title: string;
  content: string;
  children?: SectionNode[];
}

/**
 * Code block node in the Markdown body.
 */
export interface CodeBlockNode extends BaseNode {
  type: "code-block";
  language: string | null;
  content: string;
}

/**
 * Text content node.
 */
export interface TextNode extends BaseNode {
  type: "text";
  content: string;
}

/**
 * Union type for body content nodes.
 */
export type BodyNode = SectionNode | CodeBlockNode | TextNode;

/**
 * The root AST node representing a complete skill specification.
 */
export interface SkillAST extends BaseNode {
  /** Parsed frontmatter metadata */
  frontmatter: FrontmatterMetadata;
  /** Raw frontmatter string */
  rawFrontmatter: string;
  /** Body content nodes */
  body: BodyNode[];
  /** Raw body content */
  rawBody: string;
  /** Whether parsing was successful */
  isValid: boolean;
  /** Detected skill type */
  skillType: SkillType;
  /** Resolved generation strategy */
  generationStrategy: GenerationType;
}

// ============================================================================
// Error Types
// ============================================================================

/**
 * Severity level for parse errors.
 */
export type ErrorSeverity = "error" | "warning" | "info";

/**
 * Parse error with location information.
 */
export interface ParseError {
  message: string;
  severity: ErrorSeverity;
  location?: SourceLocation;
  code?: string;
}

/**
 * Result of parsing a skill specification.
 */
export interface ParseResult {
  /** Parsed AST, null if parsing failed */
  ast: SkillAST | null;
  /** List of parse errors */
  errors: ParseError[];
  /** List of parse warnings */
  warnings: ParseError[];
  /** Whether parsing was successful */
  isSuccess: boolean;
}

// ============================================================================
// Parser Configuration
// ============================================================================

/**
 * Configuration options for the parser.
 */
export interface ParserConfig {
  /** Maximum allowed word count in body */
  maxBodyWords: number;
  /** Whether to validate word count */
  validateWordCount: boolean;
  /** Whether to require skill type in frontmatter */
  requireSkillType: boolean;
  /** Whether to validate parameters schema */
  validateParameters: boolean;
  /** Custom skill type patterns for detection */
  customTypePatterns?: Record<SkillType, RegExp[]>;
}

/**
 * Default parser configuration.
 */
export const DEFAULT_PARSER_CONFIG: ParserConfig = {
  maxBodyWords: 1500,
  validateWordCount: true,
  requireSkillType: false,
  validateParameters: true,
};
