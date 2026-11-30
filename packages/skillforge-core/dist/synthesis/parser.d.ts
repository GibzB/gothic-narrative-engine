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
import type { GenerationType, ParserConfig, ParseResult, SkillType } from "./types.js";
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
export declare class SkillParser {
    private readonly config;
    /**
     * Create a new skill parser.
     *
     * @param config - Parser configuration options
     */
    constructor(config?: Partial<ParserConfig>);
    /**
     * Parse a skill specification string.
     *
     * @param content - Raw Markdown content with optional frontmatter
     * @returns Parse result with AST and any errors
     */
    parse(content: string): ParseResult;
    /**
     * Parse a skill specification file.
     *
     * @param _filePath - Path to the skill file (unused - requires file system access)
     * @returns Parse result with AST and any errors
     */
    parseFile(_filePath: string): ParseResult;
    private parseFrontmatter;
    private parseYamlFrontmatter;
    private parseYamlValue;
    private buildFrontmatterMetadata;
    private parseParameters;
    private parseEvaluations;
    private parseProperties;
    private parseGatekeeping;
    private parseCrossRuntime;
    private determineSkillType;
    private isValidSkillType;
    private parseBody;
    private createLocation;
    private validateMetadata;
    private countWords;
}
/**
 * Parse a skill specification string with default configuration.
 *
 * @param content - Raw Markdown content with optional frontmatter
 * @returns Parse result with AST and any errors
 */
export declare function parseSkill(content: string): ParseResult;
/**
 * Get the generation strategy for a skill type.
 *
 * @param skillType - The skill type identifier
 * @returns The corresponding generation strategy
 */
export declare function getGenerationStrategy(skillType: SkillType): GenerationType;
//# sourceMappingURL=parser.d.ts.map