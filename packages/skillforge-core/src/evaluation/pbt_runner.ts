/**
 * Property-Based Testing (PBT) Runner.
 *
 * Integrates fast-check for generating 100+ randomized test inputs,
 * loading property definitions from skill specifications, and executing
 * skills with each generated input.
 *
 * Implements Task 2.5.1: Create PBT runner
 * - Integrate fast-check for generating 100+ randomized test inputs
 * - Load property definitions from skill specifications
 * - Execute skills with each generated input
 * - Generate minimal failing examples on property violations
 *
 * @module evaluation/pbt_runner
 * @see Requirements 3.1, 3.2, 3.3, 3.4
 */

import * as fc from "fast-check";
import type { ExecutionEvidenceSink } from "./evidence_recorder.js";
import type {
  FrontmatterMetadata,
  ParameterDefinition,
  PropertyDefinition,
  SkillAST,
} from "../synthesis/types.js";

// ============================================================================
// Types
// ============================================================================

/**
 * Result of a single property test execution.
 */
export interface PropertyTestResult {
  /** Name of the property being tested */
  propertyName: string;
  /** Whether the test passed */
  passed: boolean;
  /** Number of test cases executed */
  testCasesRun: number;
  /** Minimal (shrunk) failing example if test failed */
  failingExample?: unknown;
  /** Error message if test failed */
  errorMessage?: string;
  /** Seed used for this run; pass as `seed` in the config to reproduce it */
  seed?: number;
  /** Execution time in milliseconds */
  durationMs: number;
}

/**
 * Result of running all property tests for a skill.
 */
export interface PBTRunResult {
  /** Skill ID being tested */
  skillId: string;
  /** Overall pass/fail status */
  passed: boolean;
  /** Results for each property */
  propertyResults: PropertyTestResult[];
  /** Total test cases executed across all properties */
  totalTestCases: number;
  /** Total execution time in milliseconds */
  totalDurationMs: number;
  /** Whether PBT was skipped */
  skipped: boolean;
  /** Reason for skipping if skipped */
  skipReason?: string;
}

/**
 * Configuration for the PBT runner.
 */
export interface PBTRunnerConfig {
  /** Minimum number of test cases to generate per property (default: 100) */
  numRuns: number;
  /** Maximum depth for nested generators */
  maxDepth: number;
  /** Timeout for individual test execution in milliseconds */
  timeoutMs: number;
  /** Whether to skip property validation */
  skipValidation: boolean;
  /** Seed for reproducible test runs (optional) */
  seed?: number | undefined;
  /** Whether to emit verbose output */
  verbose: boolean;
  /**
   * Optional evidence sink. When set, every property execution (including
   * shrink re-runs) is recorded with its input, output and outcome.
   * Recording failures never affect the test run.
   */
  evidenceRecorder?: ExecutionEvidenceSink | undefined;
}

/**
 * Skill executor function type.
 * Takes generated inputs and returns the skill execution result.
 */
export type SkillExecutor<TInput = Record<string, unknown>, TOutput = unknown> = (
  input: TInput
) => TOutput | Promise<TOutput>;

/**
 * Property predicate function type.
 * Takes skill input and output, returns true if property holds.
 */
export type PropertyPredicate<TInput = Record<string, unknown>, TOutput = unknown> = (
  input: TInput,
  output: TOutput
) => boolean | Promise<boolean>;

/**
 * Property test definition for execution.
 */
export interface PropertyTest {
  /** Property definition from skill specification */
  definition: PropertyDefinition;
  /** Input generator for the property */
  inputGenerator: fc.Arbitrary<Record<string, unknown>>;
  /** Predicate to verify the property */
  predicate: PropertyPredicate;
  /** Parameter definitions for generating inputs */
  parameters?: Record<string, ParameterDefinition>;
}

// ============================================================================
// Default Configuration
// ============================================================================

/**
 * Default configuration for the PBT runner.
 */
export const DEFAULT_PBT_RUNNER_CONFIG: PBTRunnerConfig = {
  numRuns: 100,
  maxDepth: 5,
  timeoutMs: 30000,
  skipValidation: false,
  verbose: false,
};

