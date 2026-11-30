/**
 * Tests for the MCP Compiler.
 *
 * Tests the compiler's ability to:
 * - Load the intermediate representation from the Synthesis phase
 * - Generate MCP tool definitions in valid JSON schema format
 * - Emit a stdio server stub and an mcp.json server entry
 * - Report malformed IRs with line numbers
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  McpCompiler,
  DEFAULT_MCP_COMPILER_CONFIG,
  compileToMcp,
  compileMcpToolDefinition,
  isValidMcpTool,
} from "./mcp_compiler.js";
import { JsonSyntaxError, parseJsonLocated } from "./json_locator.js";
import { parseSkill } from "../synthesis/parser.js";
import { generateArtifacts } from "../synthesis/artifact_generator.js";
import type { IntermediateRepresentation } from "../synthesis/artifact_generator.js";
import { isValidSchema } from "../synthesis/schema_generator.js";
import type { IntermediateRepresentation as CoreIntermediateRepresentation } from "../types/index.js";

// ============================================================================
// Fixtures
// ============================================================================

const SKILL_MARKDOWN = `---
id: s3-auditor
name: S3 Auditor
description: Audits S3 buckets for public access
version: "2.1.0"
skillType: cloud-infrastructure
parameters:
  bucket:
    type: string
    description: Bucket name
    required: true
  maxKeys:
    type: integer
    minimum: 1
    maximum: 1000
  mode:
    type: string
    enum:
      - fast
      - deep
---
Audit the bucket.`;

/** Produce an IR through the real Synthesis phase. */
function synthesizeIR(): IntermediateRepresentation {
  const parsed = parseSkill(SKILL_MARKDOWN);
  if (!parsed.ast) {
    throw new Error("fixture failed to parse");
  }
  const result = generateArtifacts(parsed.ast);
  if (!result.ir) {
    throw new Error("fixture failed to generate IR");
  }
  return result.ir;
}

function minimalIR(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "min-skill",
    name: "Min Skill",
    description: "Minimal",
    version: "1.0.0",
    parameters: {},
    ...overrides,
  };
}

// ============================================================================
// Tool definition generation
// ============================================================================

test("compileToMcp - should compile a Synthesis-phase IR to an MCP tool definition", () => {
  const result = compileToMcp(synthesizeIR());

  assert.ok(result.success, JSON.stringify(result.errors));
  const tool = result.output!.tool;
  assert.is(tool.name, "s3-auditor");
  assert.is(tool.description, "Audits S3 buckets for public access");
  assert.is(tool.inputSchema.type, "object");
  assert.is(tool.inputSchema.$schema, "https://json-schema.org/draft-07/schema#");
  assert.equal(tool.inputSchema.required, ["bucket"]);
  assert.is(tool.inputSchema.properties?.["bucket"]?.type, "string");
  assert.is(tool.inputSchema.properties?.["maxKeys"]?.maximum, 1000);
  assert.equal(tool.inputSchema.properties?.["mode"]?.enum, ["fast", "deep"]);
  assert.ok(isValidSchema(tool.inputSchema));
  assert.ok(isValidMcpTool(tool));
});

test("compileToMcp - should accept the IR JSON text written by the artifact generator", () => {
  const parsed = parseSkill(SKILL_MARKDOWN);
  const generated = generateArtifacts(parsed.ast!);
  const irFile = generated.artifacts.find((a) => a.runtime === "ir");
  assert.ok(irFile, "IR artifact should exist");

  const result = compileToMcp(irFile!.content);
  assert.ok(result.success, JSON.stringify(result.errors));
  assert.is(result.output!.tool.name, "s3-auditor");
});

test("compileToMcp - should produce a tool whose JSON round-trips unchanged", () => {
  const result = compileToMcp(synthesizeIR());
  const tool = result.output!.tool;
  assert.equal(JSON.parse(result.output!.toolFile.content), tool);
  assert.equal(JSON.parse(JSON.stringify(tool)), tool);
});

