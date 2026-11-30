/**
 * Tests for the PBT Runner.
 *
 * Tests the runner's ability to:
 * - Generate randomized test inputs using fast-check
 * - Execute skills with generated inputs
 * - Generate minimal failing examples on property violations
 * - Skip validation when disabled
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
 */

import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import {
  PBTRunner,
  createPBTRunner,
  createInputGenerator,
  createParameterGenerator,
  createDefaultInputGenerator,
  runPropertyTests,
  runSkillSpecProperties,
  DEFAULT_PBT_RUNNER_CONFIG,
} from "./pbt_runner.js";
import type { PropertyDefinition, ParameterDefinition } from "../synthesis/types.js";

// ============================================================================
// Test Utilities
// ============================================================================

/**
 * Simple skill executor for testing.
 * Returns the input wrapped in an object.
 */
const identityExecutor = async (input: Record<string, unknown>) => ({
  input,
  timestamp: Date.now(),
});

/**
 * Executor that always throws an error.
 */
const failingExecutor = async (_input: Record<string, unknown>) => {
  throw new Error("Executor failed");
};

/**
 * Executor that returns null for specific inputs.
 */
const nullForEmptyStringExecutor = async (input: Record<string, unknown>) => {
  if (input.value === "") {
    return null;
  }
  return { result: input.value };
};

// ============================================================================
// Parameter Generator Tests
// ============================================================================

test("createParameterGenerator - should generate strings", () => {
  const param: ParameterDefinition = {
    name: "test",
    type: "string",
  };

  const generator = createParameterGenerator(param);
  const values = fc.sample(generator, 100);

  assert.ok(values.every((v) => typeof v === "string"), "All generated values should be strings");
});

test("createParameterGenerator - should respect enum constraints", () => {
  const param: ParameterDefinition = {
    name: "region",
    type: "string",
    enum: ["us-east-1", "us-west-2", "eu-west-1"],
  };

  const generator = createParameterGenerator(param);
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => param.enum!.includes(v as string)),
    "All generated values should be from enum"
  );
});

test("createParameterGenerator - should generate integers with constraints", () => {
  const param: ParameterDefinition = {
    name: "count",
    type: "integer",
    minimum: 0,
    maximum: 10,
  };

  const generator = createParameterGenerator(param);
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10),
    "All generated values should be integers in range"
  );
});

test("createParameterGenerator - should generate numbers with constraints", () => {
  const param: ParameterDefinition = {
    name: "ratio",
    type: "number",
    minimum: 0,
    maximum: 1,
  };

  const generator = createParameterGenerator(param);
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => typeof v === "number" && v >= 0 && v <= 1 && !Number.isNaN(v)),
    "All generated values should be numbers in range"
  );
});

test("createParameterGenerator - should generate booleans", () => {
  const param: ParameterDefinition = {
    name: "enabled",
    type: "boolean",
  };

  const generator = createParameterGenerator(param);
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => typeof v === "boolean"),
    "All generated values should be booleans"
  );
});

// ============================================================================
// Input Generator Tests
// ============================================================================

test("createInputGenerator - should generate objects with all parameters", () => {
  const parameters: Record<string, ParameterDefinition> = {
    name: { name: "name", type: "string" },
    count: { name: "count", type: "integer", minimum: 0, maximum: 100 },
    enabled: { name: "enabled", type: "boolean" },
  };

  const generator = createInputGenerator(parameters);
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => typeof v.name === "string"),
    "All objects should have string 'name'"
  );
  assert.ok(
    values.every((v) => Number.isInteger(v.count)),
    "All objects should have integer 'count'"
  );
  assert.ok(
    values.every((v) => typeof v.enabled === "boolean"),
    "All objects should have boolean 'enabled'"
  );
});

test("createDefaultInputGenerator - should generate record objects", () => {
  const generator = createDefaultInputGenerator();
  const values = fc.sample(generator, 100);

  assert.ok(
    values.every((v) => typeof v === "object" && v !== null),
    "All generated values should be objects"
  );
});

// ============================================================================
// PBT Runner Tests
// ============================================================================

