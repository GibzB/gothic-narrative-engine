/**
 * Artifact Generator for the Synthesis Engine.
 *
 * Produces executable artifacts from intermediate representations,
 * supporting both Python and TypeScript runtimes with cross-runtime
 * compilation capabilities.
 *
 * Implements Task 2.4.3: Create artifact generator
 * - Produce Python executable artifacts
 * - Produce TypeScript executable artifacts
 * - Generate intermediate representation files
 *
 * @module synthesis/artifact_generator
 * @see Requirements 2.2, 2.3
 */
import type { BodyNode, CrossRuntimeConfig, GenerationType, ParameterDefinition, SkillAST, SkillType } from "./types.js";
/**
 * Intermediate representation of a skill for cross-runtime compilation.
 */
export interface IntermediateRepresentation {
    /** Unique identifier for the skill */
    id: string;
    /** Human-readable name */
    name: string;
    /** Description of the skill */
    description: string;
    /** Skill type identifier */
    skillType: SkillType;
    /** Generation strategy */
    generationStrategy: GenerationType;
    /** Input parameters schema */
    parameters: Record<string, ParameterDefinition>;
    /** Version of the IR format */
    version: string;
    /** Timestamp of generation */
    generatedAt: string;
    /** Trigger patterns for the skill */
    triggers?: string[] | undefined;
    /** Evaluation cases for testing */
    evaluations?: Array<{
        sampleInput: Record<string, unknown>;
        expectedBehavior: string;
    }> | undefined;
    /** Property definitions for PBT */
    properties?: Array<{
        name: string;
        description: string;
        testable: boolean;
        invariant?: string | undefined;
    }> | undefined;
    /** Cross-runtime configuration */
    crossRuntime?: CrossRuntimeConfig | undefined;
    /** Body content sections */
    body: BodyNode[];
    /** Code blocks extracted from body */
    codeBlocks: Array<{
        language: string | null;
        content: string;
    }>;
}
/**
 * Generated artifact representing a single output file.
 */
export interface GeneratedArtifact {
    /** File name without extension */
    name: string;
    /** File extension (e.g., ".py", ".ts", ".json") */
    extension: string;
    /** Full content of the file */
    content: string;
    /** Target runtime */
    runtime: "python" | "typescript" | "ir";
    /** Path relative to output directory */
    path: string;
}
/**
 * Result of artifact generation.
 */
export interface GenerationResult {
    /** Whether generation was successful */
    isSuccess: boolean;
    /** Generated artifacts */
    artifacts: GeneratedArtifact[];
    /** Intermediate representation */
    ir: IntermediateRepresentation | null;
    /** Error messages if generation failed */
    errors: string[];
    /** Warning messages */
    warnings: string[];
}
/**
 * Configuration for artifact generation.
 */
export interface ArtifactGeneratorConfig {
    /** Include Python artifacts */
    includePython: boolean;
    /** Include TypeScript artifacts */
    includeTypeScript: boolean;
    /** Include intermediate representation file */
    includeIR: boolean;
    /** Output directory for artifacts */
    outputDir: string;
    /** Add timestamp comments to generated files */
    addTimestamps: boolean;
    /** Custom template overrides */
    templates?: Partial<TemplateOverrides>;
}
/**
 * Template overrides for customizing generated code.
 */
export interface TemplateOverrides {
    python?: {
        header?: string;
        imports?: string[];
        footer?: string;
    };
    typescript?: {
        header?: string;
        imports?: string[];
        footer?: string;
    };
}
/**
 * Default artifact generator configuration.
 */
export declare const DEFAULT_ARTIFACT_GENERATOR_CONFIG: ArtifactGeneratorConfig;
/**
 * Generator for producing executable artifacts from skill specifications.
 *
 * Supports cross-runtime compilation to Python and TypeScript, as well as
 * intermediate representation (IR) files for downstream processing.
 *
 * @example
 * ```typescript
 * const generator = new ArtifactGenerator();
 * const result = generator.generate(ast);
 *
 * for (const artifact of result.artifacts) {
 *   console.log(`Generated: ${artifact.path}${artifact.extension}`);
 * }
 * ```
 */
