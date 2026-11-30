/**
 * Tests for the Code Analyzer.
 *
 * Covers:
 * - Correctness, anti-pattern and security rules for Python and TypeScript
 * - Masking of comments and strings
 * - Rule configuration (enable/disable, severity override, min severity)
 * - Analysis of artifacts produced by the artifact generator
 * - Robustness properties
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { CODE_ANALYSIS_RULES, CodeAnalyzer, analyzeCode, createCodeAnalyzer, } from "./code_analyzer.js";
import { generateArtifacts } from "../synthesis/artifact_generator.js";
import { parseSkill } from "../synthesis/parser.js";
import { isDynamicArgument, scanSource } from "./source_scanner.js";
// ============================================================================
// Helpers
// ============================================================================
function py(source, rules) {
    return run(source, "python", rules);
}
function ts(source, rules) {
    return run(source, "typescript", rules);
}
/** Analyze with only the named rules enabled (all rules when omitted). */
function run(source, language, rules) {
    const config = rules === undefined
        ? undefined
        : {
            rules: Object.fromEntries(CODE_ANALYSIS_RULES.map((r) => [r.id, { enabled: rules.includes(r.id) }])),
        };
    return analyzeCode(source, language, config).findings;
}
function ids(findings) {
    return findings.map((f) => f.ruleId);
}
// ============================================================================
// Rule catalogue
// ============================================================================
test("every rule has remediation text, a severity and a check", () => {
    assert.is(new Set(CODE_ANALYSIS_RULES.map((r) => r.id)).size, CODE_ANALYSIS_RULES.length);
    for (const rule of CODE_ANALYSIS_RULES) {
        assert.ok(rule.remediation.length > 10, rule.id);
        assert.ok(["low", "medium", "high", "critical"].includes(rule.defaultSeverity), rule.id);
    }
    assert.is(new CodeAnalyzer().getEnabledRules().length, CODE_ANALYSIS_RULES.length);
});
test("findings carry rule id, severity, line number and remediation", () => {
    const f = py("x = 1\ntry:\n    pass\nexcept:\n    pass\n").find((x) => x.ruleId === "empty-catch");
    assert.ok(f);
    assert.is(f.ruleId, "empty-catch");
    assert.is(f.line, 4);
    assert.ok(f.remediation.length > 0);
    assert.ok(["low", "medium", "high", "critical"].includes(f.severity));
});
// ============================================================================
// Correctness rules
// ============================================================================
test("empty-catch: flags empty TypeScript catch blocks and ignores commented ones", () => {
    const bad = ts("try { f(); } catch (e) {}\n", ["empty-catch"]);
    assert.is(bad.length, 1);
    assert.is(bad[0]?.line, 1);
    assert.is(ts("try { f(); } catch {\n}\n", ["empty-catch"]).length, 1);
    assert.is(ts("p.catch(() => {});\n", ["empty-catch"]).length, 1);
    assert.is(ts("try { f(); } catch (e) { /* ignore: best effort */ }\n", ["empty-catch"]).length, 0);
    assert.is(ts("try { f(); } catch (e) { log(e); }\n", ["empty-catch"]).length, 0);
});
test("empty-catch: flags Python handlers that only pass", () => {
    const one = py("try:\n    f()\nexcept ValueError:\n    pass\nprint(1)\n", ["empty-catch"]);
    assert.is(one.length, 1);
    assert.is(one[0]?.line, 3);
    assert.is(py("try:\n    f()\nexcept ValueError: pass\n", ["empty-catch"]).length, 1);
    assert.is(py("try:\n    f()\nexcept ValueError:\n    pass  # expected\n", ["empty-catch"]).length, 0);
    assert.is(py("try:\n    f()\nexcept ValueError:\n    pass\n    log()\n", ["empty-catch"]).length, 0);
    assert.is(py("try:\n    f()\nexcept ValueError as e:\n    raise\n", ["empty-catch"]).length, 0);
});
test("unreachable-code: statement after return, raise and throw", () => {
    const p = py("def f():\n    return 1\n    print('x')\n", ["unreachable-code"]);
    assert.is(p.length, 1);
    assert.is(p[0]?.line, 3);
    assert.is(py("def f():\n    raise ValueError('x')\n    cleanup()\n", ["unreachable-code"]).length, 1);
    const t = ts("function f() {\n  throw new Error('x');\n  g();\n}\n", ["unreachable-code"]);
    assert.is(t.length, 1);
    assert.is(t[0]?.line, 3);
});
test("unreachable-code: handles multi-line returns and sibling blocks", () => {
    const ok = ts("function f(x: number) {\n  if (x) {\n    return {\n      a: 1,\n    };\n  }\n  return 2;\n}\n", ["unreachable-code"]);
    assert.is(ok.length, 0);
    const sw = ts("switch (k) {\n  case 1:\n    return 1;\n  case 2:\n    return 2;\n  default:\n    break;\n}\n", ["unreachable-code"]);
    assert.is(sw.length, 0);
    assert.is(py("def f(x):\n    if x:\n        return 1\n    return 2\n", ["unreachable-code"]).length, 0);
    assert.is(ts("function f() {\n  return a ||\n    b;\n}\n", ["unreachable-code"]).length, 0);
});
test("unused-parameter: Python and TypeScript", () => {
    const p = py("def f(a, b, _c, *args):\n    return a\n", ["unused-parameter"]);
    assert.equal(p.map((x) => x.message.match(/'(\w+)'/)?.[1]), ["b", "args"]);
    assert.is(py("class A:\n    def m(self, x):\n        return x\n", ["unused-parameter"]).length, 0);
    assert.is(py("def f(a):\n    return f'{a}'\n", ["unused-parameter"]).length, 0);
    assert.is(py("def f(a):\n    return 'a'\n", ["unused-parameter"]).length, 1);
    assert.is(py("def f(a):\n    pass\n", ["unused-parameter"]).length, 0);
    const t = ts("function g<T>(data: T, schema: Record<string, unknown>): T {\n  return data;\n}\n", [
        "unused-parameter",
    ]);
    assert.is(t.length, 1);
    assert.match(t[0]?.message ?? "", /'schema'/);
    const arrow = ts("const h = async (x: number, y: number) => {\n  return x;\n};\n", ["unused-parameter"]);
    assert.is(arrow.length, 1);
    assert.match(arrow[0]?.message ?? "", /'y'/);
    assert.is(ts("function k(a: { x: number }): { y: number } {\n  return { y: a.x };\n}\n", ["unused-parameter"]).length, 0);
});
test("missing-input-validation: flags execute() that reads input unchecked", () => {
    const bad = py('def execute(params):\n    target = params.get("target")\n    return {"t": target}\n', ["missing-input-validation"]);
    assert.is(bad.length, 1);
    assert.is(bad[0]?.line, 1);
    const good = py('def execute(params):\n    if "target" not in params:\n        raise ValueError("missing")\n    return params["target"]\n', ["missing-input-validation"]);
    assert.is(good.length, 0);
    const tbad = ts("export async function execute(params: Input): Promise<Output> {\n  const t = params.target;\n  return { t };\n}\n", ["missing-input-validation"]);
    assert.is(tbad.length, 1);
    const tgood = ts('export async function execute(params: Input) {\n  if (params.target === undefined) {\n    throw new Error("x");\n  }\n  return params.target;\n}\n', ["missing-input-validation"]);
    assert.is(tgood.length, 0);
    assert.is(ts("function other(params: Input) { return params.a; }\n", ["missing-input-validation"]).length, 0);
});
// ============================================================================
// Anti-pattern rules
// ============================================================================
test("bare-except and mutable-default-argument", () => {
    assert.is(py("try:\n    f()\nexcept:\n    log()\n", ["bare-except"]).length, 1);
    assert.is(py("try:\n    f()\nexcept Exception:\n    log()\n", ["bare-except"]).length, 0);
    const m = py("def f(a, items=[], opts: dict = {}, n=None, s=set()):\n    return a\n", [
        "mutable-default-argument",
    ]);
    assert.is(m.length, 3);
    assert.is(py("def f(a, n=None, t=(1, 2)):\n    return a\n", ["mutable-default-argument"]).length, 0);
});
test("explicit-any, var-declaration and wildcard-import", () => {
    assert.is(ts("let a: any = 1;\nconst b = x as any;\nconst c: Array<any> = [];\n", ["explicit-any"]).length, 3);
    assert.is(ts("// a: any\nconst s = 'x: any';\n", ["explicit-any"]).length, 0);
    assert.is(ts("var a = 1;\nconst b = 2;\n", ["var-declaration"]).length, 1);
    assert.is(py("from os import *\nfrom os import path\n", ["wildcard-import"]).length, 1);
});
test("missing-request-timeout", () => {
    assert.is(py('import requests\nrequests.get("http://x")\n', ["missing-request-timeout"]).length, 1);
    assert.is(py('requests.post("http://x", json={}, timeout=5)\n', ["missing-request-timeout"]).length, 0);
    assert.is(py('requests.get(\n    "http://x",\n    timeout=3,\n)\n', ["missing-request-timeout"]).length, 0);
});
// ============================================================================
// Security rules
// ============================================================================
test("dynamic-code-execution", () => {
    const dyn = py("result = eval(user_text)\n", ["dynamic-code-execution"]);
    assert.is(dyn.length, 1);
    assert.is(dyn[0]?.severity, "critical");
    const lit = py('exec("print(1)")\n', ["dynamic-code-execution"]);
    assert.is(lit[0]?.severity, "high");
    assert.is(py("import ast\nast.literal_eval(s)\nobj.eval(x)\n", ["dynamic-code-execution"]).length, 0);
    assert.is(py('# eval(x)\ns = "eval(x)"\n', ["dynamic-code-execution"]).length, 0);
    assert.is(ts("const r = eval(code);\nconst f = new Function('a', body);\n", ["dynamic-code-execution"]).length, 2);
    assert.is(ts("vm.runInNewContext(src);\n", ["dynamic-code-execution"]).length, 1);
});
test("shell-command-execution: Python", () => {
    const sys = py("import os\nos.system(f'ls {path}')\n", ["shell-command-execution"]);
    assert.is(sys.length, 1);
    assert.is(sys[0]?.severity, "critical");
    const staticSys = py("os.system('ls')\n", ["shell-command-execution"]);
    assert.is(staticSys[0]?.severity, "high");
    const sub = py("subprocess.run(cmd, shell=True)\n", ["shell-command-execution"]);
    assert.is(sub.length, 1);
    assert.is(sub[0]?.severity, "critical");
    assert.is(py("subprocess.run(['ls', '-l'])\n", ["shell-command-execution"]).length, 0);
    assert.is(py("subprocess.run(['ls'], shell=False)\n", ["shell-command-execution"]).length, 0);
});
test("shell-command-execution: TypeScript child_process", () => {
    const src = 'import { exec, spawn } from "child_process";\nexec(`ls ${dir}`);\nspawn("ls", [], { shell: true });\nspawn("ls", ["-l"]);\n';
    const found = ts(src, ["shell-command-execution"]);
    assert.is(found.length, 2);
    assert.equal(found.map((f) => f.line), [2, 3]);
    assert.is(found[0]?.severity, "critical");
    assert.is(ts("const m = /a/.exec(s);\n", ["shell-command-execution"]).length, 0);
    assert.is(ts('const m = re.exec(s);\nimport "child_process";\n', ["shell-command-execution"]).length, 0);
});
test("hardcoded-aws-credentials: detects keys and masks them in the snippet", () => {
    const key = "AKIAIOSFODNN7EXAMPLE";
    const secret = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
    const found = py(`aws_access_key_id = "${key}"\naws_secret_access_key = "${secret}"\n`, [
        "hardcoded-aws-credentials",
    ]);
    assert.is(found.length, 2);
    assert.ok(found.every((f) => f.severity === "critical"));
    for (const f of found) {
        assert.not.match(f.snippet, new RegExp(key));
        assert.not.match(f.snippet, /bPxRfiCY/);
    }
    assert.is(ts('const k = process.env.AWS_ACCESS_KEY_ID;\n', ["hardcoded-aws-credentials"]).length, 0);
});
test("hardcoded-secret: tokens, private keys and credential assignments", () => {
    const src = [
        'password = "hunter2hunter2"',
        'config = {"api_key": "abcd1234efgh5678"}',
        'const token = "ghp_' + "a".repeat(36) + '";',
        "-----BEGIN RSA PRIVATE KEY-----",
    ].join("\n");
    const found = py(src, ["hardcoded-secret"]);
    assert.is(found.length, 4);
    for (const f of found)
        assert.not.match(f.snippet, /hunter2hunter2|abcd1234efgh5678/);
    const quiet = [
        'password = os.environ["DB_PASSWORD"]',
        'secret_name = "prod/db/password-secret"',
        'api_key = "your-api-key-here"',
        'token = "${TOKEN_VALUE}"',
        'password = "{{resolve:secretsmanager:db:SecretString:password}}"',
        'max_tokens = "4096"',
    ].join("\n");
    assert.is(py(quiet, ["hardcoded-secret"]).length, 0);
});
test("hardcoded-secret: does not double report AWS credentials", () => {
    const src = 'aws_secret_access_key = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"\n';
    assert.is(py(src, ["hardcoded-secret"]).length, 0);
});
test("sql-injection: Python", () => {
    const bad = [
        'cur.execute(f"SELECT * FROM users WHERE id = {uid}")',
        'cur.execute("SELECT * FROM users WHERE id = " + uid)',
        'cur.execute("SELECT * FROM users WHERE id = %s" % uid)',
        'cur.execute("DELETE FROM t WHERE id = {}".format(uid))',
    ].join("\n");
    assert.is(py(bad, ["sql-injection"]).length, 4);
    const ok = [
        'cur.execute("SELECT * FROM users WHERE id = %s", (uid,))',
        'cur.execute("SELECT * FROM " + "users")',
        'msg = f"selected {n} rows"',
        'cur.execute(f"SELECT 1 FROM {{t}}")',
    ].join("\n");
    assert.is(py(ok, ["sql-injection"]).length, 0);
});
test("sql-injection: TypeScript", () => {
    const bad = 'db.query(`SELECT * FROM users WHERE id = ${id}`);\ndb.query("UPDATE t SET a = " + a);\n';
    assert.is(ts(bad, ["sql-injection"]).length, 2);
    assert.is(ts('db.query("SELECT * FROM users WHERE id = ?", [id]);\n', ["sql-injection"]).length, 0);
    assert.is(ts("db.query(`SELECT * FROM users`);\n", ["sql-injection"]).length, 0);
});
test("path-traversal: Python", () => {
    const bad = 'def execute(params):\n    name = params.get("file")\n    with open(f"/data/{name}") as fh:\n        return fh.read()\n';
    const found = py(bad, ["path-traversal"]);
    assert.is(found.length, 1);
    assert.is(found[0]?.line, 3);
    assert.is(py('def execute(params):\n    open("params.txt")\n', ["path-traversal"]).length, 0);
    const safe = 'def execute(params):\n    name = params["file"]\n    return open(os.path.join("/data", os.path.basename(name)))\n';
    assert.is(py(safe, ["path-traversal"]).length, 0);
    assert.is(py('def helper():\n    return open("/etc/hosts")\n', ["path-traversal"]).length, 0);
});
test("path-traversal: TypeScript", () => {
    const bad = 'import fs from "fs";\nexport async function execute(params: Input) {\n  const { file } = params;\n  return fs.readFileSync(path.join("/data", file), "utf8");\n}\n';
    const found = ts(bad, ["path-traversal"]);
    assert.ok(found.length >= 1);
    assert.ok(found.every((f) => f.ruleId === "path-traversal"));
    const safe = 'fs.readFileSync(path.join(__dirname, "data.json"), "utf8");\n';
    assert.is(ts(safe, ["path-traversal"]).length, 0);
});
test("tls-verification-disabled and unsafe-deserialization", () => {
    assert.is(py('requests.get(u, verify=False, timeout=1)\n', ["tls-verification-disabled"]).length, 1);
    assert.is(ts("https.request({ rejectUnauthorized: false });\n", ["tls-verification-disabled"]).length, 1);
    assert.is(ts('process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";\n', ["tls-verification-disabled"]).length, 1);
    assert.is(py("pickle.loads(data)\nyaml.load(s)\nyaml.load(s, Loader=yaml.SafeLoader)\nyaml.safe_load(s)\n", ["unsafe-deserialization"]).length, 2);
});
// ============================================================================
// Configuration (Requirement 4.6)
// ============================================================================
test("config: rule can be disabled", () => {
    const src = "try:\n    f()\nexcept:\n    pass\n";
    const all = ids(analyzeCode(src, "python").findings);
    assert.ok(all.includes("bare-except"));
    const off = analyzeCode(src, "python", { rules: { "bare-except": { enabled: false } } });
    assert.not.ok(ids(off.findings).includes("bare-except"));
    assert.ok(ids(off.findings).includes("empty-catch"));
});
test("config: severity override applies to every finding of the rule", () => {
    const src = "a = eval(x)\nb = exec('1')\n";
    const base = analyzeCode(src, "python", { rules: { "dynamic-code-execution": {} } }).findings;
    assert.equal(base.map((f) => f.severity), ["critical", "high"]);
    const changed = createCodeAnalyzer({ rules: { "dynamic-code-execution": { severity: "low" } } });
    assert.equal(changed.analyzeSource(src, "python").findings.map((f) => f.severity), ["low", "low"]);
    assert.is(changed.getEffectiveSeverity("dynamic-code-execution"), "low");
    assert.is(changed.getEffectiveSeverity("empty-catch"), "medium");
});
test("config: categories and minimum severity", () => {
    const src = 'def f(a):\n    eval(a)\n    return 1\n    x = 2\n';
    const noSec = analyzeCode(src, "python", { disabledCategories: ["security"] }).findings;
    assert.not.ok(noSec.some((f) => f.category === "security"));
    assert.ok(noSec.some((f) => f.ruleId === "unreachable-code"));
    const reenabled = analyzeCode(src, "python", {
        disabledCategories: ["security"],
        rules: { "dynamic-code-execution": { enabled: true } },
    }).findings;
    assert.ok(reenabled.some((f) => f.ruleId === "dynamic-code-execution"));
    const high = analyzeCode(src, "python", { minSeverity: "high" }).findings;
    assert.ok(high.length > 0);
    assert.ok(high.every((f) => f.severity === "high" || f.severity === "critical"));
});
test("config: invalid configuration is rejected", () => {
    assert.throws(() => new CodeAnalyzer({ rules: { nope: { enabled: false } } }), /Unknown rule id/);
    assert.throws(() => new CodeAnalyzer({ rules: { "empty-catch": { severity: "urgent" } } }), /Unknown severity/);
    assert.throws(() => new CodeAnalyzer({ minSeverity: "urgent" }), /Unknown severity/);
    assert.throws(() => new CodeAnalyzer({ disabledCategories: ["x"] }), /Unknown rule category/);
});
test("rules only run for their languages", () => {
    assert.is(ts("try:\n    f()\nexcept:\n    pass\n").filter((f) => f.ruleId === "bare-except").length, 0);
    assert.is(py("let a: any = 1;\n").filter((f) => f.ruleId === "explicit-any").length, 0);
});
// ============================================================================
// Scanner
// ============================================================================
test("scanner: views keep length and newlines, and mask comments and strings", () => {
    const src = 'x = "a # b"  # note\ny = f"{z}" + \'q\'\n"""doc\nstring"""\n';
    const s = scanSource(src, "python");
    for (const view of [s.code, s.noComments, s.expr])
        assert.is(view.length, src.length);
    assert.is(s.code.split("\n").length, src.split("\n").length);
    assert.not.match(s.code, /note|# b/);
    assert.match(s.noComments, /"a # b"/);
    assert.match(s.expr, /z/);
    assert.not.match(s.expr, /doc/);
    assert.is(s.strings.length, 4);
    assert.ok(s.strings.some((t) => t.prefix === "f" && t.interpolated));
});
test("scanner: TypeScript templates, nested expressions and block comments", () => {
    const src = 'const a = `x ${f(`y ${z}`)} w`; /* // */ const b = "//";\n';
    const s = scanSource(src, "typescript");
    assert.is(s.strings.length, 2);
    assert.not.match(s.code, /\/\*/);
    assert.match(s.expr, /f\(/);
    assert.match(s.code, /const b = "  "/);
});
test("isDynamicArgument", () => {
    assert.is(isDynamicArgument('"ls -l"'), false);
    assert.is(isDynamicArgument("'ls'"), false);
    assert.is(isDynamicArgument('["ls", "-l"]'), false);
    assert.is(isDynamicArgument("`ls`"), false);
    assert.is(isDynamicArgument("`ls ${x}`"), true);
    assert.is(isDynamicArgument('"ls " + x'), true);
    assert.is(isDynamicArgument('f"ls {x}"'), true);
    assert.is(isDynamicArgument("cmd"), true);
});
// ============================================================================
// Generated artifacts
// ============================================================================
const SKILL = `---
id: scan-skill
name: Scan Skill
description: A skill used to test the code analyzer
skillType: cloud-infrastructure
parameters:
  target:
    type: string
    required: true
    description: Target to scan
  verbose:
    type: boolean
    required: false
    default: false
    description: Verbose output
crossRuntime:
  enabled: true
  runtimes:
    - python
    - typescript
---
Scan the target.`;
function generate() {
    const parsed = parseSkill(SKILL);
    if (!parsed.ast)
        throw new Error("Failed to parse test skill");
    const result = generateArtifacts(parsed.ast);
    assert.ok(result.isSuccess, result.errors.join("; "));
    return result;
}
test("generated artifacts: analyzed without critical findings, IR is skipped", () => {
    const result = new CodeAnalyzer().analyzeArtifacts(generate().artifacts);
    assert.ok(result.files.some((f) => f.language === "python"));
    assert.ok(result.files.some((f) => f.language === "typescript"));
    assert.ok(result.skipped.length >= 1);
    assert.is(result.hasCritical, false);
    assert.is(result.summary.bySeverity.high, 0);
    assert.is(result.summary.total, result.findings.length);
    for (const f of result.findings)
        assert.ok(f.file);
});
test("generated artifacts: stub helper parameters are reported as unused", () => {
    const result = new CodeAnalyzer({
        rules: Object.fromEntries(CODE_ANALYSIS_RULES.map((r) => [r.id, { enabled: r.id === "unused-parameter" }])),
    }).analyzeArtifacts(generate().artifacts);
    assert.ok(result.findings.length > 0);
    assert.ok(result.findings.every((f) => f.ruleId === "unused-parameter"));
});
test("generated artifacts: execute() with required parameters passes validation check", () => {
    const result = new CodeAnalyzer().analyzeArtifacts(generate().artifacts);
    assert.not.ok(result.findings.some((f) => f.ruleId === "missing-input-validation"));
});
test("analyzeArtifacts: sorts findings and aggregates a summary", () => {
    const result = new CodeAnalyzer().analyzeArtifacts([
        {
            name: "bad",
            extension: ".py",
            runtime: "python",
            path: "out/bad.py",
            content: "a = eval(x)\ntry:\n    f()\nexcept:\n    pass\n",
        },
        { name: "ir", extension: ".json", runtime: "ir", content: "{}" },
    ]);
    assert.is(result.hasCritical, true);
    assert.equal(result.skipped, ["ir.json"]);
    assert.is(result.summary.byCategory.security, 1);
    assert.is(result.summary.byRule["dynamic-code-execution"], 1);
    const lines = result.findings.map((f) => f.line);
    assert.equal(lines, [...lines].sort((a, b) => a - b));
    assert.is(result.findings[0]?.file, "out/bad.py");
});
test("CRLF sources keep correct line numbers", () => {
    const f = py("x = 1\r\ny = eval(a)\r\n", ["dynamic-code-execution"]);
    assert.is(f[0]?.line, 2);
    assert.is(f[0]?.snippet, "y = eval(a)");
});
// ============================================================================
// Properties
// ============================================================================
test("property: analysis never throws and reports valid positions", () => {
    fc.assert(fc.property(fc.string({ maxLength: 400 }), fc.constantFrom("python", "typescript"), (source, language) => {
        const lines = source.split("\n").length;
        const { findings } = analyzeCode(source, language);
        return findings.every((f) => f.line >= 1 && f.line <= lines && f.column >= 1 && f.remediation.length > 0 && f.ruleId.length > 0);
    }), { numRuns: 200 });
});
test("property: noisy snippets of code-like text never throw", () => {
    const piece = fc.constantFrom("def f(a, b=[]):\n", "    return 1\n", "    x = 2\n", "try:\n", "except:\n", "    pass\n", 'eval("x")\n', "function g(a: any) {\n", "}\n", "`${x}`", '"', "'", "'''", "/*", "*/", "//", "#", "(", ")", "{", "}", "\n");
    fc.assert(fc.property(fc.array(piece, { maxLength: 40 }), (parts) => {
        const text = parts.join("");
        analyzeCode(text, "python");
        analyzeCode(text, "typescript");
        return true;
    }), { numRuns: 300 });
});
test("property: disabling every rule yields no findings; findings are deterministic", () => {
    const off = Object.fromEntries(CODE_ANALYSIS_RULES.map((r) => [r.id, { enabled: false }]));
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (source) => {
        const none = analyzeCode(source, "python", { rules: off }).findings.length === 0;
        const a = JSON.stringify(analyzeCode(source, "typescript").findings);
        const b = JSON.stringify(analyzeCode(source, "typescript").findings);
        return none && a === b;
    }), { numRuns: 100 });
});
test("property: a minimum severity never lets lower findings through", () => {
    const order = ["low", "medium", "high", "critical"];
    fc.assert(fc.property(fc.constantFrom(...order), (min) => {
        const src = 'a = eval(x)\ntry:\n    f()\nexcept:\n    pass\ndef g(u, v=[]):\n    return u\n    z = 1\n';
        const { findings } = analyzeCode(src, "python", { minSeverity: min });
        return findings.every((f) => order.indexOf(f.severity) >= order.indexOf(min));
    }));
});
test.run();
//# sourceMappingURL=code_analyzer.test.js.map