test("PBTRunner - should pass valid properties", async () => {
  const runner = new PBTRunner({ numRuns: 10 });
  
  const properties: PropertyDefinition[] = [
    { name: "returnsObject", description: "Returns an object", testable: true },
  ];

  const predicates = {
    returnsObject: async (_input: Record<string, unknown>, output: unknown) => {
      return typeof output === "object" && output !== null;
    },
  };

  const inputGenerator = createDefaultInputGenerator();

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator,
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.passed, "All properties should pass");
  assert.is(result.propertyResults.length, 1);
  assert.ok(result.propertyResults[0]!.passed);
  assert.is(result.skipped, false);
});

test("PBTRunner - should detect property violations with minimal failing example", async () => {
  const runner = new PBTRunner({ numRuns: 100, seed: 42 });
  
  const properties: PropertyDefinition[] = [
    { name: "neverNull", description: "Output is never null", testable: true },
  ];

  const predicates = {
    neverNull: async (_input: Record<string, unknown>, output: unknown) => {
      return output !== null;
    },
  };

  const inputGenerator = fc.record({
    value: fc.string(),
  });

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator,
    executor: nullForEmptyStringExecutor,
    predicates,
  });

  assert.not.ok(result.passed, "Property should fail");
  assert.is(result.propertyResults.length, 1);
  assert.not.ok(result.propertyResults[0]!.passed, "Property result should be failed");
  assert.ok(result.propertyResults[0]!.failingExample, "Should have failing example");
  assert.ok(
    (result.propertyResults[0]!.failingExample as Record<string, unknown>)?.value === "",
    "Failing example should have empty string value"
  );
});

test("PBTRunner - should skip validation when disabled", async () => {
  const runner = new PBTRunner({ skipValidation: true });
  
  const properties: PropertyDefinition[] = [
    { name: "alwaysFails", description: "This always fails", testable: true },
  ];

  const predicates = {
    alwaysFails: async () => false,
  };

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator: createDefaultInputGenerator(),
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.passed, "Should pass when skipped");
  assert.ok(result.skipped, "Should be marked as skipped");
  assert.ok(result.skipReason?.includes("disabled"), "Should have skip reason");
});

test("PBTRunner - should handle no testable properties", async () => {
  const runner = new PBTRunner();
  
  const properties: PropertyDefinition[] = [
    { name: "notTestable", description: "Not testable", testable: false },
  ];

  const predicates = {};

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator: createDefaultInputGenerator(),
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.passed, "Should pass with no testable properties");
  assert.ok(result.skipped, "Should be marked as skipped");
  assert.ok(result.skipReason?.includes("No testable properties"), "Should have skip reason");
});

test("PBTRunner - should report missing predicate", async () => {
  const runner = new PBTRunner();
  
  const properties: PropertyDefinition[] = [
    { name: "missingPredicate", description: "Missing predicate", testable: true },
  ];

  const predicates = {};

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator: createDefaultInputGenerator(),
    executor: identityExecutor,
    predicates,
  });

  assert.not.ok(result.passed, "Should fail with missing predicate");
  assert.ok(
    result.propertyResults[0]!.errorMessage?.includes("No predicate defined"),
    "Should have error message about missing predicate"
  );
});

test("PBTRunner - should run multiple properties", async () => {
  const runner = new PBTRunner({ numRuns: 10 });
  
  const properties: PropertyDefinition[] = [
    { name: "isObject", description: "Returns object", testable: true },
    { name: "hasTimestamp", description: "Has timestamp", testable: true },
    { name: "timestampIsNumber", description: "Timestamp is number", testable: true },
  ];

  const predicates = {
    isObject: async (_input: unknown, output: unknown) => typeof output === "object",
    hasTimestamp: async (_input: unknown, output: any) => "timestamp" in output,
    timestampIsNumber: async (_input: unknown, output: any) => typeof output.timestamp === "number",
  };

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator: createDefaultInputGenerator(),
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.passed, "All properties should pass");
  assert.is(result.propertyResults.length, 3, "Should have 3 property results");
  assert.ok(result.propertyResults.every((r) => r.passed), "All properties should pass");
});