/**
 * Reject if a promise does not settle within the time limit.
 * A timeout counts as a property failure for the input that caused it.
 */
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Execution timed out after ${timeoutMs}ms (${label})`)),
      timeoutMs
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

// ============================================================================
// Parameter Generators
// ============================================================================

/**
 * Creates a fast-check arbitrary generator from a parameter definition.
 *
 * @param param - Parameter definition from skill specification
 * @returns Fast-check arbitrary for the parameter type
 */
export function createParameterGenerator(
  param: ParameterDefinition
): fc.Arbitrary<unknown> {
  const type = param.type.toLowerCase();

  // Handle enum constraints
  if (param.enum && param.enum.length > 0) {
    return fc.constantFrom(...param.enum);
  }

  // Handle string type with pattern constraint
  if (type === "string") {
    if (param.pattern) {
      // For patterns, we try to generate matching strings
      // This is a simplified approach - complex regex may need custom handling
      try {
        return fc.stringMatching(new RegExp(param.pattern));
      } catch {
        // Fall back to basic string if pattern is invalid
      }
    }
    return fc.string({ minLength: 1, maxLength: 100 });
  }

  // Handle numeric types
  if (type === "number" || type === "integer") {
    const min = param.minimum ?? -10000;
    const max = param.maximum ?? 10000;
    if (type === "integer") {
      return fc.integer({ min: Math.ceil(min), max: Math.floor(max) });
    }
    // fc.double accepts arbitrary bounds; fc.float requires 32-bit float bounds
    return fc.double({ min, max, noNaN: true });
  }

  // Handle boolean type
  if (type === "boolean") {
    return fc.boolean();
  }

  // Handle array type
  if (type === "array") {
    return fc.array(fc.anything(), { minLength: 0, maxLength: 10 });
  }

  // Handle object type
  if (type === "object") {
    return fc.dictionary(fc.string(), fc.anything());
  }

  // Default to any value
  return fc.anything();
}

/**
 * Creates a combined input generator from parameter definitions.
 *
 * @param parameters - Record of parameter name to definition
 * @returns Fast-check arbitrary for complete input objects
 */
export function createInputGenerator(
  parameters: Record<string, ParameterDefinition>
): fc.Arbitrary<Record<string, unknown>> {
  const generators: Record<string, fc.Arbitrary<unknown>> = {};

  for (const [name, param] of Object.entries(parameters)) {
    generators[name] = createParameterGenerator(param);
  }

  // Build a record arbitrary from individual generators
  return fc.record(generators);
}

/**
 * Creates a default input generator for skills without explicit parameters.
 *
 * @returns Fast-check arbitrary for generic input objects
 */
export function createDefaultInputGenerator(): fc.Arbitrary<Record<string, unknown>> {
  return fc.dictionary(
    fc.string({ minLength: 1, maxLength: 20 }),
    fc.oneof(
      fc.string({ maxLength: 50 }),
      fc.integer(),
      fc.boolean(),
      fc.float({ noNaN: true }),
      fc.constant(null)
    )
  );
}

// ============================================================================
// PBT Runner Implementation
// ============================================================================

/**
 * Property-Based Testing Runner.
 *
 * Executes property tests for skill specifications using fast-check
 * to generate randomized test inputs and verify properties hold.
 *
 * @example
 * ```typescript
 * const runner = new PBTRunner();
 *
 * // Define properties from skill specification
 * const properties: PropertyDefinition[] = [
 *   { name: "validOutput", description: "Output is valid", testable: true }
 * ];
 *
 * // Create input generator
 * const inputGenerator = createInputGenerator({ region: { type: "string" } });
 *
 * // Execute tests
 * const result = await runner.runProperties({
 *   skillId: "my-skill",
 *   properties,
 *   inputGenerator,
 *   executor: async (input) => mySkill.execute(input),
 *   predicates: { validOutput: async (input, output) => output !== null }
 * });
 * ```
 */
export class PBTRunner {
  private readonly config: PBTRunnerConfig;

  /**
   * Create a new PBT runner.
   *
   * @param config - Runner configuration options
   */
  constructor(config: Partial<PBTRunnerConfig> = {}) {
    this.config = { ...DEFAULT_PBT_RUNNER_CONFIG, ...config };
  }

  /**
   * Run property tests for a skill.
   *
   * @param options - Property test options
   * @param options.skillId - Skill identifier
   * @param options.properties - Property definitions from skill spec
   * @param options.inputGenerator - Fast-check input generator
   * @param options.executor - Skill execution function
   * @param options.predicates - Property verification predicates
   * @returns PBT run result
   */
  async runProperties(options: {
    skillId: string;
    properties: PropertyDefinition[];
    inputGenerator: fc.Arbitrary<Record<string, unknown>>;
    executor: SkillExecutor;
    predicates: Record<string, PropertyPredicate>;
    parameters?: Record<string, ParameterDefinition>;
  }): Promise<PBTRunResult> {
    const startTime = Date.now();
    const propertyResults: PropertyTestResult[] = [];
    let totalTestCases = 0;

    // Skip validation if disabled
    if (this.config.skipValidation) {
      return {
        skillId: options.skillId,
        passed: true,
        propertyResults: [],
        totalTestCases: 0,
        totalDurationMs: Date.now() - startTime,
        skipped: true,
        skipReason: "Property-based testing is disabled",
      };
    }

    // Filter to testable properties
    const testableProperties = options.properties.filter((p) => p.testable);

    if (testableProperties.length === 0) {
      return {
        skillId: options.skillId,
        passed: true,
        propertyResults: [],
        totalTestCases: 0,
        totalDurationMs: Date.now() - startTime,
        skipped: true,
        skipReason: "No testable properties defined",
      };
    }

    // Run each property test
    for (const prop of testableProperties) {
      const predicate = options.predicates[prop.name];
      if (!predicate) {
        propertyResults.push({
          propertyName: prop.name,
          passed: false,
          testCasesRun: 0,
          errorMessage: `No predicate defined for property "${prop.name}"`,
          durationMs: 0,
        });
        continue;
      }

      const result = await this.runSingleProperty(
        prop,
        options.inputGenerator,
        options.executor,
        predicate,
        options.skillId
      );

      propertyResults.push(result);
      totalTestCases += result.testCasesRun;
    }

    const totalDurationMs = Date.now() - startTime;
    const allPassed = propertyResults.every((r) => r.passed);

    return {
      skillId: options.skillId,
      passed: allPassed,
      propertyResults,
      totalTestCases,
      totalDurationMs,
      skipped: false,
    };
  }

  /**
   * Run a single property test.
   *
   * @param property - Property definition
   * @param inputGenerator - Input generator
   * @param executor - Skill executor
   * @param predicate - Property predicate
   * @param skillId - Skill identifier, used to build evidence test IDs
   * @returns Property test result
   */
  private async runSingleProperty(
    property: PropertyDefinition,
    inputGenerator: fc.Arbitrary<Record<string, unknown>>,
    executor: SkillExecutor,
    predicate: PropertyPredicate,
    skillId: string
  ): Promise<PropertyTestResult> {
    const startTime = Date.now();

    const fcParams: fc.Parameters<[Record<string, unknown>]> = {
      numRuns: this.config.numRuns,
      ...(this.config.seed !== undefined ? { seed: this.config.seed } : {}),
    };

    const recorder = this.config.evidenceRecorder;

    const propertyTest = fc.asyncProperty(inputGenerator, async (input) => {
      if (!recorder) {
        return withTimeout(
          (async () => {
            const output = await executor(input);
            return predicate(input, output);
          })(),
          this.config.timeoutMs,
          property.name
        );
      }

      // Evidence capture: record the input, output and outcome of this execution.
      const started = Date.now();
      let output: unknown;
      let holds = false;
      let failure: { error: unknown } | undefined;
      try {
        holds = await withTimeout(
          (async () => {
            output = await executor(input);
            return predicate(input, output);
          })(),
          this.config.timeoutMs,
          property.name
        );
      } catch (error) {
        failure = { error };
      }

      try {
        await recorder.recordExecution({
          testId: `${skillId}/${property.name}`,
          testName: property.name,
          inputs: input,
          output,
          expected: { property: property.name, description: property.description },
          passed: failure === undefined && holds,
          ...(failure !== undefined ? { error: failure.error } : {}),
          durationMs: Date.now() - started,
        });
      } catch {
        // Evidence recording must never affect test execution (Requirement 6.5).
      }

      if (failure !== undefined) {
        throw failure.error;
      }
      return holds;
    });

    try {
      // fc.check reports failures as data (with the shrunk counterexample)
      // instead of throwing, so the minimal failing example is preserved.
      const details = await fc.check(propertyTest, fcParams);

      if (!details.failed) {
        return {
          propertyName: property.name,
          passed: true,
          testCasesRun: details.numRuns,
          seed: details.seed,
          durationMs: Date.now() - startTime,
        };
      }

      const thrown = details.errorInstance;
      const errorMessage =
        thrown instanceof Error
          ? `Property "${property.name}" threw: ${thrown.message}`
          : `Property "${property.name}" violated`;

      return {
        propertyName: property.name,
        passed: false,
        testCasesRun: details.numRuns,
        failingExample: details.counterexample?.[0],
        errorMessage,
        seed: details.seed,
        durationMs: Date.now() - startTime,
      };
    } catch (error) {
      // Errors raised by fast-check itself (e.g. invalid generator constraints)
      return {
        propertyName: property.name,
        passed: false,
        testCasesRun: 0,
        errorMessage: `Property "${property.name}" could not run: ${
          error instanceof Error ? error.message : String(error)
        }`,
        durationMs: Date.now() - startTime,
      };
    }
  }

  /**
   * Run property tests with custom generators per property.
   *
   * @param options - Property test options with custom generators
   * @returns PBT run result
   */
  async runWithCustomGenerators(options: {
    skillId: string;
    properties: PropertyDefinition[];
    generators: Record<string, fc.Arbitrary<Record<string, unknown>>>;
    executor: SkillExecutor;
    predicates: Record<string, PropertyPredicate>;
  }): Promise<PBTRunResult> {
    const startTime = Date.now();
    const propertyResults: PropertyTestResult[] = [];
    let totalTestCases = 0;

    if (this.config.skipValidation) {
      return {
        skillId: options.skillId,
        passed: true,
        propertyResults: [],
        totalTestCases: 0,
        totalDurationMs: Date.now() - startTime,
        skipped: true,
        skipReason: "Property-based testing is disabled",
      };
    }

    const testableProperties = options.properties.filter((p) => p.testable);

    for (const prop of testableProperties) {
      const generator = options.generators[prop.name];
      const predicate = options.predicates[prop.name];

      if (!generator) {
        propertyResults.push({
          propertyName: prop.name,
          passed: false,
          testCasesRun: 0,
          errorMessage: `No generator defined for property "${prop.name}"`,
          durationMs: 0,
        });
        continue;
      }

      if (!predicate) {
        propertyResults.push({
          propertyName: prop.name,
          passed: false,
          testCasesRun: 0,
          errorMessage: `No predicate defined for property "${prop.name}"`,
          durationMs: 0,
        });
        continue;
      }

      const result = await this.runSingleProperty(
        prop,
        generator,
        options.executor,
        predicate,
        options.skillId
      );
      propertyResults.push(result);
      totalTestCases += result.testCasesRun;
    }

    return {
      skillId: options.skillId,
      passed: propertyResults.every((r) => r.passed),
      propertyResults,
      totalTestCases,
      totalDurationMs: Date.now() - startTime,
      skipped: false,
    };
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

/**
 * Create a PBT runner with default configuration.
 *
 * @param config - Optional partial configuration
 * @returns Configured PBT runner
 */
export function createPBTRunner(config: Partial<PBTRunnerConfig> = {}): PBTRunner {
  return new PBTRunner(config);
}

/**
 * Run property tests for a parsed skill specification.
 *
 * Loads the property definitions and parameter constraints from the spec's
 * frontmatter, generates inputs within those constraints, and executes the
 * skill with each generated input.
 *
 * @param spec - Parsed skill specification (or its frontmatter)
 * @param executor - Skill execution function
 * @param predicates - Property verification predicates keyed by property name
 * @param config - Optional runner configuration
 * @returns PBT run result
 */
export async function runSkillSpecProperties(
  spec: SkillAST | FrontmatterMetadata,
  executor: SkillExecutor,
  predicates: Record<string, PropertyPredicate>,
  config: Partial<PBTRunnerConfig> = {}
): Promise<PBTRunResult> {
  const frontmatter = "frontmatter" in spec ? spec.frontmatter : spec;
  return runPropertyTests(
    frontmatter.id,
    frontmatter.properties ?? [],
    frontmatter.parameters ?? {},
    executor,
    predicates,
    config
  );
}

/**
 * Run property tests for a skill with minimal setup.
 *
 * @param skillId - Skill identifier
 * @param properties - Property definitions
 * @param parameters - Parameter definitions for input generation
 * @param executor - Skill execution function
 * @param predicates - Property verification predicates
 * @param config - Optional runner configuration
 * @returns PBT run result
 */
export async function runPropertyTests(
  skillId: string,
  properties: PropertyDefinition[],
  parameters: Record<string, ParameterDefinition>,
  executor: SkillExecutor,
  predicates: Record<string, PropertyPredicate>,
  config: Partial<PBTRunnerConfig> = {}
): Promise<PBTRunResult> {
  const runner = new PBTRunner(config);
  const inputGenerator =
    Object.keys(parameters).length > 0
      ? createInputGenerator(parameters)
      : createDefaultInputGenerator();

  return runner.runProperties({
    skillId,
    properties,
    inputGenerator,
    executor,
    predicates,
    parameters,
  });
}
