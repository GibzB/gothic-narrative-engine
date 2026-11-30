/**
 * Triage module for skill request validation
 * @module skillforge-core/triage
 *
 * The triage module validates skill requests before they enter the pipeline:
 * - Format validation (request structure and required fields)
 * - Permission checking (source validation and rate limiting)
 */

// Format validator (placeholder - will be implemented in task 2.2.1)
export type {
  SkillRequest,
  FormatValidationError,
  FormatValidatorOptions,
} from './format_validator.js';

export {
  FormatValidator,
  FormatValidationErrorCode,
  createFormatValidator,
  validateFormat,
} from './format_validator.js';

// Permission checker
export {
  PermissionChecker,
  createPermissionChecker,
  type PermissionCheckerConfig,
  type PermissionCheckRequest,
  type PermissionCheckResult,
  type RequestSource,
  type RateLimitInfo,
  type SecurityEvent,
} from './permission_checker.js';
