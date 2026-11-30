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
import { ErrorCode, SkillForgeError } from "../utils/errors.js";
import type { IntermediateRepresentation } from "../synthesis/artifact_generator.js";
import { SchemaGenerator, generateMCPToolSchema, isValidSchema } from "../synthesis/schema_generator.js";
import type { JSONSchema, SchemaWarning } from "../synthesis/schema_generator.js";
import type { FrontmatterMetadata, ParameterDefinition } from "../synthesis/types.js";
import { JsonSyntaxError, parseJsonLocated } from "./json_locator.js";
import type { LocatedJson } from "./json_locator.js";

// ============================================================================
// Types
// ============================================================================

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
export type McpIssueCode =
  | "INVALID_JSON"
  | "INVALID_IR"
  | "MISSING_FIELD"
  | "INVALID_TYPE"
  | "INVALID_VALUE"
  | "MISSING_PARAMETER_TYPE"
  | "SCHEMA_WARNING"
  | "SCHEMA_INVALID";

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
export const DEFAULT_MCP_COMPILER_CONFIG: McpCompilerConfig = {
  outputDir: "./generated/mcp",
  command: "node",
  serverFileName: "server.mjs",
  toolFileName: "tool.json",
  autoApprove: [],
};

/** MCP protocol revision the stub server answers `initialize` with by default. */
const MCP_PROTOCOL_VERSION = "2024-11-05";

/** Tool and server names: letters, digits, `_`, `-` and `.`, 1 to 128 chars. */
const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

// ============================================================================
// IR validation
// ============================================================================

type Path = Array<string | number>;

function formatPath(path: Path): string {
  return path.join(".");
}

class IssueCollector {
  readonly errors: McpCompileIssue[] = [];
  readonly warnings: McpCompileIssue[] = [];

  constructor(private readonly located: LocatedJson) {}

  private make(code: McpIssueCode, path: Path, text: string): McpCompileIssue {
    const lineNumber = this.located.locate(path);
    const where = path.length > 0 ? `"${formatPath(path)}"` : "the IR root";
    return {
      code,
      path: formatPath(path),
      lineNumber,
      message: `Line ${lineNumber}: ${where}: ${text}`,
    };
  }

  error(code: McpIssueCode, path: Path, text: string): void {
    this.errors.push(this.make(code, path, text));
  }

