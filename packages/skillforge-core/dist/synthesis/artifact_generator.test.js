/**
 * Tests for the Artifact Generator.
 *
 * Tests the generator's ability to:
 * - Produce Python executable artifacts
 * - Produce TypeScript executable artifacts
 * - Generate intermediate representation files
 * - Support cross-runtime compilation
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { ArtifactGenerator, generateArtifacts, generateFromIR, createIR, DEFAULT_ARTIFACT_GENERATOR_CONFIG, } from "./artifact_generator.js";
import { parseSkill } from "./parser.js";
// ============================================================================
// Test Fixtures
// ============================================================================
/**
 * Create a minimal valid skill AST for testing.
 */
function createMinimalAST() {
    const content = `---
id: test-skill
name: Test Skill
description: A test skill for unit testing
---
This is the body of the skill.`;
    const result = parseSkill(content);
    if (!result.ast) {
        throw new Error("Failed to parse test skill");
    }
    return result.ast;
}
/**
 * Create a comprehensive skill AST with all fields.
 */
function createComprehensiveAST() {
    const content = `---
id: comprehensive-skill
name: Comprehensive Skill
description: A skill with all fields
version: "1.0.0"
skillType: cloud-infrastructure
triggers:
  - PreToolUse
  - PostToolUse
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
    required: false
    default: 10
  enabled:
    type: boolean
    description: Enable flag
    required: false
evaluations:
  - sampleInput:
      region: us-east-1
    expectedBehavior: Should return region info
properties:
  - name: regionValidation
    description: Validates region parameter
    testable: true
    invariant: region must be valid AWS region
gatekeeping:
  enabled: true
  rules:
    - no-hardcoded-secrets
crossRuntime:
  enabled: true
  runtimes:
    - python
    - typescript
---
## Introduction

This skill does comprehensive things.

\`\`\`python
def hello():
    print("Hello")
\`\`\`

\`\`\`typescript
const x = 1;
\`\`\``;
    const result = parseSkill(content);
    if (!result.ast) {
        throw new Error("Failed to parse comprehensive test skill");
    }
    return result.ast;
}
// ============================================================================
// Basic Generation Tests
// ============================================================================
test("generateArtifacts - should generate artifacts from valid AST", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    assert.ok(result.isSuccess, "Generation should succeed");
    assert.ok(result.ir, "IR should be created");
    assert.ok(result.artifacts.length > 0, "Should generate artifacts");
});
test("generateArtifacts - should fail on invalid AST", () => {
    const ast = {
        frontmatter: {
            id: "invalid",
            name: "Invalid",
            description: "Invalid skill",
        },
        rawFrontmatter: "",
        body: [],
        rawBody: "",
        isValid: false,
        skillType: "cloud-infrastructure",
        generationStrategy: "infrastructure-as-code",
    };
    const result = generateArtifacts(ast);
    assert.not.ok(result.isSuccess, "Generation should fail");
    assert.ok(result.errors.length > 0, "Should have errors");
});
test("generateArtifacts - should generate all three artifact types by default", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const runtimes = new Set(result.artifacts.map((a) => a.runtime));
    assert.ok(runtimes.has("python"), "Should have Python artifacts");
    assert.ok(runtimes.has("typescript"), "Should have TypeScript artifacts");
    assert.ok(runtimes.has("ir"), "Should have IR artifact");
});
// ============================================================================
// Intermediate Representation Tests
// ============================================================================
test("createIR - should create IR from AST", () => {
    const ast = createMinimalAST();
    const ir = createIR(ast);
    assert.ok(ir, "IR should not be null");
    assert.is(ir.id, "test-skill");
    assert.is(ir.name, "Test Skill");
    assert.is(ir.description, "A test skill for unit testing");
    assert.is(ir.skillType, "cloud-infrastructure");
    assert.is(ir.generationStrategy, "infrastructure-as-code");
    assert.ok(ir.version, "Should have version");
    assert.ok(ir.generatedAt, "Should have generatedAt timestamp");
});
test("createIR - should include all AST fields in IR", () => {
    const ast = createComprehensiveAST();
    const ir = createIR(ast);
    assert.ok(ir, "IR should not be null");
    assert.is(ir.id, "comprehensive-skill");
    assert.is(ir.skillType, "cloud-infrastructure");
    assert.ok(ir.triggers, "Should have triggers");
    assert.is(ir.triggers.length, 2);
    assert.ok(ir.parameters, "Should have parameters");
    assert.ok(ir.parameters["region"], "Should have region parameter");
    assert.ok(ir.evaluations, "Should have evaluations");
    assert.ok(ir.properties, "Should have properties");
    assert.ok(ir.crossRuntime, "Should have crossRuntime config");
    assert.is(ir.codeBlocks.length, 2, "Should extract code blocks");
});
test("IR artifact - should be valid JSON", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const irArtifact = result.artifacts.find((a) => a.runtime === "ir");
    assert.ok(irArtifact, "Should have IR artifact");
    // Should be parseable as JSON
    const parsed = JSON.parse(irArtifact.content);
    assert.is(parsed.id, "test-skill");
});
test("IR artifact - should have correct file extension", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const irArtifact = result.artifacts.find((a) => a.runtime === "ir");
    assert.ok(irArtifact, "Should have IR artifact");
    assert.is(irArtifact.extension, ".ir.json");
});
// ============================================================================
// Python Artifact Tests
// ============================================================================
test("generateArtifacts - should generate Python main module", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("def execute"), "Should have execute function");
    assert.ok(pythonMain.content.includes("from dataclasses"), "Should import dataclasses");
});
test("generateArtifacts - should generate Python types module for parameters", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const pythonTypes = result.artifacts.find((a) => a.runtime === "python" && a.name.endsWith("_types"));
    assert.ok(pythonTypes, "Should have Python types module");
    assert.ok(pythonTypes.content.includes("class ComprehensiveSkillParams"), "Should have params class");
});
test("Python artifact - should include required parameter validation", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes('Missing required parameter: region'), "Should validate required parameters");
});
test("Python artifact - should include skill-type specific helpers", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("def validate_resource"), "Should have cloud-infrastructure helper");
});
test("Python artifact - should include main entry point", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes('if __name__ == "__main__"'), "Should have main entry point");
});
// ============================================================================
// TypeScript Artifact Tests
// ============================================================================
test("generateArtifacts - should generate TypeScript main module", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes("export async function execute"), "Should have execute function");
});
test("generateArtifacts - should generate TypeScript types module", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const tsTypes = result.artifacts.find((a) => a.runtime === "typescript" && a.name.endsWith("_types"));
    assert.ok(tsTypes, "Should have TypeScript types module");
    assert.ok(tsTypes.content.includes("export interface"), "Should export interfaces");
});
test("TypeScript artifact - should have proper type imports", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes('import type'), "Should use type imports");
    assert.ok(tsMain.content.includes('TestSkillInput'), "Should import input type");
    assert.ok(tsMain.content.includes('TestSkillOutput'), "Should import output type");
});
test("TypeScript artifact - should have input interface with parameters", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const tsTypes = result.artifacts.find((a) => a.runtime === "typescript" && a.name.endsWith("_types"));
    assert.ok(tsTypes, "Should have TypeScript types module");
    assert.ok(tsTypes.content.includes("ComprehensiveSkillInput"), "Should have input interface");
    assert.ok(tsTypes.content.includes("region:"), "Should have region parameter");
    assert.ok(tsTypes.content.includes("count:"), "Should have count parameter");
    assert.ok(tsTypes.content.includes("enabled:"), "Should have enabled parameter");
});
test("TypeScript artifact - should mark required parameters correctly", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const tsTypes = result.artifacts.find((a) => a.runtime === "typescript" && a.name.endsWith("_types"));
    assert.ok(tsTypes, "Should have TypeScript types module");
    // region is required, should not have ?
    assert.ok(tsTypes.content.includes("region:"), "Should have region parameter");
    // count is optional, should have ?
    assert.ok(tsTypes.content.includes("count?:"), "Count should be optional");
});
test("TypeScript artifact - should include required parameter validation", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes('Missing required parameter: region'), "Should validate required parameters");
});
test("TypeScript artifact - should have skill-type specific helpers", () => {
    const ast = createComprehensiveAST();
    const result = generateArtifacts(ast);
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes("function validateResource"), "Should have cloud-infrastructure helper");
});
// ============================================================================
// Cross-Runtime Configuration Tests
// ============================================================================
test("generateArtifacts - should respect crossRuntime configuration", () => {
    // Create AST with only Python runtime
    const content = `---
id: python-only
name: Python Only
description: Python only skill
crossRuntime:
  enabled: true
  runtimes:
    - python
---
Body`;
    const result = parseSkill(content);
    const genResult = generateArtifacts(result.ast);
    const runtimes = new Set(genResult.artifacts.map((a) => a.runtime));
    assert.ok(runtimes.has("python"), "Should have Python artifacts");
    assert.not.ok(runtimes.has("typescript"), "Should not have TypeScript artifacts");
});
test("generateArtifacts - should generate both runtimes by default", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    const runtimes = new Set(result.artifacts.map((a) => a.runtime));
    assert.ok(runtimes.has("python"), "Should have Python artifacts");
    assert.ok(runtimes.has("typescript"), "Should have TypeScript artifacts");
});
test("ArtifactGenerator - should respect includePython config", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ includePython: false, includeTypeScript: true });
    const result = generator.generate(ast);
    const runtimes = new Set(result.artifacts.map((a) => a.runtime));
    assert.not.ok(runtimes.has("python"), "Should not have Python artifacts");
    assert.ok(runtimes.has("typescript"), "Should have TypeScript artifacts");
});
test("ArtifactGenerator - should respect includeTypeScript config", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ includePython: true, includeTypeScript: false });
    const result = generator.generate(ast);
    const runtimes = new Set(result.artifacts.map((a) => a.runtime));
    assert.ok(runtimes.has("python"), "Should have Python artifacts");
    assert.not.ok(runtimes.has("typescript"), "Should not have TypeScript artifacts");
});
test("ArtifactGenerator - should respect includeIR config", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ includeIR: false });
    const result = generator.generate(ast);
    const runtimes = new Set(result.artifacts.map((a) => a.runtime));
    assert.not.ok(runtimes.has("ir"), "Should not have IR artifacts");
});
// ============================================================================
// Artifact Path Tests
// ============================================================================
test("Artifact paths - should use correct output directory", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ outputDir: "./custom-output" });
    const result = generator.generate(ast);
    for (const artifact of result.artifacts) {
        assert.ok(artifact.path.startsWith("./custom-output/"), `Path ${artifact.path} should start with custom output directory`);
    }
});
test("Artifact paths - should include skill id in path", () => {
    const ast = createMinimalAST();
    const result = generateArtifacts(ast);
    for (const artifact of result.artifacts) {
        assert.ok(artifact.path.includes("test-skill"), `Path ${artifact.path} should include skill id`);
    }
});
// ============================================================================
// Skill Type Strategy Tests
// ============================================================================
test("Python artifact - should have narrative helpers for narrative skill", () => {
    const content = `---
id: story-skill
name: Story Skill
description: A narrative skill
skillType: narrative
---
Body`;
    const result = parseSkill(content);
    const genResult = generateArtifacts(result.ast);
    const pythonMain = genResult.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("def generate_content"), "Should have narrative helper");
});
test("TypeScript artifact - should have data-processing helpers", () => {
    const content = `---
id: etl-skill
name: ETL Skill
description: A data processing skill
skillType: data-processing
---
Body`;
    const result = parseSkill(content);
    const genResult = generateArtifacts(result.ast);
    const tsMain = genResult.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes("function transformData"), "Should have data-processing helper");
});
test("Python artifact - should have api-client helpers", () => {
    const content = `---
id: api-skill
name: API Skill
description: An API client skill
skillType: api-client
---
Body`;
    const result = parseSkill(content);
    const genResult = generateArtifacts(result.ast);
    const pythonMain = genResult.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("def make_request"), "Should have api-client helper");
});
// ============================================================================
// Generate from IR Tests
// ============================================================================
test("generateFromIR - should generate artifacts from IR", () => {
    const ast = createMinimalAST();
    const ir = createIR(ast);
    assert.ok(ir, "IR should not be null");
    const result = generateFromIR(ir);
    assert.ok(result.isSuccess, "Generation should succeed");
    assert.ok(result.artifacts.length > 0, "Should generate artifacts");
    assert.ok(result.ir, "Should return IR");
});
test("generateFromIR - should produce same artifacts as direct AST generation", () => {
    const ast = createMinimalAST();
    const ir = createIR(ast);
    assert.ok(ir, "IR should not be null");
    const astResult = generateArtifacts(ast);
    const irResult = generateFromIR(ir);
    assert.is(astResult.artifacts.length, irResult.artifacts.length, "Should generate same number of artifacts");
});
// ============================================================================
// Configuration Tests
// ============================================================================
test("DEFAULT_ARTIFACT_GENERATOR_CONFIG - should have expected defaults", () => {
    assert.ok(DEFAULT_ARTIFACT_GENERATOR_CONFIG.includePython, "Should include Python by default");
    assert.ok(DEFAULT_ARTIFACT_GENERATOR_CONFIG.includeTypeScript, "Should include TypeScript by default");
    assert.ok(DEFAULT_ARTIFACT_GENERATOR_CONFIG.includeIR, "Should include IR by default");
    assert.ok(DEFAULT_ARTIFACT_GENERATOR_CONFIG.outputDir, "Should have output directory");
    assert.ok(DEFAULT_ARTIFACT_GENERATOR_CONFIG.addTimestamps, "Should add timestamps by default");
});
test("ArtifactGenerator - should support custom templates", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({
        templates: {
            python: {
                header: "# Custom Python Header\n",
                imports: ["import custom_module"],
                footer: "# Custom Python Footer\n",
            },
            typescript: {
                header: "// Custom TypeScript Header\n",
                imports: ['import "custom-module";'],
                footer: "// Custom TypeScript Footer\n",
            },
        },
    });
    const result = generator.generate(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("Custom Python Header"), "Should use custom header");
    assert.ok(pythonMain.content.includes("import custom_module"), "Should use custom imports");
    assert.ok(pythonMain.content.includes("Custom Python Footer"), "Should use custom footer");
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes("Custom TypeScript Header"), "Should use custom header");
});
// ============================================================================
// Timestamp Tests
// ============================================================================
test("ArtifactGenerator - should include timestamps when enabled", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ addTimestamps: true });
    const result = generator.generate(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.ok(pythonMain.content.includes("Generated:"), "Should include timestamp");
    const tsMain = result.artifacts.find((a) => a.runtime === "typescript" && a.extension === ".ts" && !a.name.endsWith("_types"));
    assert.ok(tsMain, "Should have TypeScript main module");
    assert.ok(tsMain.content.includes("Generated:"), "Should include timestamp");
});
test("ArtifactGenerator - should not include timestamps when disabled", () => {
    const ast = createMinimalAST();
    const generator = new ArtifactGenerator({ addTimestamps: false });
    const result = generator.generate(ast);
    const pythonMain = result.artifacts.find((a) => a.runtime === "python" && a.extension === ".py" && !a.name.endsWith("_types"));
    assert.ok(pythonMain, "Should have Python main module");
    assert.not.ok(pythonMain.content.includes("# Generated:"), "Should not include timestamp comment");
});
test("ArtifactGenerator - should emit valid Python literals for defaults", () => {
    const content = `---
id: literal-skill
name: Literal Skill
description: Skill with boolean and list defaults
parameters:
  verbose:
    type: boolean
    required: false
    default: true
  target:
    type: string
    required: true
---
Body.`;
    const parsed = parseSkill(content);
    assert.ok(parsed.ast, "Skill should parse");
    const ir = createIR(parsed.ast);
    assert.ok(ir, "IR should not be null");
    ir.parameters["tags"] = { name: "tags", type: "array", required: false, default: [] };
    const result = generateFromIR(ir);
    const py = result.artifacts.find((a) => a.path.endsWith("literal-skill.py"));
    assert.ok(py, "Should have Python main module");
    assert.ok(py.content.includes('params.get("verbose", True)'), "Should use Python True");
    assert.not.ok(py.content.includes(", true)"), "Should not emit JSON true");
    assert.ok(py.content.includes("default_factory=lambda: []"), "Should use default_factory for lists");
    assert.ok(py.content.indexOf("target: str") < py.content.indexOf("verbose: bool"), "Required fields should precede defaulted fields");
});
// Run all tests
test.run();
//# sourceMappingURL=artifact_generator.test.js.map