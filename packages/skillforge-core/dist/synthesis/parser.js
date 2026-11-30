/**
 * Markdown Skill Specification Parser.
 *
 * Converts Markdown skill prompts into Abstract Syntax Tree (AST) definitions
 * for further processing by the Synthesis Engine.
 *
 * Implements Task 2.4.1: Create parser
 * - Convert Markdown skill prompts to AST
 * - Extract skill type identifier and generation strategy
 * - Return descriptive error messages for malformed specifications
 *
 * @module synthesis/parser
 * @see Requirements 2.1, 2.4, 2.5
 */
import { DEFAULT_PARSER_CONFIG, SKILL_TYPE_STRATEGY } from "./types.js";
// ============================================================================
// Regular Expressions
// ============================================================================
/**
 * Pattern for matching YAML frontmatter blocks.
 * Matches content between --- delimiters at the start of a document.
 */
const FRONTMATTER_PATTERN = /^---\s*\n([\s\S]*?)\n---\s*\n?/;
/**
 * Pattern for detecting skill type keywords in content.
 */
const SKILL_TYPE_KEYWORDS = {
    "cloud-infrastructure": [
        /\b(aws|azure|gcp|terraform|cdk|cloudformation|infrastructure|iam|s3|lambda|ec2|vpc)\b/i,
        /\b(compliance|security|audit|resource|deployment)\b/i,
    ],
    narrative: [
        /\b(story|narrative|character|plot|scene|dialogue|chapter)\b/i,
        /\b(interactive|branching|choice|game|adventure)\b/i,
    ],
    "data-processing": [
        /\b(data|pipeline|etl|transform|batch|stream|process)\b/i,
        /\b(aggregate|filter|map|reduce|schema|validation)\b/i,
    ],
    "api-client": [
        /\b(api|rest|graphql|endpoint|request|response|client)\b/i,
        /\b(http|fetch|axios|authentication|token)\b/i,
    ],
};
// ============================================================================
// Parser Implementation
// ============================================================================
/**
 * Parser for Markdown skill specifications.
 *
 * Converts skill specification files into AST definitions, extracting:
 * - YAML frontmatter metadata
 * - Skill type identifier
 * - Generation strategy
 * - Body content sections
 *
 * @example
 * ```typescript
 * const parser = new SkillParser();
 * const result = parser.parse(`
 * ---
 * id: my-skill
 * name: My Skill
 * description: A sample skill
 * skillType: cloud-infrastructure
 * ---
 * # Introduction
 * This is the skill body.
 * `);
 *
 * console.log(result.ast?.skillType); // 'cloud-infrastructure'
 * console.log(result.ast?.generationStrategy); // 'infrastructure-as-code'
 * ```
 */
