/**
 * Tests for the conflict analyzer.
 *
 * **Validates: Requirements 12.6**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { ConflictAnalyzer } from "./conflict_analyzer.js";
import type { ConflictFinding, ConflictSkillInput } from "./conflict_analyzer.js";

const analyzer = new ConflictAnalyzer();
const NO_ENV = {};

function run(skills: unknown[], env: Record<string, string | undefined> = NO_ENV) {
  return analyzer.analyze(skills as ConflictSkillInput[], { env });
}
function ofType(findings: readonly ConflictFinding[], type: ConflictFinding["type"]): ConflictFinding[] {
  return findings.filter((f) => f.type === type);
}
function skill(id: string, parameters: unknown = {}, metadata?: unknown): Record<string, unknown> {
  return { id, name: id, parameters, ...(metadata === undefined ? {} : { metadata }) };
}

test("clean skills produce no findings", () => {
  const result = run([skill("a", { x: { type: "string" } }), skill("b", [{ name: "y", type: "number" }])]);
  assert.equal(result.conflicts, []);
  assert.is(result.hasConflicts, false);
});

test("duplicate skill ids are reported once with remediation", () => {
  const result = run([skill("dup"), skill("other"), skill("dup")]);
  const found = ofType(result.conflicts, "duplicate-skill-id");
  assert.is(found.length, 1);
  assert.equal(found[0]?.skillIds, ["dup"]);
  assert.ok((found[0]?.remediation ?? "").length > 0);
  assert.is(ofType(result.conflicts, "tool-name-collision").length, 0);
  assert.is(result.hasConflicts, true);
});

test("tool names that differ by case or hyphen/underscore collide", () => {
  const result = run([skill("my-tool"), skill("My_Tool"), skill("unique")]);
  const found = ofType(result.conflicts, "tool-name-collision");
  assert.is(found.length, 1);
  assert.equal(found[0]?.skillIds, ["my-tool", "My_Tool"]);
  assert.is(found[0]?.severity, "medium");
});

test("explicit metadata.mcpToolName collisions are exact and high severity", () => {
  const result = run([skill("a", {}, { mcpToolName: "shared" }), skill("b", {}, { mcpToolName: "shared" })]);
  const found = ofType(result.conflicts, "tool-name-collision");
  assert.is(found.length, 1);
  assert.is(found[0]?.severity, "high");
});

test("circular dependencies report the cycle path, including self-dependencies", () => {
  const result = run([
    skill("c", {
      a: { type: "string", dependsOn: ["b"] },
      b: { type: "string", requires: "a" },
      s: { type: "string", dependsOn: ["s"] },
      ok: { type: "string", dependsOn: ["a"] },
    }),
  ]);
  const found = ofType(result.conflicts, "circular-dependency").map((f) => f.detail);
  assert.is(found.length, 2);
  assert.ok(found.some((d) => d.includes("a -> b -> a")));
  assert.ok(found.some((d) => d.includes("s -> s")));
});

test("array-form parameters and unknown dependency targets are handled", () => {
  const result = run([
    skill("c", [
      { name: "a", type: "string", dependsOn: ["b", "ghost"] },
      { name: "b", type: "string", dependsOn: "a" },
    ]),
  ]);
  const found = ofType(result.conflicts, "circular-dependency");
  assert.is(found.length, 1);
  assert.ok(found[0]?.detail.includes("a -> b -> a"));
});

test("a required credential with no default and no env value is missing", () => {
  const result = run([skill("s", { api_key: { type: "string", required: true } })]);
  const found = ofType(result.conflicts, "missing-credential");
  assert.is(found.length, 1);
  assert.ok(found[0]?.remediation.includes("{{resolve:secretsmanager:"));
});

test("credentials are satisfied by env values or Secrets Manager references", () => {
  const skills = [
    skill("s", {
      api_key: { type: "string", required: true },
      password: { type: "secret", required: true, default: "{{resolve:secretsmanager:prod/db:SecretString:pw}}" },
      other: { type: "string", secret: true, required: true, envVar: "MY_OTHER" },
    }),
  ];
  const result = run(skills, { API_KEY: "present", MY_OTHER: "x" });
  assert.equal(result.conflicts, []);
  assert.is(run(skills, { API_KEY: "   ", MY_OTHER: "x" }).conflicts.length, 1);
});

test("optional credentials and non-string token parameters are not flagged", () => {
  const result = run([
    skill("s", {
      max_tokens: { type: "integer", required: true },
      session_token: { type: "string", required: false },
    }),
  ]);
  assert.equal(result.conflicts, []);
});

test("a literal default on a credential is a critical finding that omits the value", () => {
  const literal = "hunter2-LITERAL-VALUE";
  const result = run([skill("s", { password: { type: "string", required: true, default: literal } })]);
  assert.is(result.conflicts[0]?.type, "hardcoded-credential");
  assert.is(result.conflicts[0]?.severity, "critical");
  assert.is(ofType(result.conflicts, "missing-credential").length, 0);
  assert.not.ok(JSON.stringify(result).includes(literal));
});

test("metadata.credentials entries are checked, required by default", () => {
  const result = run([
    skill("s", {}, { credentials: ["db_password", { name: "opt", required: false }] }),
    skill("t", {}, { credentials: { token: true, other: false } }),
  ]);
  const found = ofType(result.conflicts, "missing-credential");
  assert.equal(found.map((f) => f.skillIds[0]), ["s", "t"]);
  assert.is(run([skill("s", {}, { credentials: ["db_password"] })], { SKILL_DB_PASSWORD: "" }).conflicts.length, 1);
  assert.is(run([skill("s", {}, { credentials: ["db_password"] })], { S_DB_PASSWORD: "v" }).conflicts.length, 0);
});

test("findings are sorted by severity", () => {
  const result = run([
    skill("A"),
    skill("a"),
    skill("p", { password: { type: "string", default: "lit" } }),
    skill("q", { k: { dependsOn: "k" } }),
  ]);
  const ranks = { critical: 0, high: 1, medium: 2, low: 3 } as const;
  const order = result.conflicts.map((f) => ranks[f.severity]);
  assert.equal(order, [...order].sort((x, y) => x - y));
  assert.is(result.conflicts[0]?.severity, "critical");
});

test("malformed input is reported, never thrown", () => {
  const throwing = {
    id: "t",
    get parameters(): never {
      throw new Error("boom");
    },
  };
  const result = run([null, 42, "x", {}, { id: "" }, skill("p", "nope"), skill("q", { a: 5 }), throwing]);
  assert.ok(result.conflicts.length >= 8);
  assert.ok(result.conflicts.every((f) => f.type === "malformed-skill"));
  assert.is(analyzer.analyze(undefined as unknown as ConflictSkillInput[]).conflicts[0]?.type, "malformed-skill");
});

test("property: arbitrary JSON input never throws and findings have guidance", () => {
  fc.assert(
    fc.property(fc.array(fc.jsonValue(), { maxLength: 6 }), (skills) => {
      const result = run(skills);
      assert.is(result.hasConflicts, result.conflicts.length > 0);
      for (const f of result.conflicts) assert.ok(f.remediation.length > 0 && f.detail.length > 0);
    }),
    { numRuns: 100 },
  );
});

test("property: credential defaults never appear in findings", () => {
  fc.assert(
    fc.property(fc.stringMatching(/^[A-Za-z0-9]{12,24}$/), (secret) => {
      const result = run([skill("s", { api_key: { type: "string", required: true, default: secret } })], {
        API_KEY: secret,
      });
      assert.is(result.conflicts[0]?.type, "hardcoded-credential");
      assert.not.ok(JSON.stringify(result).includes(secret));
    }),
    { numRuns: 50 },
  );
});

test.run();