test("compileToMcp - should handle an IR without parameters", () => {
  const result = compileToMcp(minimalIR());
  assert.ok(result.success);
  assert.equal(result.output!.tool.inputSchema.properties, {});
  assert.is(result.output!.tool.inputSchema.required, undefined);
});

test("compileMcpToolDefinition - should return the tool or throw with a line number", () => {
  const tool = compileMcpToolDefinition(minimalIR());
  assert.is(tool.name, "min-skill");

  try {
    compileMcpToolDefinition(minimalIR({ description: "" }));
    assert.unreachable("should have thrown");
  } catch (error) {
    assert.match((error as Error).message, /Line \d+/);
    assert.type((error as { lineNumber?: number }).lineNumber, "number");
  }
});

test("isValidMcpTool - should reject objects that do not match MCPSkillTool", () => {
  assert.is(isValidMcpTool(null), false);
  assert.is(isValidMcpTool({ name: "x", description: "y" }), false);
  assert.is(isValidMcpTool({ name: "x", description: "y", inputSchema: { type: "string" } }), false);
  assert.is(isValidMcpTool({ name: 1, description: "y", inputSchema: { type: "object" } }), false);
  assert.is(isValidMcpTool({ name: "x", description: "y", inputSchema: { type: "object" } }), true);
});

test("compileToMcp - should report schema generator warnings for untyped parameters", () => {
  const result = compileToMcp(
    minimalIR({ parameters: { loose: { name: "loose", type: "" }, odd: { name: "odd", type: "frobnicate" } } })
  );
  assert.ok(result.success);
  const codes = result.warnings.map((w) => w.code).sort();
  assert.ok(codes.includes("MISSING_PARAMETER_TYPE"));
  assert.ok(codes.includes("SCHEMA_WARNING"));
  assert.ok(result.warnings.every((w) => w.lineNumber > 1));
});

// ============================================================================
// Server stub and mcp.json entry
// ============================================================================

test("compileToMcp - should emit a server entry for .kiro/settings/mcp.json", () => {
  const result = compileToMcp(synthesizeIR(), { outputDir: "./out/mcp/", autoApprove: ["s3-auditor"] });
  const output = result.output!;

  assert.is(output.serverName, "s3-auditor");
  assert.is(output.serverStub.path, "./out/mcp/s3-auditor/server.mjs");
  assert.equal(output.serverEntry, {
    command: "node",
    args: ["./out/mcp/s3-auditor/server.mjs"],
    disabled: false,
    autoApprove: ["s3-auditor"],
  });
  assert.equal(output.serverConfig, { mcpServers: { "s3-auditor": output.serverEntry } });
  assert.is(output.toolFile.path, "./out/mcp/s3-auditor/tool.json");
});

test("compileToMcp - should include env in the server entry only when configured", () => {
  const without = compileToMcp(minimalIR()).output!;
  assert.is("env" in without.serverEntry, false);

  const withEnv = compileToMcp(minimalIR(), { env: { REGION: "us-east-1" } }).output!;
  assert.equal(withEnv.serverEntry.env, { REGION: "us-east-1" });
});

test("compileToMcp - should embed the tool definition in the server stub", () => {
  const result = compileToMcp(synthesizeIR());
  const stub = result.output!.serverStub.content;
  assert.ok(stub.startsWith("#!/usr/bin/env node"));
  assert.ok(stub.includes('"name": "s3-auditor"'));
  assert.ok(stub.includes("handleToolCall"));
});

test("compileToMcp - should keep hostile text in descriptions out of executable stub code", () => {
  const description = 'x */ ; process.exit(9); /* `${1+1}` \u2028 "quoted"';
  const result = compileToMcp(minimalIR({ description }));
  assert.ok(result.success);
  // The description only appears inside the JSON literal, so it parses back unchanged.
  const match = /const TOOL = (\{[\s\S]*?\n\});\n/.exec(result.output!.serverStub.content);
  assert.ok(match);
  assert.is(JSON.parse(match![1]!).description, description);
});