  warn(code: McpIssueCode, path: Path, text: string): void {
    this.warnings.push(this.make(code, path, text));
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  return typeof value;
}

/**
 * Require a non-empty string field. Returns the string when valid.
 */
function requireString(
  collector: IssueCollector,
  obj: Record<string, unknown>,
  key: string
): string | undefined {
  const value = obj[key];
  if (value === undefined) {
    collector.error("MISSING_FIELD", [key], `required field is missing`);
    return undefined;
  }
  if (typeof value !== "string") {
    collector.error("INVALID_TYPE", [key], `expected a string but found ${describe(value)}`);
    return undefined;
  }
  if (value.trim() === "") {
    collector.error("INVALID_VALUE", [key], `must not be empty`);
    return undefined;
  }
  return value;
}

function validateParameter(
  collector: IssueCollector,
  name: string,
  def: unknown
): void {
  const base: Path = ["parameters", name];
  if (!isRecord(def)) {
    collector.error("INVALID_TYPE", base, `expected an object but found ${describe(def)}`);
    return;
  }

  const type = def["type"];
  if (type === undefined || type === "") {
    collector.warn(
      "MISSING_PARAMETER_TYPE",
      [...base, "type"],
      `parameter has no type, the schema generator will default it to "string"`
    );
  } else if (typeof type !== "string") {
    collector.error("INVALID_TYPE", [...base, "type"], `expected a string but found ${describe(type)}`);
  }

  if (def["description"] !== undefined && typeof def["description"] !== "string") {
    collector.error(
      "INVALID_TYPE",
      [...base, "description"],
      `expected a string but found ${describe(def["description"])}`
    );
  }
  if (def["required"] !== undefined && typeof def["required"] !== "boolean") {
    collector.error(
      "INVALID_TYPE",
      [...base, "required"],
      `expected a boolean but found ${describe(def["required"])}`
    );
  }

  const enumValues = def["enum"];
  if (enumValues !== undefined) {
    if (!Array.isArray(enumValues)) {
      collector.error("INVALID_TYPE", [...base, "enum"], `expected an array but found ${describe(enumValues)}`);
    } else {
      enumValues.forEach((item, index) => {
        if (typeof item !== "string") {
          collector.error(
            "INVALID_TYPE",
            [...base, "enum", index],
            `expected a string but found ${describe(item)}`
          );
        }
      });
    }
  }

  const pattern = def["pattern"];
  if (pattern !== undefined) {
    if (typeof pattern !== "string") {
      collector.error("INVALID_TYPE", [...base, "pattern"], `expected a string but found ${describe(pattern)}`);
    } else {
      try {
        new RegExp(pattern, "u");
      } catch (error) {
        collector.error(
          "INVALID_VALUE",
          [...base, "pattern"],
          `not a valid regular expression (${error instanceof Error ? error.message : String(error)})`
        );
      }
    }
  }

  for (const bound of ["minimum", "maximum"] as const) {
    const value = def[bound];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
      collector.error("INVALID_TYPE", [...base, bound], `expected a finite number but found ${describe(value)}`);
    }
  }
  const min = def["minimum"];
  const max = def["maximum"];
  if (typeof min === "number" && typeof max === "number" && min > max) {
    collector.error("INVALID_VALUE", [...base, "minimum"], `minimum (${min}) is greater than maximum (${max})`);
  }
}

/**
 * Check the IR fields the MCP compiler depends on.
 */
function validateIR(value: unknown, collector: IssueCollector): void {
  if (!isRecord(value)) {
    collector.error("INVALID_IR", [], `expected the IR to be an object but found ${describe(value)}`);
    return;
  }

  const id = requireString(collector, value, "id");
  if (id !== undefined && !TOOL_NAME_PATTERN.test(id)) {
    collector.error(
      "INVALID_VALUE",
      ["id"],
      `"${id.slice(0, 40)}" is not a valid MCP tool name (use 1-128 letters, digits, "_", "-" or ".")`
    );
  }
  requireString(collector, value, "name");
  requireString(collector, value, "description");

  if (value["version"] !== undefined && typeof value["version"] !== "string") {
    collector.error("INVALID_TYPE", ["version"], `expected a string but found ${describe(value["version"])}`);
  }

  const parameters = value["parameters"];
  if (parameters === undefined) {
    collector.error("MISSING_FIELD", ["parameters"], `required field is missing`);
  } else if (!isRecord(parameters)) {
    collector.error(
      "INVALID_TYPE",
      ["parameters"],
      `expected an object keyed by parameter name but found ${describe(parameters)}`
    );
  } else {
    for (const [name, def] of Object.entries(parameters)) {
      validateParameter(collector, name, def);
    }
  }
}

// ============================================================================
// Server stub generation
// ============================================================================

/**
 * Build the source of a dependency-free stdio MCP server for the tool.
 *
 * The stub speaks newline-delimited JSON-RPC 2.0 and answers `initialize`,
 * `ping`, `tools/list` and `tools/call`. `handleToolCall` is the place to
 * implement the skill; until then the tool reports that it is not implemented.
 */
