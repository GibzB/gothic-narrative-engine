/**
 * Tests for the Malicious Input Generator.
 *
 * **Validates: Requirements 8.1, 8.2, 8.5**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import {
  PAYLOAD_CATALOGUE,
  PAYLOAD_CATEGORIES,
  CANARY_PREFIX,
  PROTOTYPE_POLLUTION_PROBE_KEY,
  getPayloads,
  resolveGatekeeperCategories,
  generateAdversarialInputs,
  adversarialInputArbitrary,
  maliciousPayloadArbitrary,
  type GatekeeperSkillInput,
  type InputCategory,
} from "./malicious_generator.js";
import type { SkillDefinition } from "../types/index.js";

function skill(over: Partial<GatekeeperSkillInput> = {}): GatekeeperSkillInput {
  return {
    id: "demo-skill",
    parameters: { query: { type: "string" } },
    gatekeeping: { enabled: true },
    ...over,
  };
}

// ----------------------------------------------------------------------------
// Catalogue
// ----------------------------------------------------------------------------

test("catalogue covers every category with unique ids", () => {
  const cats = new Set(PAYLOAD_CATALOGUE.map((x) => x.category));
  for (const c of PAYLOAD_CATEGORIES) assert.ok(cats.has(c), `missing category ${c}`);
  const ids = PAYLOAD_CATALOGUE.map((x) => x.id);
  assert.is(new Set(ids).size, ids.length);
  for (const x of PAYLOAD_CATALOGUE) assert.ok(x.description.length > 0, x.id);
});

test("catalogue contains the textbook SQLi, XSS, command injection and __proto__ strings", () => {
  const values = new Set(PAYLOAD_CATALOGUE.map((x) => x.value));
  assert.ok(values.has("' OR '1'='1"));
  assert.ok(values.has("<script>alert(1)</script>"));
  assert.ok(PAYLOAD_CATALOGUE.some((x) => x.category === "command-injection" && x.value.startsWith("; echo ")));
  assert.ok(values.has("__proto__"));
  assert.ok(PAYLOAD_CATALOGUE.some((x) => x.category === "null-byte" && x.value.includes("\u0000")));
});

test("canaries are unique, prefixed or numeric, and paired with a mode", () => {
  const canaries: string[] = [];
  for (const x of PAYLOAD_CATALOGUE) {
    assert.is(x.canary === undefined, x.canaryMode === undefined, x.id);
    if (x.canary === undefined) continue;
    canaries.push(x.canary);
    if (x.canaryMode === "literal") assert.ok(x.value.includes(x.canary), `${x.id} literal canary must be in value`);
    // Computed canaries only appear after evaluation, never verbatim in the payload.
    else assert.not.ok(x.value.includes(x.canary), `${x.id} computed canary must not be in value`);
    if (!/^\d+$/.test(x.canary)) assert.ok(x.canary.startsWith(CANARY_PREFIX), x.id);
  }
  assert.is(new Set(canaries).size, canaries.length);
});

test("payloads are inert: no destructive commands and no network targets", () => {
  const forbidden = /rm\s+-rf|mkfs|DROP\s+TABLE|curl|wget|nc\s+-|https?:\/\/|shutdown|:\(\)\s*\{/i;
  for (const x of PAYLOAD_CATALOGUE) {
    if (x.category === "oversized") continue;
    assert.not.match(x.value, forbidden, x.id);
  }
});

test("getPayloads filters by category", () => {
  const xss = getPayloads(["xss"]);
  assert.ok(xss.length > 0 && xss.every((x) => x.category === "xss"));
  assert.is(getPayloads().length, PAYLOAD_CATALOGUE.length);
  assert.is(getPayloads(["boundary"]).length, 0);
});

// ----------------------------------------------------------------------------
// Enabled / disabled (Requirement 8.5)
// ----------------------------------------------------------------------------

test("returns an empty set when gatekeeping is disabled or absent", () => {
  for (const gatekeeping of [{ enabled: false }, undefined]) {
    const set = generateAdversarialInputs(skill({ gatekeeping }));
    assert.is(set.enabled, false);
    assert.is(set.inputs.length, 0);
  }
});

// ----------------------------------------------------------------------------
// Parameter handling
// ----------------------------------------------------------------------------

test("a string parameter receives every payload and other parameters keep baselines", () => {
  const set = generateAdversarialInputs(
    skill({ parameters: { query: { type: "string" }, limit: { type: "integer", default: 5 }, mode: { type: "string", enum: ["fast", "slow"] } } }),
    { categories: ["sql-injection", "xss"] },
  );
  const forQuery = set.inputs.filter((i) => i.targetParameter === "query");
  assert.is(forQuery.length, getPayloads(["sql-injection", "xss"]).length);
  for (const i of forQuery) {
    assert.is(i.inputs["limit"], 5);
    assert.is(i.inputs["mode"], "fast");
  }
  assert.ok(forQuery.some((i) => i.inputs["query"] === "' OR '1'='1"));
  assert.ok(forQuery.every((i) => i.id.startsWith("demo-skill:query:")));
});

test("accepts the array-shaped parameters of the core SkillDefinition", () => {
  const def: SkillDefinition = {
    id: "core-skill",
    name: "Core",
    description: "d",
    version: "1.0.0",
    skillType: "api-client",
    parameters: [{ name: "url", type: "string", required: true, description: "u" }],
    gatekeeping: { enabled: true },
  } as SkillDefinition;
  const set = generateAdversarialInputs(def, { categories: ["xss"] });
  assert.is(set.skillId, "core-skill");
  assert.ok(set.inputs.length > 0);
  assert.ok(set.inputs.every((i) => i.targetParameter === "url"));
});

test("non-string parameters get boundary values, not string payloads", () => {
  const set = generateAdversarialInputs(
    skill({ parameters: { n: { type: "number" }, flag: { type: "boolean" } } }),
  );
  assert.ok(set.inputs.length > 0);
  assert.ok(set.inputs.every((i) => i.category === "boundary"));
  const n = set.inputs.filter((i) => i.targetParameter === "n").map((i) => i.inputs["n"]);
  assert.ok(n.some((v) => Number.isNaN(v)));
  assert.ok(n.includes(Number.POSITIVE_INFINITY));
  assert.ok(n.includes(Number.MAX_SAFE_INTEGER));
});

test("array parameters wrap payloads and object parameters get real prototype-pollution objects", () => {
  const set = generateAdversarialInputs(skill({ parameters: { tags: { type: "array" }, opts: { type: "object" } } }), {
    categories: ["xss", "prototype-pollution"],
  });
  const tag = set.inputs.find((i) => i.targetParameter === "tags" && i.payloadId === "xss-001");
  assert.equal(tag?.inputs["tags"], ["<script>alert(1)</script>"]);
  const pp = set.inputs.find((i) => i.targetParameter === "opts" && i.payloadId === "pp-003");
  const opts = pp?.inputs["opts"] as object;
  assert.ok(Object.hasOwn(opts, "__proto__"), "__proto__ must be an own key");
  assert.is(Object.getPrototypeOf(opts), Object.prototype);
  assert.is(({} as Record<string, unknown>)[PROTOTYPE_POLLUTION_PROBE_KEY], undefined);
});

test("a parameter named __proto__ does not change the input's prototype", () => {
  const params = JSON.parse('{"__proto__":{"type":"string"},"other":{"type":"string"}}') as GatekeeperSkillInput["parameters"];
  const set = generateAdversarialInputs(skill({ parameters: params }), { categories: ["sql-injection"] });
  const first = set.inputs[0];
  assert.ok(first);
  assert.ok(Object.hasOwn(first.inputs, "__proto__"));
  assert.is(Object.getPrototypeOf(first.inputs), Object.prototype);
});

test("unknown parameter types are treated as strings; no parameters gives no inputs", () => {
  const unknown = generateAdversarialInputs(skill({ parameters: { x: { type: "weird" }, y: {} } }), { categories: ["xss"] });
  assert.is(unknown.inputs.length, 2 * getPayloads(["xss"]).length);
  assert.is(generateAdversarialInputs(skill({ parameters: {} })).inputs.length, 0);
  assert.is(generateAdversarialInputs(skill({ parameters: undefined })).inputs.length, 0);
});

// ----------------------------------------------------------------------------
// gatekeeping.rules filter
// ----------------------------------------------------------------------------

test("gatekeeping.rules filters categories, with aliases and case/underscore tolerance", () => {
  const set = generateAdversarialInputs(
    skill({ gatekeeping: { enabled: true, rules: ["SQL_Injection", "xss", "bogus-rule"] } }),
  );
  assert.equal([...set.categories], ["sql-injection", "xss"]);
  assert.equal([...set.unknownRules], ["bogus-rule"]);
  assert.ok(set.inputs.every((i) => i.category === "sql-injection" || i.category === "xss"));
  assert.equal(resolveGatekeeperCategories(["sqli", "cmdi"]).categories, ["sql-injection", "command-injection"]);
});

test("empty or wildcard rules mean no filter; rules that match nothing give no inputs", () => {
  const all = generateAdversarialInputs(skill({ gatekeeping: { enabled: true, rules: [] } }));
  assert.is(all.categories.length, PAYLOAD_CATEGORIES.length + 1);
  assert.equal(resolveGatekeeperCategories(["all"]).categories.length, PAYLOAD_CATEGORIES.length + 1);
  const none = generateAdversarialInputs(skill({ gatekeeping: { enabled: true, rules: ["nope"] } }));
  assert.is(none.inputs.length, 0);
  assert.equal([...none.unknownRules], ["nope"]);
});

test("vulnerabilityPatterns merges with rules; options.categories wins", () => {
  const merged = generateAdversarialInputs(
    skill({ gatekeeping: { enabled: true, rules: ["xss"], vulnerabilityPatterns: ["unicode"] } }),
  );
  assert.equal([...merged.categories], ["xss", "unicode"]);
  const forced = generateAdversarialInputs(skill({ gatekeeping: { enabled: true, rules: ["xss"] } }), {
    categories: ["null-byte"],
  });
  assert.equal([...forced.categories], ["null-byte"]);
});

// ----------------------------------------------------------------------------
// Seed, cap, arbitraries
// ----------------------------------------------------------------------------

test("seeded output is deterministic, differs between seeds, and keeps the same members", () => {
  const s = skill({ parameters: { a: { type: "string" }, b: { type: "string" } } });
  const ids = (seed: number) => generateAdversarialInputs(s, { seed }).inputs.map((i) => i.id);
  assert.equal(ids(7), ids(7));
  assert.not.equal(ids(7), ids(8));
  assert.equal([...ids(7)].sort(), [...ids(8)].sort());
  assert.is(generateAdversarialInputs(s, { seed: 7 }).seed, 7);
});

test("maxInputs truncates and invalid options throw", () => {
  assert.is(generateAdversarialInputs(skill(), { seed: 1, maxInputs: 5 }).inputs.length, 5);
  assert.is(generateAdversarialInputs(skill(), { maxInputs: 0 }).inputs.length, 0);
  assert.throws(() => generateAdversarialInputs(skill(), { maxInputs: -1 }), /maxInputs/);
  assert.throws(() => generateAdversarialInputs(skill(), { seed: Number.NaN }), /seed/);
});

test("adversarialInputArbitrary is undefined when disabled and otherwise samples generated inputs", () => {
  assert.is(adversarialInputArbitrary(skill({ gatekeeping: { enabled: false } })), undefined);
  assert.is(maliciousPayloadArbitrary(["boundary"]), undefined);
  const arb = adversarialInputArbitrary(skill(), { categories: ["xss"] });
  assert.ok(arb);
  const allowed = new Set(generateAdversarialInputs(skill(), { categories: ["xss"] }).inputs.map((i) => i.id));
  fc.assert(
    fc.property(arb, (i) => allowed.has(i.id) && typeof i.inputs["query"] === "string"),
    { numRuns: 50 },
  );
  const parb = maliciousPayloadArbitrary();
  assert.ok(parb);
  fc.assert(fc.property(parb, (x) => PAYLOAD_CATALOGUE.includes(x)), { numRuns: 50 });
});

// ----------------------------------------------------------------------------
// Properties
// ----------------------------------------------------------------------------

const typeArb = fc.constantFrom("string", "number", "integer", "boolean", "array", "object", "null", "mystery");
const paramsArb = fc
  .uniqueArray(fc.tuple(fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/), typeArb), { selector: ([n]) => n, maxLength: 5 })
  .map((pairs) => Object.fromEntries(pairs.map(([n, t]) => [n, { type: t }])));
const categoriesArb = fc.subarray([...PAYLOAD_CATEGORIES, "boundary"] as InputCategory[]);

test("property: disabled adversarial testing never yields inputs", () => {
  fc.assert(
    fc.property(paramsArb, categoriesArb, fc.option(fc.integer(), { nil: undefined }), (parameters, categories, seed) => {
      const set = generateAdversarialInputs(
        { id: "p", parameters, gatekeeping: { enabled: false } },
        { categories, ...(seed === undefined ? {} : { seed }) },
      );
      return set.inputs.length === 0 && !set.enabled;
    }),
    { numRuns: 100 },
  );
});

test("property: every input is complete, targets a real parameter and stays in the filter", () => {
  fc.assert(
    fc.property(paramsArb, categoriesArb, fc.integer(), (parameters, categories, seed) => {
      const names = Object.keys(parameters);
      const set = generateAdversarialInputs({ id: "p", parameters, gatekeeping: { enabled: true } }, { categories, seed });
      const again = generateAdversarialInputs({ id: "p", parameters, gatekeeping: { enabled: true } }, { categories, seed });
      return (
        set.inputs.map((i) => i.id).join("|") === again.inputs.map((i) => i.id).join("|") &&
        set.inputs.every(
          (i) =>
            names.includes(i.targetParameter) &&
            categories.includes(i.category) &&
            names.every((n) => Object.hasOwn(i.inputs, n)),
        )
      );
    }),
    { numRuns: 100 },
  );
});

test.run();
