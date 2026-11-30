/**
 * Synthesis Engine Module.
 *
 * Transforms skill specifications into intermediate representations
 * and executable artifacts.
 *
 * @module synthesis
 */

// Type definitions
export type {
  BodyNode,
  CodeBlockNode,
  CrossRuntimeConfig,
  ErrorSeverity,
  EvaluationCase,
  FrontmatterMetadata,
  GatekeepingConfig,
  GenerationType,
  ParameterDefinition,
  ParseError,
  ParserConfig,
  ParseResult,
  Position,
  PropertyDefinition,
  SectionNode,
  SkillAST,
  SkillType,
  SourceLocation,
  TextNode,
} from "./types.js";

// Artifact Generator Types
export type {
  IntermediateRepresentation,
  GeneratedArtifact,
  GenerationResult,
  ArtifactGeneratorConfig,
  TemplateOverrides,
} from "./artifact_generator.js";

// Constants
export { DEFAULT_PARSER_CONFIG, SKILL_TYPE_STRATEGY } from "./types.js";
export { DEFAULT_ARTIFACT_GENERATOR_CONFIG } from "./artifact_generator.js";

// Parser
export { SkillParser, parseSkill, getGenerationStrategy } from "./parser.js";

// Artifact Generator
export {
  ArtifactGenerator,
  generateArtifacts,
  generateFromIR,
  createIR,
} from "./artifact_generator.js";

// Schema Generator
export type {
  JSONSchema,
  MCPToolInputSchema,
  SchemaGenerationResult,
  SchemaWarning,
  SchemaGeneratorConfig,
} from "./schema_generator.js";

export {
  SchemaGenerator,
  DEFAULT_SCHEMA_GENERATOR_CONFIG,
  generateSchema,
  generateSchemaFromMetadata,
  generateMCPToolSchema,
  isValidSchema,
} from "./schema_generator.js";