function generateServerStub(
  tool: McpToolDefinition,
  serverName: string,
  serverVersion: string
): string {
  const lines: string[] = [
    "#!/usr/bin/env node",
    "// MCP stdio server stub generated by Kiro-SkillForge.",
    `// Skill: ${serverName}`,
    "// Implement handleToolCall() to run the skill. Protocol handling below can stay as is.",
    'import { createInterface } from "node:readline";',
    "",
    `const SERVER_INFO = ${JSON.stringify({ name: serverName, version: serverVersion })};`,
    `const DEFAULT_PROTOCOL_VERSION = ${JSON.stringify(MCP_PROTOCOL_VERSION)};`,
    `const TOOL = ${JSON.stringify(tool, null, 2)};`,
    "",
    "/**",
    " * Run the skill.",
    " * @param {Record<string, unknown>} args Arguments that satisfy TOOL.inputSchema.",
    " * @returns {Promise<{content: Array<{type: 'text', text: string}>, isError?: boolean}>}",
    " */",
    "async function handleToolCall(args) {",
    "  void args;",
    "  return {",
    '    content: [{ type: "text", text: "Skill " + TOOL.name + " is not implemented yet." }],',
    "    isError: true,",
    "  };",
    "}",
    "",
    "function send(message) {",
    '  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");',
    "}",
    "",
    "function sendError(id, code, message) {",
    "  send({ id, error: { code, message } });",
    "}",
    "",
    "function missingArguments(args) {",
    "  const required = TOOL.inputSchema.required || [];",
    "  return required.filter((key) => args[key] === undefined);",
    "}",
    "",
    "async function handleRequest(request) {",
    "  const { id, method, params } = request;",
    "  const isNotification = id === undefined;",
    "  switch (method) {",
    '    case "initialize":',
    "      send({",
    "        id,",
    "        result: {",
    "          protocolVersion: (params && params.protocolVersion) || DEFAULT_PROTOCOL_VERSION,",
    "          capabilities: { tools: {} },",
    "          serverInfo: SERVER_INFO,",
    "        },",
    "      });",
    "      return;",
    '    case "ping":',
    "      send({ id, result: {} });",
    "      return;",
    '    case "tools/list":',
    "      send({ id, result: { tools: [TOOL] } });",
    "      return;",
    '    case "tools/call": {',
    "      if (!params || params.name !== TOOL.name) {",
    '        sendError(id, -32602, "Unknown tool: " + (params && params.name));',
    "        return;",
    "      }",
    "      const args = params.arguments || {};",
    "      const missing = missingArguments(args);",
    "      if (missing.length > 0) {",
    '        sendError(id, -32602, "Missing required arguments: " + missing.join(", "));',
    "        return;",
    "      }",
    "      try {",
    "        send({ id, result: await handleToolCall(args) });",
    "      } catch (error) {",
    "        send({",
    "          id,",
    "          result: {",
    '            content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],',
    "            isError: true,",
    "          },",
    "        });",
    "      }",
    "      return;",
    "    }",
    "    default:",
    "      if (!isNotification) {",
    '        sendError(id, -32601, "Method not found: " + method);',
    "      }",
    "  }",
    "}",
    "",
    "const rl = createInterface({ input: process.stdin });",
    'rl.on("line", (line) => {',
    '  if (line.trim() === "") {',
    "    return;",
    "  }",
    "  let request;",
    "  try {",
    "    request = JSON.parse(line);",
    "  } catch {",
    '    sendError(null, -32700, "Parse error");',
    "    return;",
    "  }",
    "  handleRequest(request).catch((error) => {",
    "    if (request.id !== undefined) {",
    "      sendError(request.id, -32603, error instanceof Error ? error.message : String(error));",
    "    }",
    "  });",
    "});",
    "",
  ];
  return lines.join("\n");
}

// ============================================================================
// Compiler
// ============================================================================

/**
 * Normalize an output directory to forward slashes without a trailing slash.
 */
function joinPath(dir: string, ...parts: string[]): string {
  const base = dir.replace(/\\/g, "/").replace(/\/+$/, "");
  return [base, ...parts].filter((part) => part !== "").join("/");
}

/**
 * Convert a pipeline-level IR (`skill` plus artifacts) into the synthesis IR
 * shape that the MCP compiler reads.
 */
