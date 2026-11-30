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

import type {
  BodyNode,
  CrossRuntimeConfig,
  GenerationType,
  ParameterDefinition,
  SkillAST,
  SkillType,
} from "./types.js";

// ============================================================================
// Types
// ============================================================================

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
  evaluations?:
    | Array<{
        sampleInput: Record<string, unknown>;
        expectedBehavior: string;
      }>
    | undefined;
  /** Property definitions for PBT */
  properties?:
    | Array<{
        name: string;
        description: string;
        testable: boolean;
        invariant?: string | undefined;
      }>
    | undefined;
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

// ============================================================================
// Default Configuration
// ============================================================================

/**
 * Default artifact generator configuration.
 */
export const DEFAULT_ARTIFACT_GENERATOR_CONFIG: ArtifactGeneratorConfig = {
  includePython: true,
  includeTypeScript: true,
  includeIR: true,
  outputDir: "./generated",
  addTimestamps: true,
};

// ============================================================================
// Artifact Generator Implementation
// ============================================================================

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
export class ArtifactGenerator {
  private readonly config: ArtifactGeneratorConfig;

  /**
   * Create a new artifact generator.
   *
   * @param config - Generator configuration options
   */
  constructor(config: Partial<ArtifactGeneratorConfig> = {}) {
    this.config = { ...DEFAULT_ARTIFACT_GENERATOR_CONFIG, ...config };
  }

  /**
   * Generate artifacts from a parsed skill AST.
   *
   * @param ast - Parsed skill AST
   * @returns Generation result with all artifacts
   */
  generate(ast: SkillAST): GenerationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const artifacts: GeneratedArtifact[] = [];

    // Validate AST
    if (!ast.isValid) {
      return {
        isSuccess: false,
        artifacts: [],
        ir: null,
        errors: ["Cannot generate artifacts from invalid AST"],
        warnings: [],
      };
    }

    // Create intermediate representation
    const ir = this.createIntermediateRepresentation(ast);

    // Generate IR file
    if (this.config.includeIR) {
      const irArtifact = this.generateIRArtifact(ir);
      artifacts.push(irArtifact);
    }

    // Determine target runtimes
    const runtimes = this.resolveTargetRuntimes(ast);

    // Generate Python artifacts
    if (this.config.includePython && runtimes.includes("python")) {
      const pythonArtifacts = this.generatePythonArtifacts(ir);
      artifacts.push(...pythonArtifacts);
    }

    // Generate TypeScript artifacts
    if (this.config.includeTypeScript && runtimes.includes("typescript")) {
      const tsArtifacts = this.generateTypeScriptArtifacts(ir);
      artifacts.push(...tsArtifacts);
    }

