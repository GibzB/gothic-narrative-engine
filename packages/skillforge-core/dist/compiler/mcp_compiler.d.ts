/**
 * MCP Compiler.
 *
 * Loads the intermediate representation (IR) produced by the Synthesis phase
 * and compiles it into:
 * - an MCP tool definition `{ name, description, inputSchema }` (MCPSkillTool),
 * - a stdio MCP server entry point stub for the skill, and
 * - a `.kiro/settings/mcp.json` style server entry (returned, never written).
 *
 * Malformed IRs are rejected with descriptive errors that carry line numbers
 * (Requirement 5.5). For IR JSON text the line is the line in that text. For IR
 * objects it is the line in the canonical `JSON.stringify(ir, null, 2)` form,
 * which is what the artifact generator writes to `<id>.ir.json`.
 *
 * Implements Task 2.7.1: Create MCP compiler
 * - Load intermediate representation from the Synthesis phase
 * - Generate MCP tool definitions in valid JSON schema format
 *
 * @module compiler/mcp_compiler
 * @see Requirements 5.1, 5.2, 5.5
 */
import { Compiler } from "../base/index.js";
import type { IntermediateRepresentation as CoreIntermediateRepresentation } from "../types/index.js";
import type { IntermediateRepresentation } from "../synthesis/artifact_generator.js";
import type { JSONSchema } from "../synthesis/schema_generator.js";
/**
 * MCP tool definition (the MCPSkillTool schema in the design document).
 */
export interface McpToolDefinition {
    /** Tool name (the skill id) */
    name: string;
    /** Tool description */
    description: string;
    /** JSON Schema (draft-07) describing the tool arguments */
    inputSchema: JSONSchema;
}
/**
 * A server entry in the `mcpServers` map of `.kiro/settings/mcp.json`.
 */
export interface McpServerEntry {
    command: string;
    args: string[];
    env?: Record<string, string>;
    disabled: boolean;
    autoApprove: string[];
}
/**
 * The shape of a `.kiro/settings/mcp.json` file holding one server.
 */
export interface McpServersConfig {
    mcpServers: Record<string, McpServerEntry>;
}
/**
 * A file produced by the compiler. Nothing is written to disk by the compiler.
 */
export interface McpCompiledFile {
    /** Path relative to the working directory, using forward slashes */
    path: string;
    /** File content */
    content: string;
}
/**
 * Successful output of the MCP compiler.
 */
export interface McpCompilationOutput {
    /** Skill id the output was compiled from */
    skillId: string;
    /** The MCP tool definition */
    tool: McpToolDefinition;
    /** The tool definition serialized as a JSON file */
    toolFile: McpCompiledFile;
    /** stdio MCP server entry point stub */
    serverStub: McpCompiledFile;
    /** Key of the server in `mcpServers` */
    serverName: string;
    /** Entry to merge into `.kiro/settings/mcp.json` */
    serverEntry: McpServerEntry;
    /** `serverEntry` wrapped in the `mcp.json` structure */
    serverConfig: McpServersConfig;
    /** Warnings from schema generation and IR checks */
    warnings: McpCompileIssue[];
}
/**
 * A problem found while compiling an IR.
 */
export interface McpCompileIssue {
    /** Machine-readable code */
    code: McpIssueCode;
    /** Human-readable message that includes the line number */
    message: string;
    /** Dotted path of the offending field, e.g. `parameters.region.type` ("" for the root) */
    path: string;
    /** 1-indexed line of the offending field */
    lineNumber: number;
}
/** Issue codes reported by the MCP compiler. */
export type McpIssueCode = "INVALID_JSON" | "INVALID_IR" | "MISSING_FIELD" | "INVALID_TYPE" | "INVALID_VALUE" | "MISSING_PARAMETER_TYPE" | "SCHEMA_WARNING" | "SCHEMA_INVALID";
/**
 * Result of compiling an IR to MCP artifacts.
 */
export interface McpCompileResult {
    success: boolean;
    /** Present when `success` is true */
    output?: McpCompilationOutput;
    /** Errors that made the compilation fail (empty on success) */
    errors: McpCompileIssue[];
    /** Non-fatal findings */
    warnings: McpCompileIssue[];
}
/**
 * Configuration for the MCP compiler.
 */
export interface McpCompilerConfig {
    /** Directory the generated files are placed in (relative) */
    outputDir: string;
    /** Command used to launch the server stub */
    command: string;
    /** File name of the server stub */
    serverFileName: string;
    /** File name of the tool definition JSON */
    toolFileName: string;
    /** Tool names added to the server entry's `autoApprove` list */
    autoApprove: string[];
    /** Environment variables for the server entry */
    env?: Record<string, string>;
}
/**
 * Default MCP compiler configuration.
 */
export declare const DEFAULT_MCP_COMPILER_CONFIG: McpCompilerConfig;
/**
 * Compiles a Synthesis-phase intermediate representation into MCP artifacts.
 *
 * Use {@link McpCompiler.compileIR} for the detailed result with all errors,
 * or the inherited `compile()` to get the pipeline-style `CompilationResult`
 * (which carries the first error's line number).
 *
 * @example
 * ```typescript
 * const compiler = new McpCompiler();
 * const result = compiler.compileIR(ir);
 * if (result.success) {
 *   console.log(result.output.tool.inputSchema);
 * }
 * ```
 */
export declare class McpCompiler extends Compiler<McpCompilationOutput> {
    protected readonly compilerId = "mcp-compiler";
    protected readonly compilerName = "MCP Compiler";
    private readonly config;
    constructor(config?: Partial<McpCompilerConfig>);
    /**
     * Compile an IR into MCP artifacts without throwing.
     *
     * @param input - A synthesis IR object, or the text of an `.ir.json` file
     * @returns Result with the output, or errors that include line numbers
     */
    compileIR(input: IntermediateRepresentation | string | unknown): McpCompileResult;
    /**
     * Pipeline entry point used by the inherited `compile()`.
     *
     * Accepts either a synthesis IR (as produced by the artifact generator) or a
     * pipeline IR with a `skill` property. Throws a `SkillForgeError` carrying
     * the first error's line number when the IR is malformed.
     */
    protected runCompilation(ir: CoreIntermediateRepresentation): Promise<McpCompilationOutput>;
    private toJsonText;
    private buildOutput;
}
/**
 * Compile an IR (object or `.ir.json` text) to MCP artifacts.
 *
 * @param input - Synthesis IR object or its JSON text
 * @param config - Compiler configuration overrides
 */
export declare function compileToMcp(input: IntermediateRepresentation | string | unknown, config?: Partial<McpCompilerConfig>): McpCompileResult;
/**
 * Build the MCP tool definition for an IR, or throw with line numbers.
 *
 * @param input - Synthesis IR object or its JSON text
 * @throws SkillForgeError when the IR is malformed
 */
export declare function compileMcpToolDefinition(input: IntermediateRepresentation | string | unknown): McpToolDefinition;
/**
 * Check a value against the MCPSkillTool schema from the design document:
 * `name` and `description` are strings and `inputSchema` is a JSON Schema object.
 */
export declare function isValidMcpTool(value: unknown): value is McpToolDefinition;
//# sourceMappingURL=mcp_compiler.d.ts.map