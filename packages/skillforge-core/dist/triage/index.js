/**
 * Triage module for skill request validation
 * @module skillforge-core/triage
 *
 * The triage module validates skill requests before they enter the pipeline:
 * - Format validation (request structure and required fields)
 * - Permission checking (source validation and rate limiting)
 */
export { FormatValidator, FormatValidationErrorCode, createFormatValidator, validateFormat, } from './format_validator.js';
// Permission checker
export { PermissionChecker, createPermissionChecker, } from './permission_checker.js';
//# sourceMappingURL=index.js.map