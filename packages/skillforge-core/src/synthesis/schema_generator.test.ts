/**
 * Tests for the JSON Schema Generator.
 *
 * Tests the schema generator's ability to:
 * - Build JSON Schema definitions for tool input validation
 * - Support dynamic parameter schemas from skill specifications
 * - Generate valid JSON Schema draft-07 for MCP tool inputSchema
 */

import { test } from "uvu";
import * as assert from "uvu/assert";
import {
  SchemaGenerator,
  generateSchema,
  generateSchemaFromMetadata,
  generateMCPToolSchema,
  isValidSchema,
  DEFAULT_SCHEMA_GENERATOR_CONFIG,
} from "./schema_generator.js";
import type { JSONSchema } from "./schema_generator.js";
import type { ParameterDefinition, FrontmatterMetadata } from "./types.js";
import { parseSkill } from "./parser.js";

/** Get a named property schema, failing the test if it is missing. */
function prop(schema: JSONSchema, name: string): JSONSchema {
  const found = schema.properties?.[name];
  assert.ok(found, `Property "${name}" should exist`);
  return found as JSONSchema;
}

// ============================================================================
// Basic Schema Generation Tests
// ============================================================================

test("generateSchema - should generate valid JSON Schema for empty parameters", () => {
  const result = generateSchema({});

  assert.ok(result, "Schema should be generated");
  assert.is(result.type, "object", "Root type should be object");
  assert.ok(result.properties, "Properties should exist");
  assert.is(Object.keys(result.properties).length, 0, "No properties should exist");
  assert.is(result.required, undefined, "No required fields should exist");
});

test("generateSchema - should generate schema for single string parameter", () => {
  const params: Record<string, ParameterDefinition> = {
    name: {
      name: "name",
      type: "string",
      description: "User name",
      required: true,
    },
  };

  const result = generateSchema(params);

  assert.is(result.type, "object", "Root type should be object");
  assert.ok(result.properties, "Properties should exist");
  assert.ok(prop(result, "name"), "Name property should exist");
  assert.is(prop(result, "name").type, "string", "Property type should be string");
  assert.is(prop(result, "name").description, "User name", "Description should match");
  assert.ok(result.required, "Required should exist");
  assert.is(result.required!.length, 1, "One required field should exist");
  assert.ok(result.required!.includes("name"), "name should be required");
});

test("generateSchema - should generate schema for multiple parameters", () => {
  const params: Record<string, ParameterDefinition> = {
    region: {
      name: "region",
      type: "string",
      description: "AWS region",
      required: true,
    },
    timeout: {
      name: "timeout",
      type: "integer",
      description: "Timeout in seconds",
      required: false,
      default: 30,
    },
    verbose: {
      name: "verbose",
      type: "boolean",
      description: "Enable verbose logging",
      required: false,
      default: false,
    },
  };

  const result = generateSchema(params);

  assert.is(Object.keys(result.properties!).length, 3, "Should have three properties");
  assert.is(result.required!.length, 1, "Should have one required field");
  assert.ok(result.required!.includes("region"), "region should be required");
  assert.is(prop(result, "timeout").type, "integer", "timeout should be integer");
  assert.is(prop(result, "timeout").default, 30, "default should be 30");
  assert.is(prop(result, "verbose").type, "boolean", "verbose should be boolean");
});

test("generateSchema - should include $schema declaration by default", () => {
  const result = generateSchema({});

  assert.is(
    result.$schema,
    "https://json-schema.org/draft-07/schema#",
    "Should include JSON Schema draft-07 declaration"
  );
});

// ============================================================================
// Type Mapping Tests
// ============================================================================

test("generateSchema - should map string types correctly", () => {
  const stringTypes = ["string", "str"];

  for (const type of stringTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "string", `Type "${type}" should map to string`);
  }
});

test("generateSchema - should map integer types correctly", () => {
  const intTypes = ["integer", "int"];

  for (const type of intTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "integer", `Type "${type}" should map to integer`);
  }
});

test("generateSchema - should map number types correctly", () => {
  const numberTypes = ["number", "float", "double"];

  for (const type of numberTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "number", `Type "${type}" should map to number`);
  }
});

test("generateSchema - should map boolean types correctly", () => {
  const boolTypes = ["boolean", "bool"];

  for (const type of boolTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "boolean", `Type "${type}" should map to boolean`);
  }
});

test("generateSchema - should map array types correctly", () => {
  const arrayTypes = ["array", "list", "string[]", "array<string>", "list<integer>"];

  for (const type of arrayTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "array", `Type "${type}" should map to array`);
  }
});