test("server stub - should answer initialize, tools/list and tools/call over stdio", async () => {
  const result = compileToMcp(synthesizeIR());
  const dir = await mkdtemp(join(tmpdir(), "skillforge-mcp-"));
  try {
    const file = join(dir, "server.mjs");
    await writeFile(file, result.output!.serverStub.content, "utf8");

    const requests = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "s3-auditor", arguments: {} } },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "s3-auditor", arguments: { bucket: "b" } } },
      { jsonrpc: "2.0", id: 5, method: "nope" },
    ];
    const responses = await new Promise<Array<Record<string, any>>>((resolve, reject) => {
      const child = spawn(process.execPath, [file], { stdio: ["pipe", "pipe", "pipe"] });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error("server stub timed out"));
      }, 10000);
      child.stdout.on("data", (chunk) => (out += chunk));
      child.stderr.on("data", (chunk) => (err += chunk));
      child.on("close", () => {
        clearTimeout(timer);
        if (err) {
          reject(new Error(err));
          return;
        }
        resolve(out.trim().split("\n").map((line) => JSON.parse(line)));
      });
      child.stdin.end(requests.map((r) => JSON.stringify(r)).join("\n") + "\n");
    });

    const byId = new Map(responses.map((r) => [r["id"], r]));
    assert.is(responses.length, 5, "the notification gets no response");
    assert.is(byId.get(1)!["result"].serverInfo.name, "s3-auditor");
    assert.equal(byId.get(1)!["result"].capabilities, { tools: {} });
    assert.equal(byId.get(2)!["result"].tools, [result.output!.tool]);
    assert.is(byId.get(3)!["error"].code, -32602);
    assert.match(byId.get(3)!["error"].message, /bucket/);
    assert.is(byId.get(4)!["result"].isError, true);
    assert.is(byId.get(5)!["error"].code, -32601);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ============================================================================
// Malformed IR (Requirement 5.5)
// ============================================================================

test("compileToMcp - should report the line of an invalid field in IR JSON text", () => {
  const text = [
    "{",
    '  "id": "bad-skill",', // 2
    '  "name": "Bad",', // 3
    '  "description": 42,', // 4
    '  "parameters": {', // 5
    '    "count": {', // 6
    '      "name": "count",', // 7
    '      "type": 7', // 8
    "    }",
    "  }",
    "}",
  ].join("\n");

  const result = compileToMcp(text);
  assert.is(result.success, false);
  assert.is(result.output, undefined);

  const description = result.errors.find((e) => e.path === "description")!;
  assert.is(description.lineNumber, 4);
  assert.is(description.code, "INVALID_TYPE");
  assert.match(description.message, /^Line 4: "description": expected a string but found number/);

  const type = result.errors.find((e) => e.path === "parameters.count.type")!;
  assert.is(type.lineNumber, 8);
});

test("compileToMcp - should point a missing field at the root line", () => {
  const result = compileToMcp('{\n  "name": "n",\n  "description": "d",\n  "parameters": {}\n}');
  const issue = result.errors.find((e) => e.path === "id")!;
  assert.is(issue.code, "MISSING_FIELD");
  assert.is(issue.lineNumber, 1);
});

test("compileToMcp - should give line numbers for IR objects using the canonical JSON form", () => {
  const result = compileToMcp(minimalIR({ parameters: { p: { name: "p", type: "string", pattern: "(" } } }));
  assert.is(result.success, false);
  const issue = result.errors[0]!;
  assert.is(issue.path, "parameters.p.pattern");
  // Canonical form: line 1 "{", 2 id, 3 name, 4 description, 5 version, 6 parameters, 7 p, 8 name, 9 type, 10 pattern
  assert.is(issue.lineNumber, 10);
});

test("compileToMcp - should report invalid JSON with line and column", () => {
  const result = compileToMcp('{\n  "id": "x",\n  "name": \n}');
  assert.is(result.success, false);
  assert.is(result.errors[0]!.code, "INVALID_JSON");
  assert.is(result.errors[0]!.lineNumber, 4);
  assert.match(result.errors[0]!.message, /not valid JSON/);
});

