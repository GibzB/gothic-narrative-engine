/**
 * Type definitions for the Synthesis Engine.
 *
 * These types define the Abstract Syntax Tree (AST) structures
 * used to represent parsed skill specifications.
 *
 * @module synthesis/types
 */
/**
 * Mapping from skill type to generation strategy.
 */
export const SKILL_TYPE_STRATEGY = {
    "cloud-infrastructure": "infrastructure-as-code",
    narrative: "interactive-narrative",
    "data-processing": "data-pipeline",
    "api-client": "api-wrapper",
};
/**
 * Default parser configuration.
 */
export const DEFAULT_PARSER_CONFIG = {
    maxBodyWords: 1500,
    validateWordCount: true,
    requireSkillType: false,
    validateParameters: true,
};
//# sourceMappingURL=types.js.map