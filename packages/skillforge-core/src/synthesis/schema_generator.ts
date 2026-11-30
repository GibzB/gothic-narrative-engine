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

// ============================================================================
// JSON Schema Types
// ============================================================================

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
export const DEFAULT_SCHEMA_GENERATOR_CONFIG: SchemaGeneratorConfig = {
  includeSchemaDeclaration: true,
  additionalProperties: false,
  defaultType: "string",
};

// ============================================================================
// Type Mapping
// ============================================================================

/**
 * Maps skill parameter types to JSON Schema types.
 */
const TYPE_MAPPINGS: Record<string, string> = {
  // Primitive types
  string: "string",
  str: "string",
  integer: "integer",
  int: "integer",
  number: "number",
  float: "number",
  double: "number",
  boolean: "boolean",
  bool: "boolean",
  null: "null",

  // Array types
  array: "array",
  list: "array",

  // Object types
  object: "object",
  map: "object",
  dict: "object",
  record: "object",

  // Special types (map to string by default)
  date: "string",
  datetime: "string",
  uri: "string",
  url: "string",
  email: "string",
  uuid: "string",
  any: "object",
};

/**
 * Maps skill parameter types to JSON Schema format hints.
 */
const FORMAT_MAPPINGS: Record<string, string> = {
  date: "date",
  datetime: "date-time",
  uri: "uri",
  url: "uri",
  email: "email",
  uuid: "uuid",
};

// ============================================================================
// Schema Generator Implementation
// ============================================================================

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
export class SchemaGenerator {
  private readonly config: SchemaGeneratorConfig;

  /**
   * Create a new schema generator.
   *
   * @param config - Generator configuration options
   */
  constructor(config: Partial<SchemaGeneratorConfig> = {}) {
    this.config = { ...DEFAULT_SCHEMA_GENERATOR_CONFIG, ...config };
  }

  /**
   * Generate JSON Schema from skill metadata.
   *
   * @param metadata - Parsed frontmatter metadata from a skill specification
   * @returns Schema generation result with the JSON Schema definition
   */
  generateFromMetadata(metadata: FrontmatterMetadata): SchemaGenerationResult {
    const parameters = metadata.parameters ?? {};
    return this.generateFromParameters(parameters);
  }

  /**
   * Generate JSON Schema from parameter definitions.
   *
   * @param parameters - Record of parameter name to parameter definition
   * @returns Schema generation result with the JSON Schema definition
   */
  generateFromParameters(
    parameters: Record<string, ParameterDefinition>
  ): SchemaGenerationResult {
    const processedParams: string[] = [];
    const warnings: SchemaWarning[] = [];
    const properties: Record<string, JSONSchema> = {};
    const required: string[] = [];

    for (const [paramName, paramDef] of Object.entries(parameters)) {
      const propertySchema = this.generatePropertySchema(paramDef, warnings);
      properties[paramName] = propertySchema;
      processedParams.push(paramName);

      if (paramDef.required === true) {
        required.push(paramName);
      }
    }

    const schema: JSONSchema = {
      type: "object",
      properties,
      additionalProperties: this.config.additionalProperties,
    };

    if (required.length > 0) {
      schema.required = required;
    }

    if (this.config.includeSchemaDeclaration) {
      schema.$schema = "https://json-schema.org/draft-07/schema#";
    }

    return {
      schema,
      processedParams,
      warnings,
    };
  }

  /**
   * Generate MCP tool inputSchema from skill metadata.
   *
   * @param metadata - Parsed frontmatter metadata from a skill specification
   * @returns MCP tool schema with name, description, and inputSchema
   */
  generateMCPToolSchema(metadata: FrontmatterMetadata): MCPToolInputSchema {
    const result = this.generateFromMetadata(metadata);

    return {
      name: metadata.id,
      description: metadata.description,
      inputSchema: result.schema,
    };
  }

  /**
   * Generate a single property schema from a parameter definition.
   *
   * @param paramDef - Parameter definition to convert
   * @param warnings - Array to collect warnings during generation
   * @returns JSON Schema for the property
   */
  generatePropertySchema(
    paramDef: ParameterDefinition,
    warnings: SchemaWarning[] = []
  ): JSONSchema {
    const schema: JSONSchema = {};

    // Map type. "any" is left unconstrained (no "type" keyword).
    const jsonSchemaType = this.mapType(paramDef.type, paramDef.name, warnings);
    if (paramDef.type?.toLowerCase() !== "any") {
      schema.type = jsonSchemaType;
    }

    // Add format hint if applicable
    const format = FORMAT_MAPPINGS[(paramDef.type ?? "").toLowerCase()];
    if (format && jsonSchemaType === "string") {
      schema.format = format;
    }

    // Infer array item schema from notation like "string[]" or "array<integer>"
    if (jsonSchemaType === "array") {
      const elementType = this.getArrayElementType(paramDef.type);
      if (elementType) {
        const items = this.generatePropertySchema(
          { name: paramDef.name, type: elementType },
          warnings
        );
        schema.items = items;
      }
    }

    // Add description
    if (paramDef.description) {
      schema.description = paramDef.description;
    }

    // Add default value
    if (paramDef.default !== undefined) {
      schema.default = paramDef.default;
    }

    // Handle enum values
    if (paramDef.enum && paramDef.enum.length > 0) {
      schema.enum = paramDef.enum;
    }

    // Handle string constraints
    if (jsonSchemaType === "string") {
      if (paramDef.pattern) {
        schema.pattern = paramDef.pattern;
      }
    }

    // Handle number constraints
    if (jsonSchemaType === "number" || jsonSchemaType === "integer") {
      if (paramDef.minimum !== undefined) {
        schema.minimum = paramDef.minimum;
      }
      if (paramDef.maximum !== undefined) {
        schema.maximum = paramDef.maximum;
      }
    }

    return schema;
  }