test("compileToMcp - should reject non-object IRs and unserializable values", () => {
  assert.is(compileToMcp("[1, 2]").errors[0]!.code, "INVALID_IR");
  assert.is(compileToMcp(null).errors[0]!.code, "INVALID_IR");
  assert.is(compileToMcp(undefined).success, false);
  const circular: Record<string, unknown> = {};
  circular["self"] = circular;
  assert.is(compileToMcp(circular).errors[0]!.code, "INVALID_IR");
});

test("compileToMcp - should reject ids that are not valid MCP tool names", () => {
  for (const id of ["has space", "semi;colon", "a/b", "x".repeat(129)]) {
    const result = compileToMcp(minimalIR({ id }));
    assert.is(result.success, false, `id ${JSON.stringify(id.slice(0, 20))} should be rejected`);
    assert.is(result.errors[0]!.path, "id");
  }
});

test("compileToMcp - should collect every parameter error, not only the first", () => {
  const result = compileToMcp(
    minimalIR({
      parameters: {
        a: { name: "a", type: "integer", minimum: 5, maximum: 1 },
        b: "string",
        c: { name: "c", type: "string", enum: ["ok", 3], required: "yes" },
        d: { name: "d", type: "number", minimum: "low" },
      },
    })
  );
  const paths = result.errors.map((e) => e.path).sort();
  assert.equal(paths, [
    "parameters.a.minimum",
    "parameters.b",
    "parameters.c.enum.1",
    "parameters.c.required",
    "parameters.d.minimum",
  ]);
  assert.ok(result.errors.every((e) => e.lineNumber > 1 && e.message.startsWith(`Line ${e.lineNumber}:`)));
});

// ============================================================================
// Base Compiler integration
// ============================================================================

test("McpCompiler.compile - should return a CompilationResult for a pipeline IR", async () => {
  const pipelineIR: CoreIntermediateRepresentation = {
    version: "1.0.0",
    createdAt: "2025-01-01T00:00:00.000Z",
    skill: {
      id: "pipeline-skill",
      name: "Pipeline Skill",
      description: "From the pipeline",
      version: "1.0.0",
      skillType: "api-client",
      parameters: [
        { name: "url", type: "string", required: true, description: "Target URL", pattern: "^https://" },
        { name: "retries", type: "integer", required: false, description: "Retries", defaultValue: 3, minimum: 0 },
      ],
    },
  };

  const result = await new McpCompiler().compile(pipelineIR);
  assert.ok(result.success, JSON.stringify(result.error));
  const schema = result.output!.tool.inputSchema;
  assert.equal(schema.required, ["url"]);
  assert.is(schema.properties?.["url"]?.pattern, "^https://");
  assert.is(schema.properties?.["retries"]?.default, 3);
});

test("McpCompiler.compile - should accept a synthesis IR through the base class", async () => {
  const result = await new McpCompiler().compile(synthesizeIR() as unknown as CoreIntermediateRepresentation);
  assert.ok(result.success, JSON.stringify(result.error));
  assert.is(result.output!.tool.name, "s3-auditor");
});

test("McpCompiler.compile - should surface the first error's line number on failure", async () => {
  const bad = minimalIR({ description: "" }) as unknown as CoreIntermediateRepresentation;
  const result = await new McpCompiler().compile(bad);
  assert.is(result.success, false);
  assert.is(result.error!.code, "COMPILATION_ERROR");
  assert.match(result.error!.message, /Malformed IR: Line 4: "description"/);
  assert.is(result.error!.lineNumber, 4);
});

test("McpCompiler.compile - should say how many further errors there are", async () => {
  const bad = { parameters: 5 } as unknown as CoreIntermediateRepresentation;
  const result = await new McpCompiler().compile(bad);
  assert.is(result.success, false);
  assert.match(result.error!.message, /\(and \d+ more errors?\)/);
});

test("DEFAULT_MCP_COMPILER_CONFIG - should launch servers with node", () => {
  assert.is(DEFAULT_MCP_COMPILER_CONFIG.command, "node");
  assert.is(DEFAULT_MCP_COMPILER_CONFIG.serverFileName, "server.mjs");
});

