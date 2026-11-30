/**
 * Tests for the runtime validator.
 *
 * Covers Python and TypeScript source checks, JSON artifact checks (IR, MCP tool
 * definitions, hook definitions, JSON Schema) and the cross-runtime artifact check.
 *
 * Validates: Requirements 5.4, 5.6
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { RuntimeValidator, RuntimeValidationCode as Code, checkJsonArtifact, checkPythonSource, checkTypeScriptSource, createRuntimeValidator, detectArtifactKind, validateRuntimeArtifacts, } from "./runtime_validator.js";
import { generateArtifacts } from "../synthesis/artifact_generator.js";
import { parseSkill } from "../synthesis/parser.js";
// ============================================================================
// Fixtures
// ============================================================================
const VALID_PYTHON = `"""Skill module."""
from typing import Any, Dict


def execute(params: Dict[str, Any]) -> Dict[str, Any]:
    """Run the skill (it's fine: def execute() in a docstring)."""
    values = {"a": [1, 2, 3], 'b': (4, 5)}
    if params:
        return {"ok": True, "values": values}
    return {"ok": False}
`;
const VALID_TS = `export interface Input { name: string }

export async function execute(params: Input): Promise<{ ok: boolean }> {
  const pattern = /[}\\])]+/g;
  const label = \`hello \${params.name} \${\`nested \${1 + 1}\`}\`;
  const half = 4 / 2; // a comment with { unbalanced
  /* block { comment */
  return { ok: pattern.test(label) && half > 0 };
}
`;
function codes(problems) {
    return problems.map((p) => p.code);
}
function lineOf(problems, code) {
    return problems.find((p) => p.code === code)?.lineNumber;
}
// ============================================================================
// Kind detection
// ============================================================================
test("detectArtifactKind maps paths to kinds", () => {
    assert.is(detectArtifactKind("out/skill.py"), "python");
    assert.is(detectArtifactKind("out/skill.ts"), "typescript");
    assert.is(detectArtifactKind("out/skill.ir.json"), "ir");
    assert.is(detectArtifactKind("out/mcp-tool.json"), "mcp-tool");
    assert.is(detectArtifactKind(".kiro/hooks/my-skill.json"), "hook");
    assert.is(detectArtifactKind("out/input.schema.json"), "json-schema");
    assert.is(detectArtifactKind("out/data.json"), "json");
    assert.is(detectArtifactKind("out/README.md"), undefined);
});
// ============================================================================
// Python
// ============================================================================
test("python: valid source passes", () => {
    const result = checkPythonSource(VALID_PYTHON);
    assert.equal(result.errors, []);
});
test("python: ignores brackets, quotes and defs inside strings and comments", () => {
    const source = `def execute(p):
    # an unbalanced ( in a comment and a "quote
    text = "closing ) and 'single' inside"
    return text