    return {
      isSuccess: true,
      artifacts,
      ir,
      errors,
      warnings,
    };
  }

  /**
   * Generate artifacts from an intermediate representation.
   *
   * @param ir - Intermediate representation
   * @returns Generation result with all artifacts
   */
  generateFromIR(ir: IntermediateRepresentation): GenerationResult {
    const artifacts: GeneratedArtifact[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Generate IR file
    if (this.config.includeIR) {
      const irArtifact = this.generateIRArtifact(ir);
      artifacts.push(irArtifact);
    }

    // Generate Python artifacts
    if (this.config.includePython) {
      const pythonArtifacts = this.generatePythonArtifacts(ir);
      artifacts.push(...pythonArtifacts);
    }

    // Generate TypeScript artifacts
    if (this.config.includeTypeScript) {
      const tsArtifacts = this.generateTypeScriptArtifacts(ir);
      artifacts.push(...tsArtifacts);
    }

    return {
      isSuccess: true,
      artifacts,
      ir,
      errors,
      warnings,
    };
  }

  // ========================================================================
  // Intermediate Representation
  // ========================================================================

  /**
   * Create an intermediate representation from a skill AST.
   */
  private createIntermediateRepresentation(ast: SkillAST): IntermediateRepresentation {
    // Extract code blocks from body
    const codeBlocks = ast.body
      .filter((node): node is { type: "code-block"; language: string | null; content: string } =>
        node.type === "code-block"
      )
      .map((node) => ({
        language: node.language,
        content: node.content,
      }));

    const ir: IntermediateRepresentation = {
      id: ast.frontmatter.id,
      name: ast.frontmatter.name,
      description: ast.frontmatter.description,
      skillType: ast.skillType,
      generationStrategy: ast.generationStrategy,
      parameters: ast.frontmatter.parameters ?? {},
      version: "1.0.0",
      generatedAt: new Date().toISOString(),
      triggers: ast.frontmatter.triggers,
      evaluations: ast.frontmatter.evaluations,
      properties: ast.frontmatter.properties,
      crossRuntime: ast.frontmatter.crossRuntime,
      body: ast.body,
      codeBlocks,
    };

    return ir;
  }

  /**
   * Generate the IR artifact (JSON file).
   */
  private generateIRArtifact(ir: IntermediateRepresentation): GeneratedArtifact {
    const content = JSON.stringify(ir, null, 2);
    return {
      name: ir.id,
      extension: ".ir.json",
      content,
      runtime: "ir",
      path: `${this.config.outputDir}/${ir.id}/${ir.id}.ir.json`,
    };
  }

  // ========================================================================
  // Python Artifact Generation
  // ========================================================================

  /**
   * Generate Python executable artifacts.
   */
  private generatePythonArtifacts(ir: IntermediateRepresentation): GeneratedArtifact[] {
    const artifacts: GeneratedArtifact[] = [];

    // Main skill module
    const mainModule = this.generatePythonMainModule(ir);
    artifacts.push(mainModule);

    // Types module if parameters exist
    if (Object.keys(ir.parameters).length > 0) {
      const typesModule = this.generatePythonTypesModule(ir);
      artifacts.push(typesModule);
    }

    return artifacts;
  }

  /**
   * Generate the main Python module for a skill.
   */
  private generatePythonMainModule(ir: IntermediateRepresentation): GeneratedArtifact {
    const lines: string[] = [];

    // Header
    const header = this.config.templates?.python?.header ?? this.getDefaultPythonHeader(ir);
    lines.push(header);

    // Timestamp
    if (this.config.addTimestamps) {
      lines.push(`# Generated: ${ir.generatedAt}`);
      lines.push(`# IR Version: ${ir.version}`);
      lines.push("");
    }

    // Imports
    const customImports = this.config.templates?.python?.imports ?? [];
    lines.push("from __future__ import annotations");
    lines.push("from dataclasses import dataclass, field");
    lines.push("from typing import Any, Dict, List, Optional");
    for (const imp of customImports) {
      lines.push(imp);
    }
    lines.push("");

    // Module docstring
    lines.push('"""');
    lines.push(`${ir.name}`);
    lines.push("");
    lines.push(ir.description);
    lines.push("");
    lines.push(`Skill Type: ${ir.skillType}`);
    lines.push(`Generation Strategy: ${ir.generationStrategy}`);
    lines.push('"""');
    lines.push("");

    // Parameter types
    if (Object.keys(ir.parameters).length > 0) {
      lines.push(this.generatePythonDataclass(ir));
      lines.push("");
    }

    // Main execute function
    lines.push(this.generatePythonExecuteFunction(ir));
    lines.push("");

    // Helper functions based on skill type
    lines.push(...this.generatePythonHelpers(ir));

    // Footer
    const footer = this.config.templates?.python?.footer;
    if (footer) {
      lines.push(footer);
      lines.push("");
    }

    // Main entry point
    lines.push('if __name__ == "__main__":');
    lines.push("    import json");
    lines.push("    import sys");
    lines.push("");
    lines.push("    # Read input from stdin or arguments");
    lines.push("    if len(sys.argv) > 1:");
    lines.push("        params = json.loads(sys.argv[1])");
    lines.push("    else:");
    lines.push("        params = json.load(sys.stdin)");
    lines.push("");
    lines.push("    result = execute(params)");
    lines.push("    print(json.dumps(result, indent=2))");

    return {
      name: ir.id,
      extension: ".py",
      content: lines.join("\n"),
      runtime: "python",
      path: `${this.config.outputDir}/${ir.id}/${ir.id}.py`,
    };
  }

  /**
   * Generate Python types module for parameter definitions.
   */
  private generatePythonTypesModule(ir: IntermediateRepresentation): GeneratedArtifact {
    const lines: string[] = [];

    lines.push('"""');
    lines.push(`Type definitions for ${ir.name}`);
    lines.push('"""');
    lines.push("");
    lines.push("from __future__ import annotations");
    lines.push("from dataclasses import dataclass, field");
    lines.push("from typing import Any, Dict, List, Optional, Union");
    lines.push("");

    // Generate type aliases for each parameter
    for (const [name, param] of Object.entries(ir.parameters)) {
      const pythonType = this.mapToPythonType(param.type);
      lines.push(`# ${param.description ?? `${name} parameter`}`);
      lines.push(`${name.toUpperCase()}_TYPE = ${pythonType}`);
      lines.push("");
    }

    // Generate the params dataclass
    lines.push("@dataclass");
    lines.push(`class ${this.toPascalCase(ir.id)}Params:`);
    lines.push('    """Parameters for the skill."""');
    lines.push("");

    for (const [name, param] of this.orderParametersForDataclass(ir.parameters)) {
      const pythonType = this.mapToPythonType(param.type);
      const fieldDefault =
        param.default !== undefined
          ? this.isMutableDefault(param.default)
            ? ` = field(default_factory=lambda: ${this.toPythonLiteral(param.default)})`
            : ` = field(default=${this.toPythonLiteral(param.default)})`
          : param.required
            ? ""
            : " = field(default=None)";
      lines.push(`    ${name}: ${pythonType}${fieldDefault}`);
    }
    lines.push("");

    return {
      name: `${ir.id}_types`,
      extension: ".py",
      content: lines.join("\n"),
      runtime: "python",
      path: `${this.config.outputDir}/${ir.id}/${ir.id}_types.py`,
    };
  }

  /**
   * Generate Python dataclass for parameters.
   */
  private generatePythonDataclass(ir: IntermediateRepresentation): string {
    const lines: string[] = [];

    lines.push("@dataclass");
    lines.push(`class ${this.toPascalCase(ir.id)}Input:`);
    lines.push('    """Input parameters for the skill."""');
    lines.push("");

    for (const [name, param] of this.orderParametersForDataclass(ir.parameters)) {
      const pythonType = this.mapToPythonType(param.type);
      const defaultVal =
        param.default !== undefined
          ? this.isMutableDefault(param.default)
            ? ` = field(default_factory=lambda: ${this.toPythonLiteral(param.default)})`
            : ` = ${this.toPythonLiteral(param.default)}`
          : param.required
            ? ""
            : " = None";
      lines.push(`    ${name}: ${pythonType}${defaultVal}`);
    }

    return lines.join("\n");
  }

  /**
   * Generate the main execute function for Python.
   */
  private generatePythonExecuteFunction(ir: IntermediateRepresentation): string {
    const lines: string[] = [];

    lines.push("def execute(params: Dict[str, Any]) -> Dict[str, Any]:");
    lines.push('    """');
    lines.push("    Execute the skill with the given parameters.");
    lines.push("");
    lines.push("    Args:");
    lines.push("        params: Input parameters for the skill");
    lines.push("");
    lines.push("    Returns:");
    lines.push("        Execution result as a dictionary");
    lines.push('    """');
    lines.push("");

    // Validate required parameters
    lines.push("    # Validate required parameters");
    for (const [name, param] of Object.entries(ir.parameters)) {
      if (param.required) {
        lines.push(`    if "${name}" not in params:`);
        lines.push(`        raise ValueError("Missing required parameter: ${name}")`);
      }
    }
    lines.push("");

    // Extract parameters
    lines.push("    # Extract parameters");
    for (const [name, param] of Object.entries(ir.parameters)) {
      const defaultExpr =
        param.default !== undefined ? this.toPythonLiteral(param.default) : "None";
      lines.push(`    ${name} = params.get("${name}", ${defaultExpr})`);
    }
    lines.push("");

    // Skill-type specific implementation stub
    lines.push(`    # TODO: Implement ${ir.generationStrategy} logic`);
    lines.push(`    # Skill type: ${ir.skillType}`);
    lines.push("");
    lines.push("    result: Dict[str, Any] = {");
    lines.push('        "success": True,');
    lines.push('        "message": "Skill executed successfully",');
    lines.push('        "data": {}');
    lines.push("    }");
    lines.push("");
    lines.push("    return result");

    return lines.join("\n");
  }

  /**
   * Generate Python helper functions based on skill type.
   */
  private generatePythonHelpers(ir: IntermediateRepresentation): string[] {
    const lines: string[] = [];

    switch (ir.skillType) {
      case "cloud-infrastructure":
        lines.push("def validate_resource(resource: Dict[str, Any]) -> bool:");
        lines.push('    """Validate a cloud resource configuration."""');
        lines.push("    # TODO: Implement resource validation");
        lines.push("    return True");
        lines.push("");
        break;
      case "narrative":
        lines.push("def generate_content(context: Dict[str, Any]) -> str:");
        lines.push('    """Generate narrative content based on context."""');
        lines.push("    # TODO: Implement content generation");
        lines.push('    return ""');
        lines.push("");
        break;
      case "data-processing":
        lines.push("def transform_data(data: Any, schema: Dict[str, Any]) -> Any:");
        lines.push('    """Transform data according to schema."""');
        lines.push("    # TODO: Implement data transformation");
        lines.push("    return data");
        lines.push("");
        break;
      case "api-client":
        lines.push(
          "def make_request(endpoint: str, params: Dict[str, Any]) -> Dict[str, Any]:"
        );
        lines.push('    """Make an API request to the specified endpoint."""');
        lines.push("    # TODO: Implement API request");
        lines.push("    return {}");
        lines.push("");
        break;
    }

    return lines;
  }

  /**
   * Get the default Python header.
   */
  private getDefaultPythonHeader(ir: IntermediateRepresentation): string {
    const lines: string[] = [];

    lines.push("#!/usr/bin/env python3");
    lines.push('"""');
    lines.push(`${ir.name}`);
    lines.push("");
    lines.push(`Auto-generated by SkillForge Artifact Generator`);
    lines.push(`Skill ID: ${ir.id}`);
    lines.push('"""');

    return lines.join("\n");
  }

  // ========================================================================
  // TypeScript Artifact Generation
  // ========================================================================

  /**
   * Generate TypeScript executable artifacts.
   */
  private generateTypeScriptArtifacts(ir: IntermediateRepresentation): GeneratedArtifact[] {
    const artifacts: GeneratedArtifact[] = [];

    // Main skill module
    const mainModule = this.generateTypeScriptMainModule(ir);
    artifacts.push(mainModule);

    // Types module
    const typesModule = this.generateTypeScriptTypesModule(ir);
    artifacts.push(typesModule);

    return artifacts;
  }

  /**
   * Generate the main TypeScript module for a skill.
   */
  private generateTypeScriptMainModule(ir: IntermediateRepresentation): GeneratedArtifact {
    const lines: string[] = [];

    // Header
    const header =
      this.config.templates?.typescript?.header ?? this.getDefaultTypeScriptHeader(ir);
    lines.push(header);

    // Timestamp
    if (this.config.addTimestamps) {
      lines.push(`// Generated: ${ir.generatedAt}`);
      lines.push(`// IR Version: ${ir.version}`);
      lines.push("");
    }

    // Imports
    const customImports = this.config.templates?.typescript?.imports ?? [];
    const inputType = `${this.toPascalCase(ir.id)}Input`;
    const outputType = `${this.toPascalCase(ir.id)}Output`;
    lines.push(
      `import type { ${inputType}, ${outputType} } from "./${ir.id}_types.js";`
    );
    for (const imp of customImports) {
      lines.push(imp);
    }
    lines.push("");

    // Module documentation
    lines.push("/**");
    lines.push(` * ${ir.name}`);
    lines.push(" *");
    lines.push(` * ${ir.description}`);
    lines.push(" *");
    lines.push(` * Skill Type: ${ir.skillType}`);
    lines.push(` * Generation Strategy: ${ir.generationStrategy}`);
    lines.push(" */");
    lines.push("");

    // Main execute function
    lines.push(this.generateTypeScriptExecuteFunction(ir));
    lines.push("");

    // Helper functions based on skill type
    lines.push(...this.generateTypeScriptHelpers(ir));

    // Footer
    const footer = this.config.templates?.typescript?.footer;
    if (footer) {
      lines.push(footer);
      lines.push("");
    }

    // Default export
    lines.push(`export default { execute, id: "${ir.id}", name: "${ir.name}" };`);

    return {
      name: ir.id,
      extension: ".ts",
      content: lines.join("\n"),
      runtime: "typescript",
      path: `${this.config.outputDir}/${ir.id}/${ir.id}.ts`,
    };
  }

  /**
   * Generate TypeScript types module.
   */
  private generateTypeScriptTypesModule(ir: IntermediateRepresentation): GeneratedArtifact {
    const lines: string[] = [];

    lines.push("/**");
    lines.push(` * Type definitions for ${ir.name}`);
    lines.push(" */");
    lines.push("");

    // Input interface
    lines.push("/**");
    lines.push(" * Input parameters for the skill.");
    lines.push(" */");
    lines.push(`export interface ${this.toPascalCase(ir.id)}Input {`);
    for (const [name, param] of Object.entries(ir.parameters)) {
      const tsType = this.mapToTypeScriptType(param.type);
      const optional = param.required ? "" : "?";
      const description = param.description ? `  /** ${param.description} */\n` : "";
      lines.push(`${description}  ${name}${optional}: ${tsType};`);
    }
    lines.push("}");
    lines.push("");

    // Output interface
    lines.push("/**");
    lines.push(" * Output from skill execution.");
    lines.push(" */");
    lines.push(`export interface ${this.toPascalCase(ir.id)}Output {`);
    lines.push("  /** Whether execution was successful */");
    lines.push("  success: boolean;");
    lines.push("  /** Human-readable message */");
    lines.push("  message: string;");
    lines.push("  /** Execution result data */");
    lines.push("  data: Record<string, unknown>;");
    lines.push("  /** Error details if execution failed */");
    lines.push("  error?: string;");
    lines.push("}");
    lines.push("");

    // Parameter types export
    lines.push("/**");
    lines.push(" * Parameter definitions for type introspection.");
    lines.push(" */");
    lines.push(`export const ${this.toPascalCase(ir.id)}Parameters = {`);
    for (const [name, param] of Object.entries(ir.parameters)) {
      lines.push(`  ${name}: {`);
      lines.push(`    type: "${param.type}" as const,`);
      if (param.description) {
        lines.push(`    description: ${JSON.stringify(param.description)},`);
      }
      lines.push(`    required: ${param.required ?? false},`);
      if (param.default !== undefined) {
        lines.push(`    default: ${JSON.stringify(param.default)},`);
      }
      lines.push("  },");
    }
    lines.push("} as const;");
    lines.push("");

    return {
      name: `${ir.id}_types`,
      extension: ".ts",
      content: lines.join("\n"),
      runtime: "typescript",
      path: `${this.config.outputDir}/${ir.id}/${ir.id}_types.ts`,
    };
  }

  /**
   * Generate the main execute function for TypeScript.
   */
  private generateTypeScriptExecuteFunction(ir: IntermediateRepresentation): string {
    const lines: string[] = [];
    const inputType = `${this.toPascalCase(ir.id)}Input`;
    const outputType = `${this.toPascalCase(ir.id)}Output`;

    lines.push("/**");
    lines.push(" * Execute the skill with the given parameters.");
    lines.push(" *");
    lines.push(" * @param params - Input parameters for the skill");
    lines.push(" * @returns Execution result");
    lines.push(" */");
    lines.push(`export async function execute(params: ${inputType}): Promise<${outputType}> {`);

    // Validate required parameters
    lines.push("  // Validate required parameters");
    for (const [name, param] of Object.entries(ir.parameters)) {
      if (param.required) {
        lines.push(`  if (params.${name} === undefined) {`);
        lines.push(`    throw new Error("Missing required parameter: ${name}");`);
        lines.push("  }");
      }
    }
    lines.push("");

    // Extract parameters
    lines.push("  // Extract parameters");
    for (const [name, param] of Object.entries(ir.parameters)) {
      const defaultValue =
        param.default !== undefined ? JSON.stringify(param.default) : "undefined";
      lines.push(`  const ${name} = params.${name} ?? ${defaultValue};`);
    }
    lines.push("");

    // Skill-type specific implementation stub
    lines.push(`  // TODO: Implement ${ir.generationStrategy} logic`);
    lines.push(`  // Skill type: ${ir.skillType}`);
    lines.push("");

    // Return statement
    lines.push("  return {");
    lines.push("    success: true,");
    lines.push('    message: "Skill executed successfully",');
    lines.push("    data: {},");
    lines.push("  };");
    lines.push("}");

    return lines.join("\n");
  }

  /**
   * Generate TypeScript helper functions based on skill type.
   */
  private generateTypeScriptHelpers(ir: IntermediateRepresentation): string[] {
    const lines: string[] = [];

    switch (ir.skillType) {
      case "cloud-infrastructure":
        lines.push("/**");
        lines.push(" * Validate a cloud resource configuration.");
        lines.push(" */");
        lines.push(
          "function validateResource(resource: Record<string, unknown>): boolean {"
        );
        lines.push("  // TODO: Implement resource validation");
        lines.push("  return true;");
        lines.push("}");
        lines.push("");
        break;
      case "narrative":
        lines.push("/**");
        lines.push(" * Generate narrative content based on context.");
        lines.push(" */");
        lines.push("function generateContent(context: Record<string, unknown>): string {");
        lines.push("  // TODO: Implement content generation");
        lines.push('  return "";');
        lines.push("}");
        lines.push("");
        break;
      case "data-processing":
        lines.push("/**");
        lines.push(" * Transform data according to schema.");
        lines.push(" */");
        lines.push(
          "function transformData<T>(data: T, schema: Record<string, unknown>): T {"
        );
        lines.push("  // TODO: Implement data transformation");
        lines.push("  return data;");
        lines.push("}");
        lines.push("");
        break;
      case "api-client":
        lines.push("/**");
        lines.push(" * Make an API request to the specified endpoint.");
        lines.push(" */");
        lines.push(
          "async function makeRequest(endpoint: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {"
        );
        lines.push("  // TODO: Implement API request");
        lines.push("  return {};");
        lines.push("}");
        lines.push("");
        break;
    }

    return lines;
  }

  /**
   * Get the default TypeScript header.
   */
  private getDefaultTypeScriptHeader(ir: IntermediateRepresentation): string {
    const lines: string[] = [];

    lines.push("/**");
    lines.push(` * ${ir.name}`);
    lines.push(" *");
    lines.push(` * Auto-generated by SkillForge Artifact Generator`);
    lines.push(` * Skill ID: ${ir.id}`);
    lines.push(" */");

    return lines.join("\n");
  }

  // ========================================================================
  // Utility Methods
  // ========================================================================

  /**
   * Resolve target runtimes from AST configuration.
   */
  private resolveTargetRuntimes(ast: SkillAST): ("python" | "typescript")[] {
    const crossRuntime = ast.frontmatter.crossRuntime;
    if (crossRuntime?.enabled && crossRuntime.runtimes) {
      return crossRuntime.runtimes;
    }
    // Default to both runtimes
    return ["python", "typescript"];
  }

  /**
   * Map a type string to Python type annotation.
   */
  private mapToPythonType(type: string): string {
    const typeMap: Record<string, string> = {
      string: "str",
      number: "float",
      integer: "int",
      boolean: "bool",
      array: "List[Any]",
      object: "Dict[str, Any]",
      any: "Any",
    };

    return typeMap[type.toLowerCase()] ?? "Any";
  }

  /**
   * Map a type string to TypeScript type.
   */
  private mapToTypeScriptType(type: string): string {
    const typeMap: Record<string, string> = {
      string: "string",
      number: "number",
      integer: "number",
      boolean: "boolean",
      array: "unknown[]",
      object: "Record<string, unknown>",
      any: "unknown",
    };

    return typeMap[type.toLowerCase()] ?? "unknown";
  }

  /**
   * Render a JSON-compatible value as a Python literal
   * (true/false/null become True/False/None).
   */
  private toPythonLiteral(value: unknown): string {
    if (value === null || value === undefined) return "None";
    if (typeof value === "boolean") return value ? "True" : "False";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "None";
    if (typeof value === "string") return JSON.stringify(value);
    if (Array.isArray(value)) {
      return `[${value.map((v) => this.toPythonLiteral(v)).join(", ")}]`;
    }
    if (typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>).map(
        ([k, v]) => `${JSON.stringify(k)}: ${this.toPythonLiteral(v)}`
      );
      return `{${entries.join(", ")}}`;
    }
    return "None";
  }

  /**
   * Lists and dicts cannot be plain dataclass defaults in Python.
   */
  private isMutableDefault(value: unknown): boolean {
    return typeof value === "object" && value !== null;
  }

  /**
   * Python dataclasses reject fields without defaults after fields with
   * defaults, so list required parameters first (stable otherwise).
   */
  private orderParametersForDataclass(
    parameters: Record<string, ParameterDefinition>
  ): Array<[string, ParameterDefinition]> {
    const entries = Object.entries(parameters);
    const hasNoDefault = ([, p]: [string, ParameterDefinition]): boolean =>
      p.default === undefined && Boolean(p.required);
    return [...entries.filter(hasNoDefault), ...entries.filter((e) => !hasNoDefault(e))];
  }

  /**
   * Convert kebab-case to PascalCase.
   */
  private toPascalCase(str: string): string {
    return str
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join("");
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

/**
 * Generate artifacts from a skill AST with default configuration.
 *
 * @param ast - Parsed skill AST
 * @returns Generation result with all artifacts
 */
export function generateArtifacts(ast: SkillAST): GenerationResult {
  const generator = new ArtifactGenerator();
  return generator.generate(ast);
}

/**
 * Generate artifacts from an intermediate representation.
 *
 * @param ir - Intermediate representation
 * @returns Generation result with all artifacts
 */
export function generateFromIR(ir: IntermediateRepresentation): GenerationResult {
  const generator = new ArtifactGenerator();
  return generator.generateFromIR(ir);
}

/**
 * Create an intermediate representation from a skill AST.
 *
 * @param ast - Parsed skill AST
 * @returns Intermediate representation
 */
export function createIR(ast: SkillAST): IntermediateRepresentation | null {
  const generator = new ArtifactGenerator();
  return generator.generate(ast).ir;
}