export class SkillParser {
    config;
    /**
     * Create a new skill parser.
     *
     * @param config - Parser configuration options
     */
    constructor(config = {}) {
        this.config = { ...DEFAULT_PARSER_CONFIG, ...config };
    }
    /**
     * Parse a skill specification string.
     *
     * @param content - Raw Markdown content with optional frontmatter
     * @returns Parse result with AST and any errors
     */
    parse(content) {
        const errors = [];
        const warnings = [];
        // Parse frontmatter
        const frontmatterResult = this.parseFrontmatter(content);
        if (!frontmatterResult.metadata) {
            return {
                ast: null,
                errors: frontmatterResult.errors,
                warnings: frontmatterResult.warnings,
                isSuccess: false,
            };
        }
        errors.push(...frontmatterResult.errors);
        warnings.push(...frontmatterResult.warnings);
        // Determine skill type
        const skillType = this.determineSkillType(frontmatterResult.metadata, frontmatterResult.rawBody);
        const generationStrategy = SKILL_TYPE_STRATEGY[skillType];
        // Parse body content
        const bodyNodes = this.parseBody(frontmatterResult.rawBody);
        // Validate the parsed content
        const validationResults = this.validateMetadata(frontmatterResult.metadata);
        for (const result of validationResults) {
            if (result.severity === "warning") {
                warnings.push(result);
            }
            else {
                errors.push(result);
            }
        }
        // Word count validation
        if (this.config.validateWordCount) {
            const wordCount = this.countWords(frontmatterResult.rawBody);
            if (wordCount > this.config.maxBodyWords) {
                warnings.push({
                    message: `Body exceeds ${this.config.maxBodyWords} words (${wordCount} words)`,
                    severity: "warning",
                    code: "WORD_COUNT_EXCEEDED",
                });
            }
        }
        // Build AST
        const ast = {
            frontmatter: frontmatterResult.metadata,
            rawFrontmatter: frontmatterResult.rawFrontmatter,
            body: bodyNodes,
            rawBody: frontmatterResult.rawBody,
            isValid: errors.length === 0,
            skillType,
            generationStrategy,
        };
        return {
            ast,
            errors,
            warnings,
            isSuccess: errors.filter((e) => e.severity === "error").length === 0,
        };
    }
    /**
     * Parse a skill specification file.
     *
     * @param _filePath - Path to the skill file (unused - requires file system access)
     * @returns Parse result with AST and any errors
     */
    parseFile(_filePath) {
        // Using Node.js fs module would require async or sync read
        // For now, this is a placeholder that throws if called directly
        throw new Error(`parseFile requires file system access. Use parse() with file content instead.`);
    }
    // ========================================================================
    // Frontmatter Parsing
    // ========================================================================
    parseFrontmatter(content) {
        const errors = [];
        const warnings = [];
        const match = FRONTMATTER_PATTERN.exec(content);
        if (!match) {
            return {
                metadata: null,
                rawFrontmatter: "",
                rawBody: content.trim(),
                errors: [
                    {
                        message: "No valid frontmatter block found",
                        severity: "error",
                        location: { start: { line: 1, column: 1 }, end: { line: 1, column: 1 } },
                        code: "NO_FRONTMATTER",
                    },
                ],
                warnings: [],
            };
        }
        const rawFrontmatter = match[1] ?? "";
        const rawBody = match[2] ?? content.slice(match[0].length).trim();
        // Parse YAML frontmatter (simple key-value parsing)
        const metadata = this.parseYamlFrontmatter(rawFrontmatter, errors);
        return {
            metadata,
            rawFrontmatter,
            rawBody,
            errors,
            warnings,
        };
    }
    parseYamlFrontmatter(yaml, errors) {
        const lines = yaml.split("\n");
        const data = {};
        const objectStack = [];
        let inMultilineValue = false;
        let multilineKey = null;
        let multilineValue = [];
        let lastArrayKey = null;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineNum = i + 1;
            // Skip empty lines
            if (line.trim() === "") {
                if (inMultilineValue && multilineKey) {
                    multilineValue.push("");
                }
                continue;
            }
            // Check for key-value pair
            const kvMatch = line.match(/^(\s*)([a-zA-Z_][a-zA-Z0-9_-]*)\s*:\s*(.*)$/);
            if (kvMatch) {
                const key = kvMatch[2];
                const value = kvMatch[3];
                const keyIndent = kvMatch[1].length;
                // Close previous multiline value if any
                if (inMultilineValue && multilineKey) {
                    // Find the parent object for the multiline value
                    const parentObj = objectStack.length > 0
                        ? objectStack[objectStack.length - 1].obj
                        : data;
                    parentObj[multilineKey] = multilineValue.join("\n");
                    inMultilineValue = false;
                    multilineKey = null;
                    multilineValue = [];
                }
                // Pop objects from stack that are at same or deeper indentation
                while (objectStack.length > 0 && objectStack[objectStack.length - 1].indent >= keyIndent) {
                    objectStack.pop();
                }
                // Check for multiline value indicator
                if (value === "|" || value === ">") {
                    inMultilineValue = true;
                    multilineKey = key;
                    multilineValue = [];
                    continue;
                }
                // Get the current target object
                const targetObj = objectStack.length > 0
                    ? objectStack[objectStack.length - 1].obj
                    : data;
                // Check for nested object or array
                if (value === "") {
                    // Start of nested structure
                    const newObj = {};
                    targetObj[key] = newObj;
                    objectStack.push({ key, obj: newObj, indent: keyIndent });
                    lastArrayKey = null; // Reset array tracking
                    continue;
                }
                // Parse the value
                const parsedValue = this.parseYamlValue(value);
                targetObj[key] = parsedValue;
                lastArrayKey = null; // Reset array tracking
                continue;
            }
            // Check for array item
            const arrayMatch = line.match(/^(\s*)-\s+(.*)$/);
            if (arrayMatch) {
                const value = arrayMatch[2];
                const arrayIndent = arrayMatch[1].length;
                const parsedValue = this.parseYamlValue(value);
                // Pop objects from stack that are at deeper indentation
                while (objectStack.length > 0 && objectStack[objectStack.length - 1].indent >= arrayIndent) {
                    objectStack.pop();
                }
                // Get the current target object
                const targetObj = objectStack.length > 0
                    ? objectStack[objectStack.length - 1].obj
                    : data;
                // Find or create the array
                // For arrays, we need to know which key the array belongs to
                // The key should be the most recent key that was set before this array item
                if (lastArrayKey && targetObj[lastArrayKey] && Array.isArray(targetObj[lastArrayKey])) {
                    targetObj[lastArrayKey].push(parsedValue);
                }
                else {
                    // Find the first array in the target object or use the stack key
                    const stackKey = objectStack.length > 0 ? objectStack[objectStack.length - 1].key : null;
                    if (stackKey) {
                        // The array belongs to the parent's key
                        const parentObj = objectStack.length > 1
                            ? objectStack[objectStack.length - 2].obj
                            : data;
                        if (!Array.isArray(parentObj[stackKey])) {
                            parentObj[stackKey] = [];
                            lastArrayKey = stackKey;
                        }
                        parentObj[stackKey].push(parsedValue);
                    }
                    else {
                        // Top-level array - find existing array key or skip
                        for (const [objKey, objValue] of Object.entries(targetObj)) {
                            if (Array.isArray(objValue)) {
                                objValue.push(parsedValue);
                                lastArrayKey = objKey;
                                break;
                            }
                        }
                    }
                }
                continue;
            }
            // Multiline value continuation
            if (inMultilineValue && multilineKey) {
                multilineValue.push(line);
                continue;
            }
            // Unrecognized line - add warning
            warnings.push({
                message: `Unrecognized YAML syntax at line ${lineNum}`,
                severity: "warning",
                location: {
                    start: { line: lineNum, column: 1 },
                    end: { line: lineNum, column: line.length + 1 },
                },
                code: "YAML_SYNTAX_WARNING",
            });
        }
        // Close any remaining multiline value
        if (inMultilineValue && multilineKey) {
            const parentObj = objectStack.length > 0
                ? objectStack[objectStack.length - 1].obj
                : data;
            parentObj[multilineKey] = multilineValue.join("\n");
        }
        // Validate required fields
        if (!data.id) {
            errors.push({
                message: "Missing required field: id",
                severity: "error",
                code: "MISSING_REQUIRED_FIELD",
            });
        }
        if (!data.name) {
            errors.push({
                message: "Missing required field: name",
                severity: "error",
                code: "MISSING_REQUIRED_FIELD",
            });
        }
        if (!data.description) {
            errors.push({
                message: "Missing required field: description",
                severity: "error",
                code: "MISSING_REQUIRED_FIELD",
            });
        }
        // If there are required field errors, return null
        if (errors.some((e) => e.code === "MISSING_REQUIRED_FIELD")) {
            return null;
        }
        return this.buildFrontmatterMetadata(data);
    }
    parseYamlValue(value) {
        const trimmed = value.trim();
        // Boolean
        if (trimmed === "true")
            return true;
        if (trimmed === "false")
            return false;
        // Null
        if (trimmed === "null" || trimmed === "~")
            return null;
        // Number
        const num = Number(trimmed);
        if (!isNaN(num) && trimmed !== "") {
            return num;
        }
        // Quoted string
        if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
            (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
            return trimmed.slice(1, -1);
        }
        // Plain string
        return trimmed;
    }
    buildFrontmatterMetadata(data) {
        const metadata = {
            id: String(data.id ?? ""),
            name: String(data.name ?? ""),
            description: String(data.description ?? ""),
        };
        // Optional fields
        if (data.version)
            metadata.version = String(data.version);
        if (data.skillType) {
            // Store the skill type as-is; validation will check if it's valid
            metadata.skillType = String(data.skillType);
        }
        if (data.triggers && Array.isArray(data.triggers)) {
            metadata.triggers = data.triggers.map(String);
        }
        // Parameters
        if (data.parameters && typeof data.parameters === "object") {
            metadata.parameters = this.parseParameters(data.parameters);
        }
        // Evaluations
        if (data.evaluations && Array.isArray(data.evaluations)) {
            metadata.evaluations = this.parseEvaluations(data.evaluations);
        }
        // Properties
        if (data.properties && Array.isArray(data.properties)) {
            metadata.properties = this.parseProperties(data.properties);
        }
        // Gatekeeping
        if (data.gatekeeping && typeof data.gatekeeping === "object") {
            metadata.gatekeeping = this.parseGatekeeping(data.gatekeeping);
        }
        // Cross-runtime
        if (data.crossRuntime && typeof data.crossRuntime === "object") {
            metadata.crossRuntime = this.parseCrossRuntime(data.crossRuntime);
        }
        return metadata;
    }
    parseParameters(data) {
        const params = {};
        for (const [key, value] of Object.entries(data)) {
            if (value && typeof value === "object") {
                const paramDef = value;
                params[key] = {
                    name: key,
                    type: paramDef.type ? String(paramDef.type) : "", // Empty string indicates missing type
                    description: paramDef.description ? String(paramDef.description) : undefined,
                    required: paramDef.required === true,
                    default: paramDef.default,
                    enum: Array.isArray(paramDef.enum) ? paramDef.enum.map(String) : undefined,
                    pattern: paramDef.pattern ? String(paramDef.pattern) : undefined,
                    minimum: typeof paramDef.minimum === "number" ? paramDef.minimum : undefined,
                    maximum: typeof paramDef.maximum === "number" ? paramDef.maximum : undefined,
                };
            }
        }
        return params;
    }
    parseEvaluations(data) {
        return data
            .filter((item) => item !== null && typeof item === "object")
            .map((item) => ({
            sampleInput: item.sampleInput ?? {},
            expectedBehavior: String(item.expectedBehavior ?? ""),
        }));
    }
    parseProperties(data) {
        return data
            .filter((item) => item !== null && typeof item === "object")
            .map((item) => ({
            name: String(item.name ?? ""),
            description: String(item.description ?? ""),
            testable: item.testable === true,
            invariant: item.invariant ? String(item.invariant) : undefined,
        }));
    }
    parseGatekeeping(data) {
        return {
            enabled: data.enabled === true,
            rules: Array.isArray(data.rules) ? data.rules.map(String) : undefined,
        };
    }
    parseCrossRuntime(data) {
        const runtimes = Array.isArray(data.runtimes)
            ? data.runtimes.filter((r) => r === "python" || r === "typescript")
            : ["python", "typescript"];
        return {
            enabled: data.enabled === true,
            runtimes,
        };
    }
    // ========================================================================
    // Skill Type Detection
    // ========================================================================
    determineSkillType(metadata, body) {
        // If skill type is explicitly set, use it
        if (metadata.skillType && this.isValidSkillType(metadata.skillType)) {
            return metadata.skillType;
        }
        // Detect skill type from content keywords
        const content = `${metadata.name} ${metadata.description} ${body}`.toLowerCase();
        const scores = {
            "cloud-infrastructure": 0,
            narrative: 0,
            "data-processing": 0,
            "api-client": 0,
        };
        // Score each skill type based on keyword matches
        for (const [skillType, patterns] of Object.entries(SKILL_TYPE_KEYWORDS)) {
            for (const pattern of patterns) {
                const matches = content.match(pattern);
                if (matches) {
                    scores[skillType] += matches.length;
                }
            }
        }
        // Find the highest scoring type
        let maxScore = 0;
        let detectedType = "cloud-infrastructure"; // Default
        for (const [type, score] of Object.entries(scores)) {
            if (score > maxScore) {
                maxScore = score;
                detectedType = type;
            }
        }
        return detectedType;
    }
    isValidSkillType(type) {
        return type in SKILL_TYPE_STRATEGY;
    }
    // ========================================================================
    // Body Parsing
    // ========================================================================
    parseBody(content) {
        const nodes = [];
        let remaining = content;
        let position = 0;
        while (remaining.length > 0) {
            // Try to match code block
            const codeBlockMatch = remaining.match(/```(\w*)\n([\s\S]*?)```/);
            if (codeBlockMatch && codeBlockMatch.index === 0) {
                const node = {
                    type: "code-block",
                    language: codeBlockMatch[1] || null,
                    content: codeBlockMatch[2] || "",
                    location: this.createLocation(position, codeBlockMatch[0].length),
                };
                nodes.push(node);
                position += codeBlockMatch[0].length;
                remaining = remaining.slice(codeBlockMatch[0].length);
                continue;
            }
            // Try to match heading
            const headingMatch = remaining.match(/^(#{1,6})\s+(.+)$/m);
            if (headingMatch && headingMatch.index === 0) {
                const level = headingMatch[1].length;
                const title = headingMatch[2] || "";
                const node = {
                    type: "section",
                    level,
                    title,
                    content: "",
                    location: this.createLocation(position, headingMatch[0].length),
                };
                nodes.push(node);
                position += headingMatch[0].length;
                remaining = remaining.slice(headingMatch[0].length);
                continue;
            }
            // Check for next code block or heading
            const nextCodeBlock = remaining.search(/```/);
            const nextHeading = remaining.search(/^#{1,6}\s/m);
            let nextSpecial = -1;
            if (nextCodeBlock >= 0 && nextHeading >= 0) {
                nextSpecial = Math.min(nextCodeBlock, nextHeading);
            }
            else if (nextCodeBlock >= 0) {
                nextSpecial = nextCodeBlock;
            }
            else if (nextHeading >= 0) {
                nextSpecial = nextHeading;
            }
            if (nextSpecial > 0) {
                // Text before next special element
                const textContent = remaining.slice(0, nextSpecial);
                if (textContent.trim()) {
                    const node = {
                        type: "text",
                        content: textContent,
                        location: this.createLocation(position, textContent.length),
                    };
                    nodes.push(node);
                }
                position += textContent.length;
                remaining = remaining.slice(nextSpecial);
            }
            else if (nextSpecial === -1) {
                // Rest is plain text
                if (remaining.trim()) {
                    const node = {
                        type: "text",
                        content: remaining,
                        location: this.createLocation(position, remaining.length),
                    };
                    nodes.push(node);
                }
                break;
            }
            else {
                break;
            }
        }
        return nodes;
    }
    createLocation(start, length) {
        // Simple approximation - actual line/column would require more processing
        return {
            start: { line: 1, column: start + 1 },
            end: { line: 1, column: start + length + 1 },
        };
    }
    // ========================================================================
    // Validation
    // ========================================================================
    validateMetadata(metadata) {
        const errors = [];
        // Validate id format (kebab-case)
        if (metadata.id && !/^[a-z0-9-]+$/.test(metadata.id)) {
            errors.push({
                message: `Invalid id format: "${metadata.id}". Must be kebab-case (lowercase letters, numbers, and hyphens only)`,
                severity: "error",
                code: "INVALID_ID_FORMAT",
            });
        }
        // Validate skill type if present
        if (metadata.skillType && !this.isValidSkillType(metadata.skillType)) {
            errors.push({
                message: `Invalid skill type: "${metadata.skillType}". Must be one of: cloud-infrastructure, narrative, data-processing, api-client`,
                severity: "error",
                code: "INVALID_SKILL_TYPE",
            });
        }
        // Validate parameters if present
        if (metadata.parameters && this.config.validateParameters) {
            for (const [name, param] of Object.entries(metadata.parameters)) {
                if (!param.type) {
                    errors.push({
                        message: `Parameter "${name}" is missing type definition`,
                        severity: "warning",
                        code: "MISSING_PARAMETER_TYPE",
                    });
                }
            }
        }
        // Validate properties testability
        if (metadata.properties) {
            for (const prop of metadata.properties) {
                if (prop.testable && !prop.invariant) {
                    errors.push({
                        message: `Property "${prop.name}" is marked testable but has no invariant defined`,
                        severity: "warning",
                        code: "MISSING_PROPERTY_INVARIANT",
                    });
                }
            }
        }
        return errors;
    }
    countWords(text) {
        return text.split(/\s+/).filter((word) => word.length > 0).length;
    }
}
// ============================================================================
// Convenience Functions
// ============================================================================
/**
 * Parse a skill specification string with default configuration.
 *
 * @param content - Raw Markdown content with optional frontmatter
 * @returns Parse result with AST and any errors
 */
export function parseSkill(content) {
    const parser = new SkillParser();
    return parser.parse(content);
}
/**
 * Get the generation strategy for a skill type.
 *
 * @param skillType - The skill type identifier
 * @returns The corresponding generation strategy
 */
export function getGenerationStrategy(skillType) {
    return SKILL_TYPE_STRATEGY[skillType];
}
// Add warnings array that was referenced
const warnings = [];
//# sourceMappingURL=parser.js.map