// ============================================================================
// JSON locator
// ============================================================================

test("parseJsonLocated - should parse values identically to JSON.parse", () => {
  const text = '{"a": [1, 2.5e1, -3], "b": {"c": null, "d": "x\\ny\\u00e9"}, "e": true, "f": false}';
  assert.equal(parseJsonLocated(text).value, JSON.parse(text));
});

test("parseJsonLocated - should locate keys, array items and fall back to ancestors", () => {
  const located = parseJsonLocated('{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": 1\n  }\n}');
  assert.is(located.locate([]), 1);
  assert.is(located.locate(["a"]), 2);
  assert.is(located.locate(["a", 1]), 4);
  assert.is(located.locate(["b", "c"]), 7);
  assert.is(located.locate(["b", "missing"]), 6);
});

test("parseJsonLocated - should not let __proto__ keys pollute prototypes", () => {
  const value = parseJsonLocated('{"__proto__": {"polluted": true}}').value as Record<string, unknown>;
  assert.is(({} as Record<string, unknown>)["polluted"], undefined);
  assert.equal(Object.keys(value), ["__proto__"]);
});

test("parseJsonLocated - should reject malformed input with a line number", () => {
  for (const text of ["", "{", '{"a" 1}', "[1,]", '{"a": tru}', '"abc', "1 2", "01"]) {
    try {
      parseJsonLocated(text);
      assert.unreachable(`should reject ${JSON.stringify(text)}`);
    } catch (error) {
      assert.instance(error, JsonSyntaxError);
      assert.ok((error as JsonSyntaxError).line >= 1);
    }
  }
  assert.is(
    (() => {
      try {
        parseJsonLocated("[".repeat(500));
      } catch (error) {
        return (error as Error).message;
      }
      return "";
    })().includes("Nesting deeper"),
    true
  );
});

// ============================================================================
// Property-based tests
// ============================================================================

const paramTypes = ["string", "integer", "number", "boolean", "array", "object", "string[]", "email"];

const parametersArb = fc
  .uniqueArray(fc.stringMatching(/^[a-z][a-zA-Z0-9_]{0,10}$/), { maxLength: 8 })
  .chain((names) =>
    fc
      .array(
        fc.record({
          type: fc.constantFrom(...paramTypes),
          required: fc.boolean(),
          description: fc.string({ maxLength: 30 }),
        }),
        { minLength: names.length, maxLength: names.length }
      )
      .map((defs) =>
        Object.fromEntries(names.map((name, i) => [name, { name, ...defs[i]! }]))
      )
  );

test("property - any well-formed IR compiles to a valid MCPSkillTool whose schema covers its parameters", () => {
  fc.assert(
    fc.property(
      fc.stringMatching(/^[a-z][a-z0-9_-]{0,30}$/),
      fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim() !== ""),
      parametersArb,
      (id, description, parameters) => {
        const result = compileToMcp(minimalIR({ id, description, parameters }));
        if (!result.success || !result.output) {
          return false;
        }
        const { tool } = result.output;
        const names = Object.keys(parameters);
        const required = names.filter((n) => (parameters as Record<string, { required: boolean }>)[n]!.required);
        return (
          isValidMcpTool(tool) &&
          tool.name === id &&
          tool.description === description &&
          JSON.stringify(Object.keys(tool.inputSchema.properties ?? {})) === JSON.stringify(names) &&
          JSON.stringify(tool.inputSchema.required ?? []) === JSON.stringify(required) &&
          JSON.stringify(JSON.parse(JSON.stringify(tool))) === JSON.stringify(tool)
        );
      }
    ),
    { numRuns: 100 }
  );
});

test("property - an IR with a non-string description is always rejected with a positive line number", () => {
  fc.assert(
    fc.property(
      fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), fc.array(fc.integer())),
      (description) => {
        const result = compileToMcp(minimalIR({ description }));
        const issue = result.errors.find((e) => e.path === "description");
        return !result.success && issue !== undefined && issue.lineNumber >= 1;
      }
    ),
    { numRuns: 100 }
  );
});

test.run();
