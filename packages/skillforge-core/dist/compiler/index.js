/**
 * Cross-Runtime Compilation Module.
 *
 * Transpiles the Synthesis-phase intermediate representation into MCP tools
 * and Kiro Agent Hooks.
 *
 * @module compiler
 */
export { McpCompiler, DEFAULT_MCP_COMPILER_CONFIG, compileToMcp, compileMcpToolDefinition, isValidMcpTool, } from "./mcp_compiler.js";
export { JsonSyntaxError, parseJsonLocated } from "./json_locator.js";
export { HookCompiler, HookIssueCode, HOOK_SCHEMA_TRIGGERS, HOOK_SCHEMA_ACTION_TYPES, HOOK_COMPILER_DEFAULT_TRIGGERS, DEFAULT_GATE_COMMAND, DEFAULT_EVAL_COMMAND, createHookCompiler, generateHookDefinition, validateHookDefinition, serializeHookDefinition, } from "./hook_compiler.js";
export { RuntimeValidator, RuntimeValidationCode, createRuntimeValidator, validateRuntimeArtifacts, detectArtifactKind, checkPythonSource, checkTypeScriptSource, checkJsonArtifact, } from "./runtime_validator.js";
//# sourceMappingURL=index.js.map