function fromPipelineIR(ir: CoreIntermediateRepresentation): unknown {
  const skill = ir.skill;
  const parameters: Record<string, ParameterDefinition> = {};
  for (const param of skill?.parameters ?? []) {
    const def: ParameterDefinition = {
      name: param.name,
      type: param.type,
      description: param.description,
      required: param.required,
    };
    if (param.defaultValue !== undefined) {
      def.default = param.defaultValue;
    }
    if (param.enum !== undefined) {
      def.enum = param.enum;
    }
    if (param.pattern !== undefined) {
      def.pattern = param.pattern;
    }
    if (param.minimum !== undefined) {
      def.minimum = param.minimum;
    }
    if (param.maximum !== undefined) {
      def.maximum = param.maximum;
    }
    parameters[param.name] = def;
  }
  return {
    id: skill?.id,
    name: skill?.name,
    description: skill?.description,
    version: skill?.version,
    skillType: skill?.skillType,
    parameters,
  };
}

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
export class McpCompiler extends Compiler<McpCompilationOutput> {
  protected readonly compilerId = "mcp-compiler";
  protected readonly compilerName = "MCP Compiler";

  private readonly config: McpCompilerConfig;

  constructor(config: Partial<McpCompilerConfig> = {}) {
    super();
    this.config = { ...DEFAULT_MCP_COMPILER_CONFIG, ...config };
  }

  /**
   * Compile an IR into MCP artifacts without throwing.
   *
   * @param input - A synthesis IR object, or the text of an `.ir.json` file
   * @returns Result with the output, or errors that include line numbers
   */
  compileIR(input: IntermediateRepresentation | string | unknown): McpCompileResult {
    let located: LocatedJson;
    try {
      located = parseJsonLocated(this.toJsonText(input));
    } catch (error) {
      if (error instanceof JsonSyntaxError) {
        const issue: McpCompileIssue = {
          code: "INVALID_JSON",
          path: "",
          lineNumber: error.line,
          message: `Line ${error.line}: the IR is not valid JSON: ${error.message}`,
        };
        return { success: false, errors: [issue], warnings: [] };
      }
      const issue: McpCompileIssue = {
        code: "INVALID_IR",
        path: "",
        lineNumber: 1,
        message: `Line 1: the IR cannot be serialized: ${error instanceof Error ? error.message : String(error)}`,
      };
      return { success: false, errors: [issue], warnings: [] };
    }

    const collector = new IssueCollector(located);
    validateIR(located.value, collector);
    if (collector.errors.length > 0) {
      return { success: false, errors: collector.errors, warnings: collector.warnings };
    }

    const ir = located.value as IntermediateRepresentation;
    const metadata: FrontmatterMetadata = {
      id: ir.id,
      name: ir.name,
      description: ir.description,
      parameters: ir.parameters,
    };
    const generated = generateMCPToolSchema(metadata);
    const tool: McpToolDefinition = {
      name: generated.name,
      description: generated.description,
      inputSchema: generated.inputSchema,
    };

    // Schema generation warnings are reported against the parameter's line.
    const schemaWarnings: SchemaWarning[] = new SchemaGenerator().generateFromMetadata(metadata).warnings;
    for (const warning of schemaWarnings) {
      const path: Path = ["parameters", warning.paramName];
      const lineNumber = located.locate(path);
      collector.warnings.push({
        code: "SCHEMA_WARNING",
        path: formatPath(path),
        lineNumber,
        message: `Line ${lineNumber}: "${formatPath(path)}": ${warning.message}`,
      });
    }

    if (!isValidSchema(tool.inputSchema)) {
      const lineNumber = located.locate(["parameters"]);
      return {
        success: false,
        errors: [
          {
            code: "SCHEMA_INVALID",
            path: "parameters",
            lineNumber,
            message: `Line ${lineNumber}: "parameters": the generated inputSchema is not valid JSON Schema`,
          },
        ],
        warnings: collector.warnings,
      };
    }

    return {
      success: true,
      output: this.buildOutput(ir, tool, collector.warnings),
      errors: [],
      warnings: collector.warnings,
    };
  }

