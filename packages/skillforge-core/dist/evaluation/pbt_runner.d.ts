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
import type { FrontmatterMetadata, ParameterDefinition, PropertyDefinition, SkillAST } from "../synthesis/types.js";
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
export type SkillExecutor<TInput = Record<string, unknown>, TOutput = unknown> = (input: TInput) => TOutput | Promise<TOutput>;
/**
 * Property predicate function type.
 * Takes skill input and output, returns true if property holds.
 */
export type PropertyPredicate<TInput = Record<string, unknown>, TOutput = unknown> = (input: TInput, output: TOutput) => boolean | Promise<boolean>;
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
/**
 * Default configuration for the PBT runner.
 */
export declare const DEFAULT_PBT_RUNNER_CONFIG: PBTRunnerConfig;
/**
 * Creates a fast-check arbitrary generator from a parameter definition.
 *
 * @param param - Parameter definition from skill specification
 * @returns Fast-check arbitrary for the parameter type
 */
export declare function createParameterGenerator(param: ParameterDefinition): fc.Arbitrary<unknown>;
/**
 * Creates a combined input generator from parameter definitions.
 *
 * @param parameters - Record of parameter name to definition
 * @returns Fast-check arbitrary for complete input objects
 */
export declare function createInputGenerator(parameters: Record<string, ParameterDefinition>): fc.Arbitrary<Record<string, unknown>>;
/**
 * Creates a default input generator for skills without explicit parameters.
 *
 * @returns Fast-check arbitrary for generic input objects
 */
export declare function createDefaultInputGenerator(): fc.Arbitrary<Record<string, unknown>>;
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
export declare class PBTRunner {
    private readonly config;
    /**
     * Create a new PBT runner.
     *
     * @param config - Runner configuration options
     */
    constructor(config?: Partial<PBTRunnerConfig>);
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
    runProperties(options: {
        skillId: string;
        properties: PropertyDefinition[];
        inputGenerator: fc.Arbitrary<Record<string, unknown>>;
        executor: SkillExecutor;
        predicates: Record<string, PropertyPredicate>;
        parameters?: Record<string, ParameterDefinition>;
    }): Promise<PBTRunResult>;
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
    private runSingleProperty;
    /**
     * Run property tests with custom generators per property.
     *
     * @param options - Property test options with custom generators
     * @returns PBT run result
     */
    runWithCustomGenerators(options: {
        skillId: string;
        properties: PropertyDefinition[];
        generators: Record<string, fc.Arbitrary<Record<string, unknown>>>;
        executor: SkillExecutor;
        predicates: Record<string, PropertyPredicate>;
    }): Promise<PBTRunResult>;
}
/**
 * Create a PBT runner with default configuration.
 *
 * @param config - Optional partial configuration
 * @returns Configured PBT runner
 */
export declare function createPBTRunner(config?: Partial<PBTRunnerConfig>): PBTRunner;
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
export declare function runSkillSpecProperties(spec: SkillAST | FrontmatterMetadata, executor: SkillExecutor, predicates: Record<string, PropertyPredicate>, config?: Partial<PBTRunnerConfig>): Promise<PBTRunResult>;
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
export declare function runPropertyTests(skillId: string, properties: PropertyDefinition[], parameters: Record<string, ParameterDefinition>, executor: SkillExecutor, predicates: Record<string, PropertyPredicate>, config?: Partial<PBTRunnerConfig>): Promise<PBTRunResult>;
//# sourceMappingURL=pbt_runner.d.ts.map