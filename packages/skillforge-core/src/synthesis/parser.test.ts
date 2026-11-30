/**
 * Tests for the Skill Parser.
 *
 * Tests the parser's ability to:
 * - Convert Markdown skill prompts to AST
 * - Extract skill type identifier and generation strategy
 * - Return descriptive error messages for malformed specifications
 */

import { test } from "uvu";
import * as assert from "uvu/assert";
import { SkillParser, parseSkill, getGenerationStrategy } from "./parser.js";
import { SKILL_TYPE_STRATEGY } from "./types.js";
import type { SkillType } from "./types.js";

// ============================================================================
// Basic Parsing Tests
// ============================================================================

test("parseSkill - should parse a minimal valid skill specification", () => {
  const content = `---
id: test-skill
name: Test Skill
description: A test skill for unit testing
---
This is the body of the skill.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.ok(result.ast, "AST should be created");
  assert.is(result.ast!.frontmatter.id, "test-skill");
  assert.is(result.ast!.frontmatter.name, "Test Skill");
  assert.is(result.ast!.frontmatter.description, "A test skill for unit testing");
});

test("parseSkill - should parse skill with all optional fields", () => {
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

\`\`\`typescript
const x = 1;
\`\`\``;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.ok(result.ast, "AST should be created");
  assert.is(result.ast!.frontmatter.version, "1.0.0");
  assert.is(result.ast!.skillType, "cloud-infrastructure");
  assert.is(result.ast!.generationStrategy, "infrastructure-as-code");
  assert.ok(result.ast!.frontmatter.triggers, "Triggers should be parsed");
  assert.is(result.ast!.frontmatter.triggers!.length, 2);
  assert.ok(result.ast!.frontmatter.parameters, "Parameters should be parsed");
  assert.ok(result.ast!.frontmatter.parameters!["region"], "Region parameter should exist");
  assert.ok(result.ast!.frontmatter.evaluations, "Evaluations should be parsed");
  assert.ok(result.ast!.frontmatter.properties, "Properties should be parsed");
  assert.ok(result.ast!.frontmatter.gatekeeping, "Gatekeeping should be parsed");
  assert.ok(result.ast!.frontmatter.crossRuntime, "CrossRuntime should be parsed");
});

test("parseSkill - should fail on missing required fields", () => {
  const content = `---
name: Missing ID
---
Body content`;

  const result = parseSkill(content);

  assert.not.ok(result.isSuccess, "Parsing should fail");
  assert.ok(result.errors.length > 0, "Should have errors");
  assert.ok(
    result.errors.some((e) => e.code === "MISSING_REQUIRED_FIELD"),
    "Should have missing required field error"
  );
});

test("parseSkill - should fail on missing frontmatter", () => {
  const content = `Just some content without frontmatter`;

  const result = parseSkill(content);

  assert.not.ok(result.isSuccess, "Parsing should fail");
  assert.ok(result.errors.length > 0, "Should have errors");
  assert.ok(
    result.errors.some((e) => e.code === "NO_FRONTMATTER"),
    "Should have no frontmatter error"
  );
});

// ============================================================================
// Skill Type Detection Tests
// ============================================================================

test("parseSkill - should detect cloud-infrastructure type from keywords", () => {
  const content = `---
id: aws-auditor
name: AWS Auditor
description: Audits AWS resources for compliance
---
This skill checks AWS S3 buckets and IAM policies for security compliance.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.is(result.ast!.skillType, "cloud-infrastructure");
  assert.is(result.ast!.generationStrategy, "infrastructure-as-code");
});

test("parseSkill - should detect narrative type from keywords", () => {
  const content = `---
id: horror-story
name: Horror Story Generator
description: Generates interactive horror stories
---
This skill creates branching narrative stories with characters and dialogue.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.is(result.ast!.skillType, "narrative");
  assert.is(result.ast!.generationStrategy, "interactive-narrative");
});

test("parseSkill - should detect data-processing type from keywords", () => {
  const content = `---
id: etl-pipeline
name: ETL Pipeline
description: Data transformation pipeline
---
This skill processes data through ETL transformations and batch processing.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.is(result.ast!.skillType, "data-processing");
  assert.is(result.ast!.generationStrategy, "data-pipeline");
});

test("parseSkill - should detect api-client type from keywords", () => {
  const content = `---
id: rest-client
name: REST API Client
description: HTTP client for REST APIs
---
This skill makes HTTP requests to REST API endpoints with authentication.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.is(result.ast!.skillType, "api-client");
  assert.is(result.ast!.generationStrategy, "api-wrapper");
});