test("PBTRunner - should track total test cases", async () => {
  const runner = new PBTRunner({ numRuns: 25 });
  
  const properties: PropertyDefinition[] = [
    { name: "prop1", description: "Property 1", testable: true },
    { name: "prop2", description: "Property 2", testable: true },
  ];

  const predicates = {
    prop1: async () => true,
    prop2: async () => true,
  };

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties,
    inputGenerator: createDefaultInputGenerator(),
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.totalTestCases >= 50, "Should have run at least 50 tests (25 per property)");
});

// ============================================================================
// Convenience Function Tests
// ============================================================================

test("createPBTRunner - should create runner with defaults", () => {
  const runner = createPBTRunner();
  assert.ok(runner instanceof PBTRunner, "Should create PBTRunner instance");
});

test("createPBTRunner - should accept custom config", () => {
  const runner = createPBTRunner({ numRuns: 500, verbose: true });
  assert.ok(runner instanceof PBTRunner);
});

test("runPropertyTests - should run tests with minimal setup", async () => {
  const properties: PropertyDefinition[] = [
    { name: "validOutput", description: "Valid output", testable: true },
  ];

  const parameters: Record<string, ParameterDefinition> = {
    region: { name: "region", type: "string", enum: ["us-east-1", "us-west-2"] },
  };

  const predicates = {
    validOutput: async (_input: unknown, output: unknown) => output !== null,
  };

  const result = await runPropertyTests(
    "test-skill",
    properties,
    parameters,
    identityExecutor,
    predicates,
    { numRuns: 10 }
  );

  assert.ok(result.passed, "Property tests should pass");
  assert.is(result.skillId, "test-skill");
});

// ============================================================================
// Configuration Tests
// ============================================================================

test("DEFAULT_PBT_RUNNER_CONFIG - should have expected defaults", () => {
  assert.is(DEFAULT_PBT_RUNNER_CONFIG.numRuns, 100, "Default numRuns should be 100");
  assert.is(DEFAULT_PBT_RUNNER_CONFIG.maxDepth, 5, "Default maxDepth should be 5");
  assert.is(DEFAULT_PBT_RUNNER_CONFIG.timeoutMs, 30000, "Default timeout should be 30000ms");
  assert.is(DEFAULT_PBT_RUNNER_CONFIG.skipValidation, false, "Should not skip validation by default");
  assert.is(DEFAULT_PBT_RUNNER_CONFIG.verbose, false, "Should not be verbose by default");
});

// ============================================================================
// Custom Generator Tests
// ============================================================================

test("PBTRunner.runWithCustomGenerators - should use custom generators", async () => {
  const runner = new PBTRunner({ numRuns: 10 });
  
  const properties: PropertyDefinition[] = [
    { name: "regionIsValid", description: "Region is valid", testable: true },
  ];

  const generators = {
    regionIsValid: fc.record({
      region: fc.constantFrom("us-east-1", "us-west-2"),
    }),
  };

  const predicates = {
    regionIsValid: async (input: Record<string, unknown>, _output: unknown) => {
      return ["us-east-1", "us-west-2"].includes(input.region as string);
    },
  };

  const result = await runner.runWithCustomGenerators({
    skillId: "test-skill",
    properties,
    generators,
    executor: identityExecutor,
    predicates,
  });

  assert.ok(result.passed, "Property should pass with custom generator");
});

test("PBTRunner.runWithCustomGenerators - should report missing generator", async () => {
  const runner = new PBTRunner({ numRuns: 10 });
  
  const properties: PropertyDefinition[] = [
    { name: "missingGen", description: "Missing generator", testable: true },
  ];

  const generators = {};
  const predicates = { missingGen: async () => true };

  const result = await runner.runWithCustomGenerators({
    skillId: "test-skill",
    properties,
    generators,
    executor: identityExecutor,
    predicates,
  });

  assert.not.ok(result.passed, "Should fail with missing generator");
  assert.ok(
    result.propertyResults[0]!.errorMessage?.includes("No generator defined"),
    "Should have error about missing generator"
  );
});

// ============================================================================
// Requirement 3 behaviors: default run count, execution, minimal examples
// ============================================================================