test("generateSchema - should map object types correctly", () => {
  const objectTypes = ["object", "map", "dict", "record", "object<string, string>"];

  for (const type of objectTypes) {
    const params: Record<string, ParameterDefinition> = {
      param: { name: "param", type },
    };
    const result = generateSchema(params);
    assert.is(prop(result, "param").type, "object", `Type "${type}" should map to object`);
  }
});

test("generateSchema - should infer array item schemas from typed notation", () => {
  const cases: Array<[string, string]> = [
    ["string[]", "string"],
    ["array<integer>", "integer"],
    ["list<boolean>", "boolean"],
  ];

  for (const [type, itemType] of cases) {
    const result = generateSchema({ param: { name: "param", type } });
    const items = prop(result, "param").items as JSONSchema | undefined;
    assert.ok(items, `Type "${type}" should produce items`);
    assert.is(items!.type, itemType, `Type "${type}" items should be ${itemType}`);
  }
});

test("generateSchema - should not add items for bare array types", () => {
  const result = generateSchema({ param: { name: "param", type: "array" } });
  assert.is(prop(result, "param").items, undefined);
});

test("generateSchema - should leave 'any' type unconstrained", () => {
  const result = generateSchema({ param: { name: "param", type: "any" } });
  assert.is(prop(result, "param").type, undefined);
});

test("generateSchema - should add format hint for date types", () => {
  const params: Record<string, ParameterDefinition> = {
    birthDate: { name: "birthDate", type: "date" },
  };
  const result = generateSchema(params);

  assert.is(prop(result, "birthDate").type, "string");
  assert.is(prop(result, "birthDate").format, "date");
});

test("generateSchema - should add format hint for datetime types", () => {
  const params: Record<string, ParameterDefinition> = {
    createdAt: { name: "createdAt", type: "datetime" },
  };
  const result = generateSchema(params);

  assert.is(prop(result, "createdAt").type, "string");
  assert.is(prop(result, "createdAt").format, "date-time");
});

test("generateSchema - should add format hint for uri types", () => {
  const params: Record<string, ParameterDefinition> = {
    endpoint: { name: "endpoint", type: "uri" },
  };
  const result = generateSchema(params);

  assert.is(prop(result, "endpoint").type, "string");
  assert.is(prop(result, "endpoint").format, "uri");
});

test("generateSchema - should add format hint for email types", () => {
  const params: Record<string, ParameterDefinition> = {
    email: { name: "email", type: "email" },
  };
  const result = generateSchema(params);

  assert.is(prop(result, "email").type, "string");
  assert.is(prop(result, "email").format, "email");
});

// ============================================================================
// Constraint Tests
// ============================================================================

test("generateSchema - should include enum values", () => {
  const params: Record<string, ParameterDefinition> = {
    region: {
      name: "region",
      type: "string",
      enum: ["us-east-1", "us-west-2", "eu-west-1"],
    },
  };

  const result = generateSchema(params);

  assert.ok(prop(result, "region").enum, "Enum should exist");
  assert.is(prop(result, "region").enum!.length, 3, "Should have three enum values");
  assert.ok(prop(result, "region").enum!.includes("us-east-1"), "Should include us-east-1");
});

test("generateSchema - should include pattern constraint", () => {
  const params: Record<string, ParameterDefinition> = {
    identifier: {
      name: "identifier",
      type: "string",
      pattern: "^[a-z0-9-]+$",
    },
  };

  const result = generateSchema(params);

  assert.is(prop(result, "identifier").pattern, "^[a-z0-9-]+$", "Pattern should match");
});

test("generateSchema - should include minimum and maximum constraints", () => {
  const params: Record<string, ParameterDefinition> = {
    port: {
      name: "port",
      type: "integer",
      minimum: 1,
      maximum: 65535,
    },
  };

  const result = generateSchema(params);

  assert.is(prop(result, "port").minimum, 1, "Minimum should be 1");
  assert.is(prop(result, "port").maximum, 65535, "Maximum should be 65535");
});

test("generateSchema - should include default value", () => {
  const params: Record<string, ParameterDefinition> = {
    timeout: {
      name: "timeout",
      type: "integer",
      default: 30,
    },
  };

  const result = generateSchema(params);

  assert.is(prop(result, "timeout").default, 30, "Default should be 30");
});

// ============================================================================
// Schema Generator Configuration Tests
// ============================================================================

test("SchemaGenerator - should exclude $schema declaration when configured", () => {
  const generator = new SchemaGenerator({ includeSchemaDeclaration: false });
  const result = generator.generateFromParameters({});

  assert.is(result.schema.$schema, undefined, "Should not include $schema declaration");
});

test("SchemaGenerator - should allow additionalProperties when configured", () => {
  const generator = new SchemaGenerator({ additionalProperties: true });
  const result = generator.generateFromParameters({});

  assert.is(result.schema.additionalProperties, true, "Should allow additional properties");
});

