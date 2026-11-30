/**
 * Unit tests for SyntaxChecker
 */
import { describe, it, expect, run } from '../test_support/vitest_compat.js';
import { SyntaxChecker, validateSyntax } from './syntax_checker.js';
describe('SyntaxChecker', () => {
    const checker = new SyntaxChecker();
    /**
     * Helper to create a valid skill definition
     */
    const createValidSkill = () => ({
        id: 'my-skill',
        name: 'My Skill',
        description: 'A test skill',
        version: '1.0.0',
        skillType: 'cloud-infrastructure',
        parameters: [
            {
                name: 'param1',
                type: 'string',
                required: true,
                description: 'First parameter',
            },
        ],
    });
    describe('validateIdPattern', () => {
        it('should accept valid kebab-case ids', async () => {
            const validIds = [
                'my-skill',
                'a',
                'abc',
                'a1',
                'my-skill-name',
                'skill-123-name',
                'a-b-c-d-e',
            ];
            for (const id of validIds) {
                const skill = { ...createValidSkill(), id };
                const result = await checker.validate(skill);
                expect(result.valid, `Expected "${id}" to be valid`).toBe(true);
            }
        });
        it('should reject invalid kebab-case ids', async () => {
            const invalidIds = [
                'My-Skill', // uppercase
                'mySkill', // camelCase
                'my_skill', // snake_case
                'my--skill', // consecutive hyphens
                '-my-skill', // starts with hyphen
                'my-skill-', // ends with hyphen
                '', // empty
            ];
            for (const id of invalidIds) {
                const skill = { ...createValidSkill(), id };
                const result = await checker.validate(skill);
                expect(result.valid, `Expected "${id}" to be invalid`).toBe(false);
                expect(result.errors?.some((e) => e.field === 'id')).toBe(true);
            }
        });
        it('should reject id exceeding maximum length', async () => {
            const skill = {
                ...createValidSkill(),
                id: 'a' + '-b'.repeat(64), // 129 characters
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.field === 'id' && e.message.includes('maximum length'))).toBe(true);
        });
    });
    describe('validateVersionPattern', () => {
        it('should accept valid semver versions', async () => {
            const validVersions = ['1.0.0', '0.0.1', '10.20.30', '1.0.0-beta', '2.0.0-rc1'];
            for (const version of validVersions) {
                const skill = { ...createValidSkill(), version };
                const result = await checker.validate(skill);
                expect(result.valid, `Expected version "${version}" to be valid`).toBe(true);
            }
        });
        it('should reject invalid version formats', async () => {
            const invalidVersions = ['1.0', 'v1.0.0', '1.0.0.0', 'invalid', ''];
            for (const version of invalidVersions) {
                const skill = { ...createValidSkill(), version };
                const result = await checker.validate(skill);
                expect(result.valid, `Expected version "${version}" to be invalid`).toBe(false);
                expect(result.errors?.some((e) => e.field === 'version')).toBe(true);
            }
        });
    });
    describe('validateSkillType', () => {
        it('should accept valid skill types', async () => {
            const validTypes = ['cloud-infrastructure', 'narrative', 'data-processing', 'api-client'];
            for (const skillType of validTypes) {
                const skill = { ...createValidSkill(), skillType };
                const result = await checker.validate(skill);
                expect(result.valid, `Expected skillType "${skillType}" to be valid`).toBe(true);
            }
        });
        it('should reject invalid skill types', async () => {
            const skill = { ...createValidSkill(), skillType: 'invalid-type' };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.field === 'skillType')).toBe(true);
        });
    });
    describe('validateParameters', () => {
        it('should accept valid parameters', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'param1',
                        type: 'string',
                        required: true,
                        description: 'String parameter',
                    },
                    {
                        name: 'param2',
                        type: 'number',
                        required: false,
                        description: 'Number parameter',
                        defaultValue: 0,
                        minimum: 0,
                        maximum: 100,
                    },
                    {
                        name: 'param3',
                        type: 'boolean',
                        required: false,
                        description: 'Boolean parameter',
                        defaultValue: false,
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should validate enum values for string type', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'choice',
                        type: 'string',
                        required: true,
                        description: 'Choice parameter',
                        enum: ['option1', 'option2', 'option3'],
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject non-string enum values for string type', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'choice',
                        type: 'string',
                        required: true,
                        description: 'Choice parameter',
                        enum: ['valid', 123, 'also-valid'],
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.field?.includes('enum'))).toBe(true);
        });
        it('should validate pattern is valid regex', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'email',
                        type: 'string',
                        required: true,
                        description: 'Email parameter',
                        pattern: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$',
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject invalid regex pattern', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'invalid',
                        type: 'string',
                        required: true,
                        description: 'Invalid pattern',
                        pattern: '[invalid(regex',
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.field?.includes('pattern'))).toBe(true);
        });
        it('should validate minimum <= maximum for numeric types', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        name: 'count',
                        type: 'number',
                        required: true,
                        description: 'Count parameter',
                        minimum: 10,
                        maximum: 5,
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.message.includes('minimum cannot be greater than maximum'))).toBe(true);
        });
        it('should reject missing required parameter fields', async () => {
            const skill = {
                ...createValidSkill(),
                parameters: [
                    {
                        // Missing name, type, required, description
                        name: '',
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.message.includes('name'))).toBe(true);
        });
    });
    describe('validateProperties', () => {
        it('should accept valid properties', async () => {
            const skill = {
                ...createValidSkill(),
                properties: [
                    {
                        id: 'prop-1',
                        name: 'Property One',
                        description: 'First property',
                        enabled: true,
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject missing required property fields', async () => {
            const skill = {
                ...createValidSkill(),
                properties: [
                    {
                        id: '',
                        name: '',
                        description: '',
                        enabled: 'true',
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
        });
    });
    describe('validateEvaluations', () => {
        it('should accept valid evaluations', async () => {
            const skill = {
                ...createValidSkill(),
                evaluations: [
                    {
                        id: 'eval-1',
                        name: 'Evaluation One',
                        expected: { result: 'success' },
                        critical: true,
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject evaluations with missing required fields', async () => {
            const skill = {
                ...createValidSkill(),
                evaluations: [
                    {
                        id: '',
                        name: '',
                        expected: null,
                    },
                ],
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
        });
    });
    describe('validateGatekeeping', () => {
        it('should accept valid gatekeeping config', async () => {
            const skill = {
                ...createValidSkill(),
                gatekeeping: {
                    enabled: true,
                    vulnerabilityPatterns: ['sql-injection', 'xss'],
                    timeoutMs: 5000,
                    failOnCritical: true,
                },
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject gatekeeping with missing enabled field', async () => {
            const skill = {
                ...createValidSkill(),
                gatekeeping: {
                    enabled: 'true',
                },
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
        });
    });
    describe('validateCrossRuntime', () => {
        it('should accept valid cross-runtime config', async () => {
            const skill = {
                ...createValidSkill(),
                crossRuntime: {
                    enabled: true,
                    targets: ['python', 'typescript'],
                    outputDir: './dist',
                },
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject invalid cross-runtime targets', async () => {
            const skill = {
                ...createValidSkill(),
                crossRuntime: {
                    enabled: true,
                    targets: ['python', 'invalid-runtime'],
                },
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.field?.includes('targets'))).toBe(true);
        });
        it('should reject duplicate cross-runtime targets', async () => {
            const skill = {
                ...createValidSkill(),
                crossRuntime: {
                    enabled: true,
                    targets: ['python', 'python', 'typescript'],
                },
            };
            const result = await checker.validate(skill);
            expect(result.valid).toBe(false);
            expect(result.errors?.some((e) => e.message.includes('duplicate'))).toBe(true);
        });
    });
    describe('validateSyntax convenience function', () => {
        it('should validate a valid skill definition', async () => {
            const skill = createValidSkill();
            const result = await validateSyntax(skill);
            expect(result.valid).toBe(true);
        });
        it('should reject an invalid skill definition', async () => {
            const skill = { ...createValidSkill(), id: 'Invalid-Id' };
            const result = await validateSyntax(skill);
            expect(result.valid).toBe(false);
        });
    });
    describe('isValid helper', () => {
        it('should return true for valid skill', async () => {
            const skill = createValidSkill();
            const isValid = await checker.isValid(skill);
            expect(isValid).toBe(true);
        });
        it('should return false for invalid skill', async () => {
            const skill = { ...createValidSkill(), skillType: 'invalid' };
            const isValid = await checker.isValid(skill);
            expect(isValid).toBe(false);
        });
    });
});
run();
//# sourceMappingURL=syntax_checker.test.js.map