  /**
   * Extract the element type from array notation such as "string[]",
   * "array<string>" or "list<integer>". Returns undefined for bare
   * "array"/"list" or when a custom mapping overrides the type.
   */
  private getArrayElementType(paramType: string | undefined): string | undefined {
    if (!paramType) {
      return undefined;
    }
    const trimmed = paramType.trim();
    const lower = trimmed.toLowerCase();
    if (this.config.customTypeMappings?.[lower]) {
      return undefined;
    }
    if (lower.endsWith("[]")) {
      return trimmed.slice(0, -2).trim() || undefined;
    }
    const match = /^(?:array|list)<(.+)>$/i.exec(trimmed);
    return match?.[1]?.trim() || undefined;
  }

  /**
   * Map a skill parameter type to a JSON Schema type.
   *
   * @param paramType - The skill parameter type string
   * @param paramName - Parameter name for warning messages
   * @param warnings - Array to collect warnings
   * @returns JSON Schema type string
   */
  private mapType(
    paramType: string,
    paramName: string,
    warnings: SchemaWarning[]
  ): string {
    if (!paramType) {
      warnings.push({
        paramName,
        message: `Parameter "${paramName}" has no type defined, using default: ${this.config.defaultType}`,
        code: "MISSING_TYPE",
      });
      return this.config.defaultType;
    }

    const normalizedType = paramType.toLowerCase();

    // Check custom mappings first
    if (this.config.customTypeMappings?.[normalizedType]) {
      return this.config.customTypeMappings[normalizedType];
    }

    // Check standard mappings
    if (TYPE_MAPPINGS[normalizedType]) {
      return TYPE_MAPPINGS[normalizedType];
    }

    // Handle array type notation like "string[]" or "array<string>"
    if (normalizedType.endsWith("[]")) {
      return "array";
    }
    if (normalizedType.startsWith("array<") || normalizedType.startsWith("list<")) {
      return "array";
    }

    // Handle object type notation like "object<string, string>"
    if (normalizedType.startsWith("object<") || normalizedType.startsWith("map<") || normalizedType.startsWith("record<")) {
      return "object";
    }

    // Unknown type - warn and use default
    warnings.push({
      paramName,
      message: `Unknown type "${paramType}" for parameter "${paramName}", using default: ${this.config.defaultType}`,
      code: "UNKNOWN_TYPE",
    });
    return this.config.defaultType;
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

/**
 * Generate JSON Schema from skill parameters with default configuration.
 *
 * @param parameters - Record of parameter name to parameter definition
 * @returns JSON Schema draft-07 definition
 */
export function generateSchema(
  parameters: Record<string, ParameterDefinition>
): JSONSchema {
  const generator = new SchemaGenerator();
  const result = generator.generateFromParameters(parameters);
  return result.schema;
}

/**
 * Generate JSON Schema from skill metadata with default configuration.
 *
 * @param metadata - Parsed frontmatter metadata from a skill specification
 * @returns JSON Schema draft-07 definition
 */
export function generateSchemaFromMetadata(
  metadata: FrontmatterMetadata
): JSONSchema {
  const generator = new SchemaGenerator();
  const result = generator.generateFromMetadata(metadata);
  return result.schema;
}

/**
 * Generate MCP tool schema from skill metadata.
 *
 * @param metadata - Parsed frontmatter metadata from a skill specification
 * @returns MCP tool schema with name, description, and inputSchema
 */
export function generateMCPToolSchema(
  metadata: FrontmatterMetadata
): MCPToolInputSchema {
  const generator = new SchemaGenerator();
  return generator.generateMCPToolSchema(metadata);
}

/**
 * Validate that a schema is valid JSON Schema draft-07.
 *
 * @param schema - Schema to validate
 * @returns True if the schema is structurally valid
 */
export function isValidSchema(schema: JSONSchema): boolean {
  // Basic structural validation
  if (typeof schema !== "object" || schema === null) {
    return false;
  }

  // Check for conflicting properties
  if (schema.type && schema.$ref) {
    return false;
  }

  // Check properties is valid if present
  if (schema.properties !== undefined) {
    if (typeof schema.properties !== "object" || schema.properties === null) {
      return false;
    }
    for (const prop of Object.values(schema.properties)) {
      if (!isValidSchema(prop)) {
        return false;
      }
    }
  }

  // Check required is valid if present
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required)) {
      return false;
    }
    for (const item of schema.required) {
      if (typeof item !== "string") {
        return false;
      }
    }
  }

  return true;
}