export declare class ArtifactGenerator {
    private readonly config;
    /**
     * Create a new artifact generator.
     *
     * @param config - Generator configuration options
     */
    constructor(config?: Partial<ArtifactGeneratorConfig>);
    /**
     * Generate artifacts from a parsed skill AST.
     *
     * @param ast - Parsed skill AST
     * @returns Generation result with all artifacts
     */
    generate(ast: SkillAST): GenerationResult;
    /**
     * Generate artifacts from an intermediate representation.
     *
     * @param ir - Intermediate representation
     * @returns Generation result with all artifacts
     */
    generateFromIR(ir: IntermediateRepresentation): GenerationResult;
    /**
     * Create an intermediate representation from a skill AST.
     */
    private createIntermediateRepresentation;
    /**
     * Generate the IR artifact (JSON file).
     */
    private generateIRArtifact;
    /**
     * Generate Python executable artifacts.
     */
    private generatePythonArtifacts;
    /**
     * Generate the main Python module for a skill.
     */
    private generatePythonMainModule;
    /**
     * Generate Python types module for parameter definitions.
     */
    private generatePythonTypesModule;
    /**
     * Generate Python dataclass for parameters.
     */
    private generatePythonDataclass;
    /**
     * Generate the main execute function for Python.
     */
    private generatePythonExecuteFunction;
    /**
     * Generate Python helper functions based on skill type.
     */
    private generatePythonHelpers;
    /**
     * Get the default Python header.
     */
    private getDefaultPythonHeader;
    /**
     * Generate TypeScript executable artifacts.
     */
    private generateTypeScriptArtifacts;
    /**
     * Generate the main TypeScript module for a skill.
     */
    private generateTypeScriptMainModule;
    /**
     * Generate TypeScript types module.
     */
    private generateTypeScriptTypesModule;
    /**
     * Generate the main execute function for TypeScript.
     */
    private generateTypeScriptExecuteFunction;
    /**
     * Generate TypeScript helper functions based on skill type.
     */
    private generateTypeScriptHelpers;
    /**
     * Get the default TypeScript header.
     */
    private getDefaultTypeScriptHeader;
    /**
     * Resolve target runtimes from AST configuration.
     */
    private resolveTargetRuntimes;
    /**
     * Map a type string to Python type annotation.
     */
    private mapToPythonType;
    /**
     * Map a type string to TypeScript type.
     */
    private mapToTypeScriptType;
    /**
     * Render a JSON-compatible value as a Python literal
     * (true/false/null become True/False/None).
     */
    private toPythonLiteral;
    /**
     * Lists and dicts cannot be plain dataclass defaults in Python.
     */
    private isMutableDefault;
    /**
     * Python dataclasses reject fields without defaults after fields with
     * defaults, so list required parameters first (stable otherwise).
     */
    private orderParametersForDataclass;
    /**
     * Convert kebab-case to PascalCase.
     */
    private toPascalCase;
}
/**
 * Generate artifacts from a skill AST with default configuration.
 *
 * @param ast - Parsed skill AST
 * @returns Generation result with all artifacts
 */
export declare function generateArtifacts(ast: SkillAST): GenerationResult;
/**
 * Generate artifacts from an intermediate representation.
 *
 * @param ir - Intermediate representation
 * @returns Generation result with all artifacts
 */
export declare function generateFromIR(ir: IntermediateRepresentation): GenerationResult;
/**
 * Create an intermediate representation from a skill AST.
 *
 * @param ast - Parsed skill AST
 * @returns Intermediate representation
 */
export declare function createIR(ast: SkillAST): IntermediateRepresentation | null;
//# sourceMappingURL=artifact_generator.d.ts.map