`;
    assert.equal(checkPythonSource(source).errors, []);
});
test("python: missing def execute is reported", () => {
    const result = checkPythonSource('"""def execute(x): doc only"""\nx = 1\n');
    assert.equal(codes(result.errors), [Code.MISSING_EXECUTE]);
});
test("python: unterminated string reports the opening line", () => {
    const result = checkPythonSource('def execute(p):\n    x = "oops\n    return x\n');
    assert.is(lineOf(result.errors, Code.UNTERMINATED_STRING), 2);
});
test("python: unterminated triple-quoted string reports the opening line", () => {
    const result = checkPythonSource('def execute(p):\n    """never closed\n    return 1\n');
    assert.is(lineOf(result.errors, Code.UNTERMINATED_STRING), 2);
});
test("python: unclosed bracket reports the opening line", () => {
    const result = checkPythonSource("def execute(p):\n    x = [1, 2\n    return x\n");
    assert.is(lineOf(result.errors, Code.UNBALANCED_BRACKET), 2);
});
test("python: mismatched and unexpected closing brackets", () => {
    const mismatch = checkPythonSource("def execute(p):\n    return (1, 2]\n");
    assert.is(lineOf(mismatch.errors, Code.UNBALANCED_BRACKET), 2);
    const stray = checkPythonSource("def execute(p):\n    return 1)\n");
    assert.is(lineOf(stray.errors, Code.UNBALANCED_BRACKET), 2);
});
test("python: tab and space mixed in one indent is reported", () => {
    const result = checkPythonSource("def execute(p):\n \tx = 1\n    return x\n");
    assert.is(lineOf(result.errors, Code.MIXED_INDENTATION), 2);
});
test("python: tab-indented and space-indented lines in one file are reported", () => {
    const result = checkPythonSource("def execute(p):\n    x = 1\n\treturn x\n");
    assert.is(lineOf(result.errors, Code.INCONSISTENT_INDENTATION), 3);
});
test("python: continuation lines inside brackets are not indentation errors", () => {
    const source = "def execute(p):\n    x = foo(\n\t1,\n  2)\n    return x\n";
    assert.equal(codes(checkPythonSource(source).errors), []);
});
test("python: block header without an indented body is reported", () => {
    const result = checkPythonSource("def execute(p):\nreturn 1\n");
    assert.is(lineOf(result.errors, Code.MISSING_INDENTED_BLOCK), 1);
    const atEnd = checkPythonSource("def execute(p):\n    if p:\n");
    assert.is(lineOf(atEnd.errors, Code.MISSING_INDENTED_BLOCK), 2);
});
test("python: merge conflict markers and empty input are errors", () => {
    const conflict = checkPythonSource("def execute(p):\n<<<<<<< HEAD\n    return 1\n");
    assert.is(lineOf(conflict.errors, Code.MERGE_CONFLICT_MARKER), 2);
    assert.equal(codes(checkPythonSource("  \n").errors), [Code.EMPTY_ARTIFACT]);
});
test("python: handles CRLF line endings", () => {
    const result = checkPythonSource(VALID_PYTHON.replace(/\n/g, "\r\n"));
    assert.equal(result.errors, []);
});
// ============================================================================
// TypeScript
// ============================================================================
test("typescript: valid source passes", () => {
    assert.equal(checkTypeScriptSource(VALID_TS).errors, []);
});
test("typescript: export forms for execute are accepted", () => {
    for (const source of [
        "export function execute() {}",
        "export const execute = async () => 1;",
        "function run() {}\nexport { run as execute };",
        "const execute = () => 1;\nexport { other, execute };",
    ]) {
        assert.equal(checkTypeScriptSource(source).errors, [], source);
    }
});
test("typescript: missing execute export is reported", () => {
    const missing = checkTypeScriptSource("export function run() {}\n");
    assert.equal(codes(missing.errors), [Code.MISSING_EXECUTE]);
    const notExported = checkTypeScriptSource("\nfunction execute() {}\n");
    assert.equal(codes(notExported.errors), [Code.EXECUTE_NOT_EXPORTED]);
    assert.is(notExported.errors[0]?.lineNumber, 2);
    const commented = checkTypeScriptSource("// export function execute() {}\nexport const x = 1;\n");
    assert.equal(codes(commented.errors), [Code.MISSING_EXECUTE]);
});
test("typescript: unclosed brace reports the opening line", () => {
    const result = checkTypeScriptSource("export function execute() {\n  if (true) {\n    return 1;\n}\n");
    assert.is(lineOf(result.errors, Code.UNBALANCED_BRACKET), 1);
});
test("typescript: mismatched and unexpected closing brackets", () => {
    const mismatch = checkTypeScriptSource("export function execute() {\n  return [1, 2);\n}\n");
    assert.is(lineOf(mismatch.errors, Code.UNBALANCED_BRACKET), 2);
    const stray = checkTypeScriptSource("export function execute() {}\n}\n");
    assert.is(lineOf(stray.errors, Code.UNBALANCED_BRACKET), 2);
});
test("typescript: unterminated string, template and comment", () => {
    const str = checkTypeScriptSource("export function execute() {\n  const a = 'oops;\n  return a;\n}\n");
    assert.is(lineOf(str.errors, Code.UNTERMINATED_STRING), 2);
    const tpl = checkTypeScriptSource("export function execute() {\n  return `abc;\n}\n");
    assert.is(lineOf(tpl.errors, Code.UNTERMINATED_TEMPLATE), 2);
    const comment = checkTypeScriptSource("export function execute() {}\n/* never closed\n");
    assert.is(lineOf(comment.errors, Code.UNTERMINATED_COMMENT), 2);
});
test("typescript: braces in strings, templates, regexes and comments do not count", () => {
    const source = `export function execute() {
  const a = "}";
  const b = '{';
  const c = \`\${a}{\`;
  const d = /\\{/;
  // }
  return [a, b, c, d];
}
`;
    assert.equal(checkTypeScriptSource(source).errors, []);
});
test("typescript: conflict markers and unrendered placeholders", () => {
    const conflict = checkTypeScriptSource("export function execute() {}\n<<<<<<< HEAD\n");
    assert.is(lineOf(conflict.errors, Code.MERGE_CONFLICT_MARKER), 2);
    const placeholder = checkTypeScriptSource("export function execute() {\n  return {{ skillName }};\n}\n");
    assert.is(lineOf(placeholder.warnings, Code.UNRESOLVED_PLACEHOLDER), 2);
});
// ============================================================================
// JSON artifacts
// ============================================================================
const VALID_IR = JSON.stringify({
    id: "demo",
    name: "Demo",
    description: "A demo skill",
    skillType: "cloud-infrastructure",
    version: "1.0.0",
    parameters: {},
}, null, 2);
test("json: unparseable JSON reports the line of the syntax error", () => {
    const result = checkJsonArtifact('{\n  "a": 1,\n  "b": \n}', "json");
    assert.equal(codes(result.errors), [Code.INVALID_JSON]);
    assert.is(result.errors[0]?.lineNumber, 4);
});
test("json: empty content is an error", () => {
    assert.equal(codes(checkJsonArtifact("", "ir").errors), [Code.EMPTY_ARTIFACT]);
});
test("ir: valid synthesis and pipeline shapes pass", () => {
    assert.equal(checkJsonArtifact(VALID_IR, "ir").errors, []);
    const pipeline = JSON.stringify({
        version: "1.0",
        createdAt: "2025-01-01T00:00:00Z",
        skill: { id: "x", name: "X" },
    });
    assert.equal(checkJsonArtifact(pipeline, "ir").errors, []);
});
test("ir: missing keys are reported by name", () => {
    const result = checkJsonArtifact('{\n  "id": "demo",\n  "name": "Demo"\n}', "ir");
    const messages = result.errors.map((e) => e.message).join("\n");
    for (const key of ["description", "skillType", "version", "parameters"]) {
        assert.ok(messages.includes(`"${key}"`), `expected missing ${key}`);
    }
    assert.ok(result.errors.every((e) => e.code === Code.MISSING_REQUIRED_KEY));
});
test("ir: wrong key type reports the line of the value", () => {
    const bad = VALID_IR.replace('"parameters": {}', '"parameters": []');
    const result = checkJsonArtifact(bad, "ir");
    assert.equal(codes(result.errors), [Code.INVALID_KEY_TYPE]);
    assert.is(result.errors[0]?.lineNumber, 7);
});
test("mcp-tool: valid single tool, array and tools wrapper pass", () => {
    const tool = {
        name: "run_skill",
        description: "Runs the skill",
        inputSchema: { type: "object", properties: { x: { type: "string" } }, required: ["x"] },
    };
    assert.equal(checkJsonArtifact(JSON.stringify(tool), "mcp-tool").errors, []);
    assert.equal(checkJsonArtifact(JSON.stringify([tool, tool]), "mcp-tool").errors, []);
    assert.equal(checkJsonArtifact(JSON.stringify({ tools: [tool] }), "mcp-tool").errors, []);
});
test("mcp-tool: missing name and inputSchema, bad schema type", () => {
    const missing = checkJsonArtifact('{\n  "description": "d"\n}', "mcp-tool");
    assert.equal(codes(missing.errors), [Code.MISSING_REQUIRED_KEY, Code.MISSING_REQUIRED_KEY]);
    const badType = checkJsonArtifact('{\n  "name": "t",\n  "description": "d",\n  "inputSchema": {\n    "type": "array"\n  }\n}', "mcp-tool");
    assert.equal(codes(badType.errors), [Code.INVALID_KEY_VALUE]);
    assert.is(badType.errors[0]?.lineNumber, 5);
});
test("mcp-tool: errors in the second tool carry its line and key path", () => {
    const text = `[
  { "name": "a", "description": "d", "inputSchema": { "type": "object" } },
  { "name": "b", "description": "d" }
]`;
    const result = checkJsonArtifact(text, "mcp-tool");
    assert.equal(codes(result.errors), [Code.MISSING_REQUIRED_KEY]);
    assert.is(result.errors[0]?.lineNumber, 3);
    assert.ok(result.errors[0]?.message.includes("[1]"));
});
test("hook: valid definition passes", () => {
    const hooks = {
        version: "v1",
        hooks: [
            { name: "a", trigger: "PreToolUse", matcher: "write.*", timeout: 30, action: { type: "command", command: "echo hi" } },
            { name: "b", trigger: "Stop", action: { type: "agent", prompt: "Summarize" } },
        ],
    };
    assert.equal(checkJsonArtifact(JSON.stringify(hooks), "hook").errors, []);
});
test("hook: bad version, trigger, action and matcher are reported with lines", () => {
    const text = `{
  "version": "v2",
  "hooks": [
    {
      "name": "a",
      "trigger": "OnSomething",
      "matcher": "(",
      "timeout": -1,
      "action": { "type": "shell" }
    },
    {
      "name": "b",
      "trigger": "Stop",
      "action": { "type": "command" }
    }
  ]
}`;
    const result = checkJsonArtifact(text, "hook");
    const byKey = new Map(result.errors.map((e) => [e.keyPath, e]));
    assert.is(byKey.get("version")?.lineNumber, 2);
    assert.is(byKey.get("hooks[0].trigger")?.lineNumber, 6);
    assert.is(byKey.get("hooks[0].matcher")?.lineNumber, 7);
    assert.is(byKey.get("hooks[0].timeout")?.lineNumber, 8);
    assert.is(byKey.get("hooks[0].action.type")?.lineNumber, 9);
    assert.is(byKey.get("hooks[1].action")?.code, Code.MISSING_REQUIRED_KEY);
});
test("hook: missing hooks array is reported", () => {
    const result = checkJsonArtifact('{ "version": "v1" }', "hook");
    assert.equal(codes(result.errors), [Code.MISSING_REQUIRED_KEY]);
});
test("json-schema: valid schema passes, bad type and required are reported", () => {
    const good = {
        $schema: "http://json-schema.org/draft-07/schema#",
        type: "object",
        properties: { a: { type: "string" }, b: { type: ["integer", "null"] } },
        required: ["a"],
    };
    assert.equal(checkJsonArtifact(JSON.stringify(good), "json-schema").errors, []);
    const bad = checkJsonArtifact('{\n  "type": "object",\n  "properties": {\n    "a": { "type": "strng" }\n  },\n  "required": "a"\n}', "json-schema");
    assert.equal(codes(bad.errors), [Code.INVALID_KEY_TYPE, Code.INVALID_KEY_VALUE]);
    const typeError = bad.errors.find((e) => e.code === Code.INVALID_KEY_VALUE);
    assert.is(typeError?.lineNumber, 4);
});
test("json-schema: object without any schema keyword gets a warning", () => {
    const result = checkJsonArtifact('{ "foo": 1 }', "json-schema");
    assert.equal(result.errors, []);
    assert.equal(codes(result.warnings), [Code.UNKNOWN_SCHEMA_SHAPE]);
});
// ============================================================================
// RuntimeValidator (base class integration and cross-runtime check)
// ============================================================================
test("RuntimeValidator extends the base Validator and returns a base result", async () => {
    const validator = createRuntimeValidator();
    assert.instance(validator, RuntimeValidator);
    const result = await validator.validate({
        artifacts: [{ path: "out/skill.py", content: VALID_PYTHON }],
    });
    assert.is(result.valid, true);
    assert.is(await validator.isValid({ artifacts: [{ path: "out/skill.py", content: "x = (" }] }), false);
});
test("RuntimeValidator reports field, line number and kind per error", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [
            { path: "out/skill.py", content: "def execute(p):\n    x = [1\n" },
            { path: "out/skill.ts", content: VALID_TS },
        ],
    });
    assert.is(report.valid, false);
    assert.is(report.artifacts.length, 2);
    assert.is(report.artifacts[0]?.valid, false);
    assert.is(report.artifacts[1]?.valid, true);
    const error = report.errors[0];
    assert.is(error?.field, "out/skill.py");
    assert.is(error?.lineNumber, 2);
    assert.equal((error?.details).kind, "python");
});
test("RuntimeValidator: explicit kind overrides the path", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [{ path: "out/skill.txt", content: VALID_PYTHON, kind: "python" }],
    });
    assert.is(report.valid, true);
    assert.is(report.artifacts[0]?.kind, "python");
});
test("RuntimeValidator: unsupported file types produce a warning only", () => {
    const report = validateRuntimeArtifacts({ artifacts: [{ path: "README.md", content: "# hi" }] });
    assert.is(report.valid, true);
    assert.equal(report.warnings.map((w) => w.code), [Code.UNSUPPORTED_ARTIFACT]);
});
test("RuntimeValidator: malformed input is an error, not an exception", () => {
    const report = validateRuntimeArtifacts({});
    assert.is(report.valid, false);
    assert.is(report.errors[0]?.code, Code.INVALID_INPUT);
    const badArtifact = validateRuntimeArtifacts({ artifacts: [{ path: 1 }] });
    assert.is(badArtifact.valid, false);
});
test("cross-runtime: all listed runtimes present passes", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [
            { path: "out/skill.py", content: VALID_PYTHON },
            { path: "out/skill.ts", content: VALID_TS },
        ],
        crossRuntime: { enabled: true, targets: ["python", "typescript"] },
    });
    assert.is(report.valid, true);
    assert.equal(report.missingRuntimes, []);
});
test("cross-runtime: missing runtime artifact is reported (Requirement 5.6)", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [{ path: "out/skill.py", content: VALID_PYTHON }],
        crossRuntime: { enabled: true, targets: ["python", "typescript"] },
    });
    assert.is(report.valid, false);
    assert.equal(report.missingRuntimes, ["typescript"]);
    assert.is(report.errors[0]?.code, Code.MISSING_RUNTIME_ARTIFACT);
    assert.is(report.errors[0]?.field, "typescript");
});
test("cross-runtime: accepts the synthesis `runtimes` spelling and de-duplicates", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [],
        crossRuntime: { enabled: true, targets: ["python"], runtimes: ["python", "typescript"] },
    });
    assert.equal(report.missingRuntimes, ["python", "typescript"]);
});
test("cross-runtime: an empty artifact does not count as present", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [{ path: "out/skill.py", content: "" }],
        crossRuntime: { enabled: true, targets: ["python"] },
    });
    assert.equal(report.missingRuntimes, ["python"]);
});
test("cross-runtime: disabled config is ignored, unknown runtime and empty targets are flagged", () => {
    const disabled = validateRuntimeArtifacts({
        artifacts: [],
        crossRuntime: { enabled: false, targets: ["python"] },
    });
    assert.is(disabled.valid, true);
    const unknown = validateRuntimeArtifacts({
        artifacts: [],
        crossRuntime: { enabled: true, targets: ["ruby"] },
    });
    assert.is(unknown.errors[0]?.code, Code.UNKNOWN_RUNTIME);
    const empty = validateRuntimeArtifacts({ artifacts: [], crossRuntime: { enabled: true, targets: [] } });
    assert.is(empty.valid, true);
    assert.equal(empty.warnings.map((w) => w.code), [Code.NO_RUNTIME_TARGETS]);
});
test("helper modules need no execute and do not satisfy cross-runtime coverage", () => {
    const helpers = [
        { path: "out/skill_types.py", content: "class Params:\n    pass\n" },
        { path: "out/skill_types.ts", content: "export interface Params { a: string }\n" },
    ];
    assert.is(validateRuntimeArtifacts({ artifacts: helpers }).valid, true);
    const report = validateRuntimeArtifacts({
        artifacts: helpers,
        crossRuntime: { enabled: true, targets: ["python", "typescript"] },
    });
    assert.equal(report.missingRuntimes, ["python", "typescript"]);
});
test("entryPoint overrides the helper-module default", () => {
    const report = validateRuntimeArtifacts({
        artifacts: [{ path: "out/skill_types.py", content: "x = 1\n", entryPoint: true }],
    });
    assert.is(report.errors[0]?.code, Code.MISSING_EXECUTE);
});
// ============================================================================
// Real generator output
// ============================================================================
test("artifacts produced by the synthesis ArtifactGenerator validate cleanly", () => {
    const parsed = parseSkill(`---
id: runtime-check
name: Runtime Check
description: Skill used to check generated artifacts
parameters:
  region:
    type: string
---
Body text.`);
    assert.ok(parsed.ast, "skill should parse");
    const generated = generateArtifacts(parsed.ast);
    assert.ok(generated.isSuccess, generated.errors.join("; "));
    const report = validateRuntimeArtifacts({
        artifacts: generated.artifacts,
        crossRuntime: { enabled: true, targets: ["python", "typescript"] },
    });
    assert.equal(report.errors.map((e) => `${e.field}:${e.lineNumber ?? "-"} ${e.message}`), []);
    const kinds = report.artifacts.map((a) => a.kind).sort();
    assert.ok(kinds.includes("python") && kinds.includes("typescript") && kinds.includes("ir"));
});
test.run();
//# sourceMappingURL=runtime_validator.test.js.map