test("SchemaGenerator - should use custom default type", () => {
  const generator = new SchemaGenerator({ defaultType: "object" });
  const params: Record<string, ParameterDefinition> = {
    param: { name: "param", type: "" },
  };
  const result = generator.generateFromParameters(params);

  assert.is(prop(result.schema, "param").type, "object", "Should use custom default type");
});

test("SchemaGenerator - should use custom type mappings", () => {
  const generator = new SchemaGenerator({
    customTypeMappings: { customtype: "string" },
  });
  const params: Record<string, ParameterDefinition> = {
    param: { name: "param", type: "customtype" },
  };
  const result = generator.generateFromParameters(params);

  assert.is(prop(result.schema, "param").type, "string", "Should use custom type mapping");
});

// ============================================================================
// Warning Generation Tests
// ============================================================================

test("SchemaGenerator - should warn about missing type", () => {
  const generator = new SchemaGenerator();
  const params: Record<string, ParameterDefinition> = {
    param: { name: "param", type: "" },
  };
  const result = generator.generateFromParameters(params);

  assert.ok(result.warnings.length > 0, "Should have warnings");
  assert.ok(
    result.warnings.some((w) => w.code === "MISSING_TYPE"),
    "Should have MISSING_TYPE warning"
  );
});

test("SchemaGenerator - should warn about unknown type", () => {
  const generator = new SchemaGenerator();
  const params: Record<string, ParameterDefinition> = {
    param: { name: "param", type: "unknowntype123" },
  };
  const result = generator.generateFromParameters(params);

  assert.ok(result.warnings.length > 0, "Should have warnings");
  assert.ok(
    result.warnings.some((w) => w.code === "UNKNOWN_TYPE"),
    "Should have UNKNOWN_TYPE warning"
  );
});

// ============================================================================
// Metadata-Based Generation Tests
// ============================================================================

test("generateSchemaFromMetadata - should generate schema from parsed metadata", () => {
  const content = `---
id: test-skill
name: Test Skill
description: A test skill
parameters:
  region:
    type: string
    description: AWS region
    required: true
    enum:
      - us-east-1
      - us-west-2
  count:
    type: integer
    description: Number of items
    default: 10
---`;

  const parseResult = parseSkill(content);
  assert.ok(parseResult.isSuccess, "Parsing should succeed");
  assert.ok(parseResult.ast, "AST should exist");

  const schema = generateSchemaFromMetadata(parseResult.ast!.frontmatter);

  assert.is(schema.type, "object", "Root type should be object");
  assert.ok(schema.properties, "Properties should exist");
  assert.is(Object.keys(schema.properties!).length, 2, "Should have two properties");
  assert.ok(schema.required!.includes("region"), "region should be required");
});

test("generateSchemaFromMetadata - should handle metadata without parameters", () => {
  const content = `---
id: no-params-skill
name: No Params Skill
description: A skill without parameters
---`;

  const parseResult = parseSkill(content);
  assert.ok(parseResult.isSuccess, "Parsing should succeed");

  const schema = generateSchemaFromMetadata(parseResult.ast!.frontmatter);

  assert.is(schema.type, "object", "Root type should be object");
  assert.is(Object.keys(schema.properties!).length, 0, "Should have no properties");
});

// ============================================================================
// MCP Tool Schema Tests
// ============================================================================

test("generateMCPToolSchema - should generate complete MCP tool schema", () => {
  const metadata: FrontmatterMetadata = {
    id: "my-skill",
    name: "My Skill",
    description: "A test skill for MCP",
    parameters: {
      input: {
        name: "input",
        type: "string",
        description: "Input text",
        required: true,
      },
    },
  };

  const mcpSchema = generateMCPToolSchema(metadata);

  assert.is(mcpSchema.name, "my-skill", "Name should match id");
  assert.is(mcpSchema.description, "A test skill for MCP", "Description should match");
  assert.ok(mcpSchema.inputSchema, "inputSchema should exist");
  assert.is(mcpSchema.inputSchema.type, "object", "inputSchema type should be object");
  assert.ok(prop(mcpSchema.inputSchema, "input"), "Should have input property");
});

test("generateMCPToolSchema - should handle skill with no parameters", () => {
  const metadata: FrontmatterMetadata = {
    id: "empty-skill",
    name: "Empty Skill",
    description: "A skill with no parameters",
  };

  const mcpSchema = generateMCPToolSchema(metadata);

  assert.is(mcpSchema.name, "empty-skill");
  assert.is(mcpSchema.inputSchema.type, "object");
  assert.is(Object.keys(mcpSchema.inputSchema.properties!).length, 0);
});