test("PBTRunner - should run at least 100 inputs per property by default", async () => {
  const runner = new PBTRunner();
  let executions = 0;

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties: [{ name: "p", description: "always holds", testable: true }],
    inputGenerator: createDefaultInputGenerator(),
    executor: async (input) => {
      executions++;
      return input;
    },
    predicates: { p: async () => true },
  });

  assert.ok(result.passed);
  assert.is(executions, 100, "Executor should be called once per generated input");
  assert.is(result.propertyResults[0]!.testCasesRun, 100);
  assert.is(result.totalTestCases, 100);
});

test("PBTRunner - should shrink to a minimal failing example", async () => {
  const runner = new PBTRunner({ seed: 7 });

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties: [{ name: "small", description: "n stays below 50", testable: true }],
    inputGenerator: fc.record({ n: fc.integer({ min: 0, max: 1000 }) }),
    executor: async (input) => input,
    predicates: { small: async (_input, output) => (output as { n: number }).n < 50 },
  });

  const pr = result.propertyResults[0]!;
  assert.not.ok(result.passed);
  assert.equal(pr.failingExample, { n: 50 }, "Should shrink to the smallest violating input");
  assert.is(typeof pr.seed, "number", "Should report the seed for reproduction");
});

test("PBTRunner - should treat executor errors as failures with a failing example", async () => {
  const runner = new PBTRunner({ numRuns: 10 });

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties: [{ name: "noThrow", description: "never throws", testable: true }],
    inputGenerator: fc.record({ value: fc.string() }),
    executor: failingExecutor,
    predicates: { noThrow: async () => true },
  });

  const pr = result.propertyResults[0]!;
  assert.not.ok(result.passed);
  assert.ok(pr.errorMessage?.includes("Executor failed"), "Should surface the thrown message");
  assert.ok(pr.failingExample !== undefined, "Should include the failing input");
});

test("PBTRunner - should fail an execution that exceeds the timeout", async () => {
  const runner = new PBTRunner({ numRuns: 5, timeoutMs: 20 });

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties: [{ name: "fast", description: "finishes in time", testable: true }],
    inputGenerator: fc.record({ value: fc.string() }),
    executor: () => new Promise((resolve) => setTimeout(() => resolve({}), 200)),
    predicates: { fast: async () => true },
  });

  assert.not.ok(result.passed);
  assert.ok(result.propertyResults[0]!.errorMessage?.includes("timed out"));
});

test("PBTRunner - should not execute the skill when validation is skipped", async () => {
  const runner = new PBTRunner({ skipValidation: true });
  let executions = 0;

  const result = await runner.runProperties({
    skillId: "test-skill",
    properties: [{ name: "p", description: "p", testable: true }],
    inputGenerator: createDefaultInputGenerator(),
    executor: async (input) => {
      executions++;
      return input;
    },
    predicates: { p: async () => false },
  });

  assert.is(executions, 0);
  assert.ok(result.passed && result.skipped);
  assert.is(result.totalTestCases, 0);
});

// ============================================================================
// Spec loading
// ============================================================================

test("runSkillSpecProperties - should load properties and parameter constraints from a spec", async () => {
  const seen: Record<string, unknown>[] = [];

  const result = await runSkillSpecProperties(
    {
      id: "spec-skill",
      name: "Spec Skill",
      description: "Skill used to test spec loading",
      parameters: {
        count: { name: "count", type: "integer", minimum: 1, maximum: 5 },
        region: { name: "region", type: "string", enum: ["us-east-1", "eu-west-1"] },
      },
      properties: [
        { name: "inRange", description: "count is within bounds", testable: true },
        { name: "skippedProp", description: "not testable", testable: false },
      ],
    },
    async (input) => {
      seen.push(input);
      return input;
    },
    {
      inRange: async (input) => (input.count as number) >= 1 && (input.count as number) <= 5,
    },
    { numRuns: 50 }
  );

  assert.ok(result.passed);
  assert.is(result.skillId, "spec-skill");
  assert.is(result.propertyResults.length, 1, "Only testable properties should run");
  assert.is(seen.length, 50);
  assert.ok(seen.every((i) => ["us-east-1", "eu-west-1"].includes(i.region as string)));
});

// Run all tests
test.run();
