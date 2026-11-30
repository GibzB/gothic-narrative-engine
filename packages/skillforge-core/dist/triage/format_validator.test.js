/**
 * Unit tests for FormatValidator
 * @module skillforge-core/triage
 */
import { describe, it, expect, run } from '../test_support/vitest_compat.js';
import { FormatValidator, FormatValidationErrorCode, validateFormat, createFormatValidator, } from './format_validator.js';
/**
 * `FormatValidator` reports `FormatValidationError`s, but `validate()` is typed with
 * the base `ValidationError`. Narrow here to read `formatCode` and `recoverable`.
 */
function formatErrors(result) {
    return (result.errors ?? []);
}
describe('FormatValidator', () => {
    describe('structure validation', () => {
        it('should reject null request', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate(null);
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(formatErrors(result)[0]?.formatCode).toBe(FormatValidationErrorCode.NULL_REQUEST);
        });
        it('should reject undefined request', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate(undefined);
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(formatErrors(result)[0]?.formatCode).toBe(FormatValidationErrorCode.NULL_REQUEST);
        });
        it('should reject non-object request (string)', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate('not an object');
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(formatErrors(result)[0]?.formatCode).toBe(FormatValidationErrorCode.NOT_AN_OBJECT);
        });
        it('should reject non-object request (number)', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate(42);
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(formatErrors(result)[0]?.formatCode).toBe(FormatValidationErrorCode.NOT_AN_OBJECT);
        });
        it('should reject array request', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate([]);
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(formatErrors(result)[0]?.formatCode).toBe(FormatValidationErrorCode.NOT_AN_OBJECT);
        });
    });
    describe('required fields validation', () => {
        it('should reject request missing id', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_ID)).toBe(true);
        });
        it('should reject request missing name', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_NAME)).toBe(true);
        });
        it('should reject request missing description', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_DESCRIPTION)).toBe(true);
        });
        it('should reject request missing parameters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_PARAMETERS)).toBe(true);
        });
        it('should reject request missing multiple required fields', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
            });
            expect(result.valid).toBe(false);
            expect(result.errors?.length).toBeGreaterThanOrEqual(3);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_NAME)).toBe(true);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_DESCRIPTION)).toBe(true);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.MISSING_PARAMETERS)).toBe(true);
        });
    });
    describe('field type validation', () => {
        it('should reject non-string id', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 123,
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_TYPE)).toBe(true);
        });
        it('should reject non-string name', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: { invalid: true },
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_NAME_TYPE)).toBe(true);
        });
        it('should reject non-string description', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: [],
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_DESCRIPTION_TYPE)).toBe(true);
        });
        it('should reject non-object parameters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: 'invalid',
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_PARAMETERS_TYPE)).toBe(true);
        });
        it('should reject array as parameters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: [],
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_PARAMETERS_TYPE)).toBe(true);
        });
        it('should reject null parameters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: null,
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_PARAMETERS_TYPE)).toBe(true);
        });
    });
    describe('empty string validation', () => {
        it('should reject empty name by default', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: '',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.EMPTY_NAME)).toBe(true);
        });
        it('should reject whitespace-only name by default', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: '   ',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.EMPTY_NAME)).toBe(true);
        });
        it('should reject empty description by default', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: '',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.EMPTY_DESCRIPTION)).toBe(true);
        });
        it('should allow empty strings when configured', async () => {
            const validator = new FormatValidator({ allowEmptyStrings: true });
            const result = await validator.validate({
                id: 'test-skill',
                name: '',
                description: '',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
    });
    describe('id format validation', () => {
        it('should accept valid kebab-case id', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'my-skill',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should accept id with numbers', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'skill-123',
                name: 'Skill 123',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should accept single-word id', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'skill',
                name: 'Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should reject id with uppercase letters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'My-Skill',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_FORMAT)).toBe(true);
        });
        it('should reject id with underscores', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'my_skill',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_FORMAT)).toBe(true);
        });
        it('should reject id starting with hyphen', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: '-my-skill',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_FORMAT)).toBe(true);
        });
        it('should reject id ending with hyphen', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'my-skill-',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_FORMAT)).toBe(true);
        });
        it('should reject id with consecutive hyphens', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'my--skill',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(false);
            expect(formatErrors(result).some(e => e.formatCode === FormatValidationErrorCode.INVALID_ID_FORMAT)).toBe(true);
        });
        it('should allow custom id pattern', async () => {
            const validator = new FormatValidator({
                idPattern: /^[A-Z_]+$/, // Uppercase letters and underscores
                validateIdFormat: true,
            });
            const result = await validator.validate({
                id: 'MY_SKILL',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should skip id format validation when disabled', async () => {
            const validator = new FormatValidator({ validateIdFormat: false });
            const result = await validator.validate({
                id: 'My_Invalid_ID',
                name: 'My Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
    });
    describe('valid requests', () => {
        it('should accept minimal valid request', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
            expect(result.errors).toBeUndefined();
        });
        it('should accept request with additional fields', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: { param1: { type: 'string' } },
                version: '1.0.0',
                skillType: 'cloud-infrastructure',
                metadata: { author: 'test' },
            });
            expect(result.valid).toBe(true);
        });
        it('should accept request with complex parameters', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {
                    input: {
                        type: 'object',
                        properties: {
                            name: { type: 'string' },
                            count: { type: 'number' },
                        },
                    },
                },
            });
            expect(result.valid).toBe(true);
        });
    });
    describe('error codes', () => {
        it('should return descriptive error codes for missing fields', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({});
            expect(result.valid).toBe(false);
            expect(result.errors).toBeDefined();
            expect(result.errors?.length).toBeGreaterThanOrEqual(4);
            // Each error should have a formatCode
            for (const error of formatErrors(result)) {
                expect(error.formatCode).toBeDefined();
                expect(error.code).toBeDefined();
                expect(error.message).toBeDefined();
                expect(error.recoverable).toBeDefined();
            }
        });
        it('should include field name in validation errors', async () => {
            const validator = new FormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: 'invalid',
            });
            expect(result.valid).toBe(false);
            const error = formatErrors(result).find(e => e.formatCode === FormatValidationErrorCode.INVALID_PARAMETERS_TYPE);
            expect(error?.field).toBe('parameters');
        });
    });
    describe('convenience functions', () => {
        it('should work with createFormatValidator', async () => {
            const validator = createFormatValidator();
            const result = await validator.validate({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should work with validateFormat function', async () => {
            const result = await validateFormat({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(result.valid).toBe(true);
        });
        it('should work with validateFormat function and options', async () => {
            const result = await validateFormat({
                id: 'INVALID',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            }, { validateIdFormat: false });
            expect(result.valid).toBe(true);
        });
    });
    describe('isValid method', () => {
        it('should return true for valid request', async () => {
            const validator = new FormatValidator();
            const isValid = await validator.isValid({
                id: 'test-skill',
                name: 'Test Skill',
                description: 'A test skill',
                parameters: {},
            });
            expect(isValid).toBe(true);
        });
        it('should return false for invalid request', async () => {
            const validator = new FormatValidator();
            const isValid = await validator.isValid({
                id: 'test-skill',
                // missing required fields
            });
            expect(isValid).toBe(false);
        });
    });
});
run();
//# sourceMappingURL=format_validator.test.js.map