// ============================================================================
// Schema Validation Tests
// ============================================================================

test("isValidSchema - should validate a correct schema", () => {
  const schema: JSONSchema = {
    type: "object",
    properties: {
      name: { type: "string" },
    },
  };

  assert.ok(isValidSchema(schema), "Should validate correct schema");
});

test("isValidSchema - should reject null", () => {
  assert.not.ok(isValidSchema(null as any), "Should reject null");
});

test("isValidSchema - should reject non-object", () => {
  assert.not.ok(isValidSchema("string" as any), "Should reject non-object");
});

test("isValidSchema - should reject schema with both type and $ref", () => {
  const schema: JSONSchema = {
    type: "object",
    $ref: "#/definitions/something",
  };

  assert.not.ok(isValidSchema(schema), "Should reject conflicting type and $ref");
});

test("isValidSchema - should validate nested properties", () => {
  const schema: JSONSchema = {
    type: "object",
    properties: {
      nested: {
        type: "object",
        properties: {
          value: { type: "string" },
        },
      },
    },
  };

  assert.ok(isValidSchema(schema), "Should validate nested properties");
});

test("isValidSchema - should reject invalid required array", () => {
  const schema: JSONSchema = {
    type: "object",
    required: [1, 2, 3] as any,
  };

  assert.not.ok(isValidSchema(schema), "Should reject non-string required values");
});

test("isValidSchema - should validate valid required array", () => {
  const schema: JSONSchema = {
    type: "object",
    properties: {
      name: { type: "string" },
    },
    required: ["name"],
  };

  assert.ok(isValidSchema(schema), "Should validate valid required array");
});

// ============================================================================
// Integration Tests
// ============================================================================

test("SchemaGenerator - should generate schema matching MCP specification", () => {
  const content = `---
id: cloud-auditor
name: Cloud Auditor
description: Audits cloud resources
skillType: cloud-infrastructure
parameters:
  region:
    type: string
    description: AWS region to audit
    required: true
    enum:
      - us-east-1
      - us-west-2
      - eu-west-1
  includeTags:
    type: boolean
    description: Include resource tags in report
    default: true
  maxResults:
    type: integer
    description: Maximum number of results
    minimum: 1
    maximum: 1000
    default: 100
  outputFormat:
    type: string
    description: Output format for the report
    pattern: "^(json|yaml|csv)$"
    default: "json"
---`;

  const parseResult = parseSkill(content);
  assert.ok(parseResult.isSuccess, "Parsing should succeed");

  const generator = new SchemaGenerator();
  const mcpSchema = generator.generateMCPToolSchema(parseResult.ast!.frontmatter);

  // Verify MCP tool schema structure
  assert.is(mcpSchema.name, "cloud-auditor", "Name should match");
  assert.is(mcpSchema.description, "Audits cloud resources", "Description should match");

  // Verify inputSchema
  const inputSchema = mcpSchema.inputSchema;
  assert.is(inputSchema.type, "object", "Root should be object");
  assert.ok(inputSchema.$schema, "Should have $schema declaration");
  assert.is(inputSchema.additionalProperties, false, "Should not allow additional properties");

  // Verify region parameter
  assert.ok(prop(inputSchema, "region"), "region should exist");
  assert.is(prop(inputSchema, "region").type, "string");
  assert.is(prop(inputSchema, "region").enum!.length, 3);
  assert.ok(inputSchema.required!.includes("region"));

  // Verify includeTags parameter
  assert.ok(prop(inputSchema, "includeTags"), "includeTags should exist");
  assert.is(prop(inputSchema, "includeTags").type, "boolean");
  assert.is(prop(inputSchema, "includeTags").default, true);

  // Verify maxResults parameter
  assert.ok(prop(inputSchema, "maxResults"), "maxResults should exist");
  assert.is(prop(inputSchema, "maxResults").type, "integer");
  assert.is(prop(inputSchema, "maxResults").minimum, 1);
  assert.is(prop(inputSchema, "maxResults").maximum, 1000);

  // Verify outputFormat parameter
  assert.ok(prop(inputSchema, "outputFormat"), "outputFormat should exist");
  assert.is(prop(inputSchema, "outputFormat").pattern, "^(json|yaml|csv)$");
});

test("DEFAULT_SCHEMA_GENERATOR_CONFIG - should have expected defaults", () => {
  assert.is(DEFAULT_SCHEMA_GENERATOR_CONFIG.includeSchemaDeclaration, true);
  assert.is(DEFAULT_SCHEMA_GENERATOR_CONFIG.additionalProperties, false);
  assert.is(DEFAULT_SCHEMA_GENERATOR_CONFIG.defaultType, "string");
});

// Run all tests
test.run();
