/**
 * JSON Schema Generator for MCP Tool Input Validation.
 *
 * Builds JSON Schema draft-07 definitions from skill parameters
 * for MCP tool inputSchema validation.
 *
 * Implements Task 2.4.2: Create schema generator
 * - Build JSON Schema definitions for tool input validation
 * - Support dynamic parameter schemas from skill specifications
 *
 * @module synthesis/schema_generator
 * @see Requirements 2.2
 */
import type { ParameterDefinition, FrontmatterMetadata } from "./types.js";
/**
 * JSON Schema draft-07 compatible schema definition.
 */
export interface JSONSchema {
    $schema?: string;
    $ref?: string;
    $id?: string;
    title?: string;
    description?: string;
    type?: string | string[];
    properties?: Record<string, JSONSchema>;
    required?: string[];
    additionalProperties?: boolean;
    items?: JSONSchema | JSONSchema[];
    minItems?: number;
    maxItems?: number;
    enum?: (string | number | boolean | null)[];
    const?: unknown;
    pattern?: string;
    minLength?: number;
    maxLength?: number;
    minimum?: number;
    maximum?: number;
    exclusiveMinimum?: number;
    exclusiveMaximum?: number;
    multipleOf?: number;
    format?: string;
    default?: unknown;
    examples?: unknown[];
    allOf?: JSONSchema[];
    anyOf?: JSONSchema[];
    oneOf?: JSONSchema[];
    not?: JSONSchema;
    definitions?: Record<string, JSONSchema>;
    $defs?: Record<string, JSONSchema>;
}
/**
 * MCP Tool inputSchema format.
 */
export interface MCPToolInputSchema {
    name: string;
    description: string;
    inputSchema: JSONSchema;
}
/**
 * Result of schema generation.
 */
export interface SchemaGenerationResult {
    /** Generated JSON Schema */
    schema: JSONSchema;
    /** List of parameter names that were processed */
    processedParams: string[];
    /** Any warnings during generation */
    warnings: SchemaWarning[];
}
/**
 * Warning during schema generation.
 */
export interface SchemaWarning {
    paramName: string;
    message: string;
    code: string;
}
/**
 * Configuration options for schema generator.
 */
export interface SchemaGeneratorConfig {
    /** Include $schema declaration in output */
    includeSchemaDeclaration: boolean;
    /** Allow additional properties beyond defined parameters */
    additionalProperties: boolean;
    /** Default type for parameters without explicit type */
    defaultType: string;
    /** Custom type mappings */
    customTypeMappings?: Record<string, string>;
}
/**
 * Default schema generator configuration.
 */
export declare const DEFAULT_SCHEMA_GENERATOR_CONFIG: SchemaGeneratorConfig;
/**
 * Generator for JSON Schema definitions from skill parameters.
 *
 * Converts ParameterDefinition objects into valid JSON Schema draft-07
 * definitions suitable for MCP tool inputSchema validation.
 *
 * @example
 * ```typescript
 * const generator = new SchemaGenerator();
 * const result = generator.generateFromMetadata(metadata);
 * console.log(result.schema);
 * // {
 * //   "$schema": "https://json-schema.org/draft-07/schema#",
 * //   "type": "object",
 * //   "properties": { ... },
 * //   "required": [ ... ]
 * // }
 * ```
 */
export declare class SchemaGenerator {
    private readonly config;
    /**
     * Create a new schema generator.
     *
     * @param config - Generator configuration options
     */
    constructor(config?: Partial<SchemaGeneratorConfig>);
    /**
     * Generate JSON Schema from skill metadata.
     *
     * @param metadata - Parsed frontmatter metadata from a skill specification
     * @returns Schema generation result with the JSON Schema definition
     */
    generateFromMetadata(metadata: FrontmatterMetadata): SchemaGenerationResult;
    /**
     * Generate JSON Schema from parameter definitions.
     *
     * @param parameters - Record of parameter name to parameter definition
     * @returns Schema generation result with the JSON Schema definition
     */
    generateFromParameters(parameters: Record<string, ParameterDefinition>): SchemaGenerationResult;
    /**
     * Generate MCP tool inputSchema from skill metadata.
     *
     * @param metadata - Parsed frontmatter metadata from a skill specification
     * @returns MCP tool schema with name, description, and inputSchema
     */
    generateMCPToolSchema(metadata: FrontmatterMetadata): MCPToolInputSchema;
    /**
     * Generate a single property schema from a parameter definition.
     *
     * @param paramDef - Parameter definition to convert
     * @param warnings - Array to collect warnings during generation
     * @returns JSON Schema for the property
     */
    generatePropertySchema(paramDef: ParameterDefinition, warnings?: SchemaWarning[]): JSONSchema;
    /**
     * Extract the element type from array notation such as "string[]",
     * "array<string>" or "list<integer>". Returns undefined for bare
     * "array"/"list" or when a custom mapping overrides the type.
     */
    private getArrayElementType;
    /**
     * Map a skill parameter type to a JSON Schema type.
     *
     * @param paramType - The skill parameter type string
     * @param paramName - Parameter name for warning messages
     * @param warnings - Array to collect warnings
     * @returns JSON Schema type string
     */
    private mapType;
}
/**
 * Generate JSON Schema from skill parameters with default configuration.
 *
 * @param parameters - Record of parameter name to parameter definition
 * @returns JSON Schema draft-07 definition
 */
export declare function generateSchema(parameters: Record<string, ParameterDefinition>): JSONSchema;
/**
 * Generate JSON Schema from skill metadata with default configuration.
 *
 * @param metadata - Parsed frontmatter metadata from a skill specification
 * @returns JSON Schema draft-07 definition
 */
export declare function generateSchemaFromMetadata(metadata: FrontmatterMetadata): JSONSchema;
/**
 * Generate MCP tool schema from skill metadata.
 *
 * @param metadata - Parsed frontmatter metadata from a skill specification
 * @returns MCP tool schema with name, description, and inputSchema
 */
export declare function generateMCPToolSchema(metadata: FrontmatterMetadata): MCPToolInputSchema;
/**
 * Validate that a schema is valid JSON Schema draft-07.
 *
 * @param schema - Schema to validate
 * @returns True if the schema is structurally valid
 */
export declare function isValidSchema(schema: JSONSchema): boolean;
//# sourceMappingURL=schema_generator.d.ts.map