  /**
   * Pipeline entry point used by the inherited `compile()`.
   *
   * Accepts either a synthesis IR (as produced by the artifact generator) or a
   * pipeline IR with a `skill` property. Throws a `SkillForgeError` carrying
   * the first error's line number when the IR is malformed.
   */
  protected async runCompilation(
    ir: CoreIntermediateRepresentation
  ): Promise<McpCompilationOutput> {
    const source: unknown =
      isRecord(ir) && isRecord(ir["skill"]) ? fromPipelineIR(ir) : ir;
    const result = this.compileIR(source);
    if (result.success && result.output) {
      return result.output;
    }
    const first = result.errors[0];
    const extra = result.errors.length - 1;
    const message = `Malformed IR: ${first?.message ?? "unknown error"}${
      extra > 0 ? ` (and ${extra} more error${extra === 1 ? "" : "s"})` : ""
    }`;
    throw new SkillForgeError(ErrorCode.COMPILATION_ERROR, message, {
      lineNumber: first?.lineNumber,
      details: { errors: result.errors },
    });
  }

  private toJsonText(input: unknown): string {
    if (typeof input === "string") {
      return input;
    }
    const text = JSON.stringify(input, null, 2);
    if (text === undefined) {
      throw new Error("value is not JSON-serializable");
    }
    return text;
  }

  private buildOutput(
    ir: IntermediateRepresentation,
    tool: McpToolDefinition,
    warnings: McpCompileIssue[]
  ): McpCompilationOutput {
    const dir = joinPath(this.config.outputDir, ir.id);
    const serverPath = joinPath(dir, this.config.serverFileName);
    const serverVersion = typeof ir.version === "string" && ir.version !== "" ? ir.version : "1.0.0";

    const serverEntry: McpServerEntry = {
      command: this.config.command,
      args: [serverPath],
      disabled: false,
      autoApprove: [...this.config.autoApprove],
    };
    if (this.config.env) {
      serverEntry.env = { ...this.config.env };
    }

    return {
      skillId: ir.id,
      tool,
      toolFile: {
        path: joinPath(dir, this.config.toolFileName),
        content: JSON.stringify(tool, null, 2) + "\n",
      },
      serverStub: {
        path: serverPath,
        content: generateServerStub(tool, ir.id, serverVersion),
      },
      serverName: ir.id,
      serverEntry,
      serverConfig: { mcpServers: { [ir.id]: serverEntry } },
      warnings,
    };
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

/**
 * Compile an IR (object or `.ir.json` text) to MCP artifacts.
 *
 * @param input - Synthesis IR object or its JSON text
 * @param config - Compiler configuration overrides
 */
export function compileToMcp(
  input: IntermediateRepresentation | string | unknown,
  config: Partial<McpCompilerConfig> = {}
): McpCompileResult {
  return new McpCompiler(config).compileIR(input);
}

/**
 * Build the MCP tool definition for an IR, or throw with line numbers.
 *
 * @param input - Synthesis IR object or its JSON text
 * @throws SkillForgeError when the IR is malformed
 */
export function compileMcpToolDefinition(
  input: IntermediateRepresentation | string | unknown
): McpToolDefinition {
  const result = compileToMcp(input);
  if (!result.success || !result.output) {
    const first = result.errors[0];
    throw new SkillForgeError(
      ErrorCode.COMPILATION_ERROR,
      `Malformed IR: ${first?.message ?? "unknown error"}`,
      { lineNumber: first?.lineNumber, details: { errors: result.errors } }
    );
  }
  return result.output.tool;
}

/**
 * Check a value against the MCPSkillTool schema from the design document:
 * `name` and `description` are strings and `inputSchema` is a JSON Schema object.
 */
export function isValidMcpTool(value: unknown): value is McpToolDefinition {
  if (!isRecord(value)) {
    return false;
  }
  const schema = value["inputSchema"];
  return (
    typeof value["name"] === "string" &&
    value["name"] !== "" &&
    typeof value["description"] === "string" &&
    isRecord(schema) &&
    schema["type"] === "object" &&
    isValidSchema(schema as JSONSchema)
  );
}
