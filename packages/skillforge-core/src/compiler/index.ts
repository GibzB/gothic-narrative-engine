/**
 * Cross-Runtime Compilation Module.
 *
 * Transpiles the Synthesis-phase intermediate representation into MCP tools
 * and Kiro Agent Hooks.
 *
 * @module compiler
 */

// MCP Compiler
export type {
  McpToolDefinition,
  McpServerEntry,
  McpServersConfig,
  McpCompiledFile,
  McpCompilationOutput,
  McpCompileIssue,
  McpIssueCode,
  McpCompileResult,
  McpCompilerConfig,
} from "./mcp_compiler.js";
export {
  McpCompiler,
  DEFAULT_MCP_COMPILER_CONFIG,
  compileToMcp,
  compileMcpToolDefinition,
  isValidMcpTool,
} from "./mcp_compiler.js";

// JSON locator (line numbers for malformed IR)
export type { LocatedJson } from "./json_locator.js";
export { JsonSyntaxError, parseJsonLocated } from "./json_locator.js";
// Hook Compiler
export type {
  HookSchemaTrigger,
  HookIssue,
  HookValidationResult,
  HookCompileResult,
  HookSpec,
  HookCompilerOptions,
} from "./hook_compiler.js";
export {
  HookCompiler,
  HookIssueCode,
  HOOK_SCHEMA_TRIGGERS,
  HOOK_SCHEMA_ACTION_TYPES,
  HOOK_COMPILER_DEFAULT_TRIGGERS,
  DEFAULT_GATE_COMMAND,
  DEFAULT_EVAL_COMMAND,
  createHookCompiler,
  generateHookDefinition,
  validateHookDefinition,
  serializeHookDefinition,
} from "./hook_compiler.js";

// Runtime Validator (Python/TypeScript/JSON artifact checks, cross-runtime coverage)
export type {
  RuntimeArtifact,
  RuntimeArtifactKind,
  RuntimeCrossConfig,
  RuntimeValidatorInput,
  SourceCheckOptions,
  RuntimeValidationReport,
  ArtifactValidationReport,
  SourceProblem,
  SourceCheckResult,
} from "./runtime_validator.js";
export {
  RuntimeValidator,
  RuntimeValidationCode,
  createRuntimeValidator,
  validateRuntimeArtifacts,
  detectArtifactKind,
  checkPythonSource,
  checkTypeScriptSource,
  checkJsonArtifact,
} from "./runtime_validator.js";