test("parseSkill - should use explicit skill type over detection", () => {
  const content = `---
id: explicit-type
name: Explicit Type Skill
description: Has explicit skill type
skillType: narrative
---
This skill works with AWS cloud infrastructure but is marked as narrative.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.is(result.ast!.skillType, "narrative");
  assert.is(result.ast!.generationStrategy, "interactive-narrative");
});

// ============================================================================
// Error Handling Tests
// ============================================================================

test("parseSkill - should report invalid id format", () => {
  const content = `---
id: Invalid_ID_Format
name: Invalid ID
description: Has invalid ID
---
Body`;

  const result = parseSkill(content);

  assert.ok(result.errors.some((e) => e.code === "INVALID_ID_FORMAT"), "Should report invalid ID format");
});

test("parseSkill - should report invalid skill type", () => {
  const content = `---
id: test-skill
name: Test
description: Test
skillType: invalid-type
---
Body`;

  const result = parseSkill(content);

  assert.ok(result.errors.some((e) => e.code === "INVALID_SKILL_TYPE"), "Should report invalid skill type");
});

test("parseSkill - should warn on missing parameter type", () => {
  const content = `---
id: test-skill
name: Test
description: Test
parameters:
  myParam:
    description: No type specified
---
Body`;

  const result = parseSkill(content);

  assert.ok(result.warnings.some((w) => w.code === "MISSING_PARAMETER_TYPE"), "Should warn about missing parameter type");
});

// ============================================================================
// Body Parsing Tests
// ============================================================================

test("parseSkill - should parse code blocks in body", () => {
  const content = `---
id: test-skill
name: Test
description: Test
---
Intro text

\`\`\`python
def hello():
    print("Hello")
\`\`\`

More text`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");
  assert.ok(result.ast!.body.length > 0, "Should have body nodes");

  const codeBlocks = result.ast!.body.filter((n) => n.type === "code-block");
  assert.is(codeBlocks.length, 1, "Should have one code block");
  assert.is((codeBlocks[0] as any).language, "python");
  assert.ok((codeBlocks[0] as any).content.includes("def hello"), "Should contain the code");
});

test("parseSkill - should parse headings in body", () => {
  const content = `---
id: test-skill
name: Test
description: Test
---
## Introduction

This is the intro.

## Details

More details here.`;

  const result = parseSkill(content);

  assert.ok(result.isSuccess, "Parsing should succeed");

  const sections = result.ast!.body.filter((n) => n.type === "section");
  assert.is(sections.length, 2, "Should have two section headings");
  assert.is((sections[0] as any).title, "Introduction");
  assert.is((sections[1] as any).title, "Details");
});

// ============================================================================
// Utility Function Tests
// ============================================================================

test("getGenerationStrategy - should return correct strategy for each skill type", () => {
  const expected: Record<SkillType, string> = {
    "cloud-infrastructure": "infrastructure-as-code",
    narrative: "interactive-narrative",
    "data-processing": "data-pipeline",
    "api-client": "api-wrapper",
  };

  for (const [skillType, strategy] of Object.entries(expected)) {
    assert.is(
      getGenerationStrategy(skillType as SkillType),
      strategy,
      `Strategy for ${skillType} should be ${strategy}`
    );
  }
});

test("SKILL_TYPE_STRATEGY - should have all four skill types", () => {
  const skillTypes = Object.keys(SKILL_TYPE_STRATEGY);
  assert.is(skillTypes.length, 4, "Should have four skill types");
  assert.ok(skillTypes.includes("cloud-infrastructure"));
  assert.ok(skillTypes.includes("narrative"));
  assert.ok(skillTypes.includes("data-processing"));
  assert.ok(skillTypes.includes("api-client"));
});

// ============================================================================
// Parser Configuration Tests
// ============================================================================

test("SkillParser - should respect maxBodyWords config", () => {
  const longBody = "word ".repeat(2000);
  const content = `---
id: test-skill
name: Test
description: Test
---
${longBody}`;

  const parser = new SkillParser({ validateWordCount: true, maxBodyWords: 1500 });
  const result = parser.parse(content);

  assert.ok(
    result.warnings.some((w) => w.code === "WORD_COUNT_EXCEEDED"),
    "Should warn about word count"
  );
});

test("SkillParser - should skip word count validation when disabled", () => {
  const longBody = "word ".repeat(2000);
  const content = `---
id: test-skill
name: Test
description: Test
---
${longBody}`;

  const parser = new SkillParser({ validateWordCount: false });
  const result = parser.parse(content);

  assert.not.ok(
    result.warnings.some((w) => w.code === "WORD_COUNT_EXCEEDED"),
    "Should not warn about word count when disabled"
  );
});

// Run all tests
test.run();
