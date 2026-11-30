/**
 * Error handling utilities for Kiro-SkillForge
 * @module skillforge-core/utils/errors
 */
/**
 * Error codes for Kiro-SkillForge
 */
export declare enum ErrorCode {
    UNKNOWN_ERROR = "UNKNOWN_ERROR",
    INTERNAL_ERROR = "INTERNAL_ERROR",
    VALIDATION_ERROR = "VALIDATION_ERROR",
    INVALID_INPUT = "INVALID_INPUT",
    MISSING_REQUIRED_FIELD = "MISSING_REQUIRED_FIELD",
    INVALID_FORMAT = "INVALID_FORMAT",
    SCHEMA_VIOLATION = "SCHEMA_VIOLATION",
    PHASE_ERROR = "PHASE_ERROR",
    SYNTHESIS_ERROR = "SYNTHESIS_ERROR",
    PBT_ERROR = "PBT_ERROR",
    DIAGNOSTICS_ERROR = "DIAGNOSTICS_ERROR",
    COMPILATION_ERROR = "COMPILATION_ERROR",
    TRIAGE_ERROR = "TRIAGE_ERROR",
    PERMISSION_DENIED = "PERMISSION_DENIED",
    RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED",
    INVALID_REQUEST = "INVALID_REQUEST",
    FILE_NOT_FOUND = "FILE_NOT_FOUND",
    FILE_READ_ERROR = "FILE_READ_ERROR",
    FILE_WRITE_ERROR = "FILE_WRITE_ERROR",
    PARSE_ERROR = "PARSE_ERROR",
    CONFIG_ERROR = "CONFIG_ERROR",
    INVALID_CONFIGURATION = "INVALID_CONFIGURATION",
    MISSING_CONFIGURATION = "MISSING_CONFIGURATION",
    ENVIRONMENT_ERROR = "ENVIRONMENT_ERROR",
    MISSING_DEPENDENCY = "MISSING_DEPENDENCY",
    VERSION_MISMATCH = "VERSION_MISMATCH",
    TEST_ERROR = "TEST_ERROR",
    TEST_TIMEOUT = "TEST_TIMEOUT",
    PROPERTY_VIOLATION = "PROPERTY_VIOLATION",
    ASSERTION_FAILED = "ASSERTION_FAILED",
    GATEKEEPING_ERROR = "GATEKEEPING_ERROR",
    VULNERABILITY_DETECTED = "VULNERABILITY_DETECTED",
    SECURITY_VIOLATION = "SECURITY_VIOLATION",
    EVIDENCE_ERROR = "EVIDENCE_ERROR",
    EVIDENCE_STORAGE_FAILED = "EVIDENCE_STORAGE_FAILED",
    EVIDENCE_RETRIEVAL_FAILED = "EVIDENCE_RETRIEVAL_FAILED"
}
/**
 * Error categories for classification
 */
export declare enum ErrorCategory {
    /** User input errors - can be corrected by user */
    USER = "USER",
    /** System errors - internal issues */
    SYSTEM = "SYSTEM",
    /** Configuration errors - setup issues */
    CONFIGURATION = "CONFIGURATION",
    /** Security errors - access or vulnerability issues */
    SECURITY = "SECURITY"
}
/**
 * Error severity levels
 */
export declare enum ErrorSeverity {
    /** Low severity - warning level */
    LOW = "LOW",
    /** Medium severity - should be addressed */
    MEDIUM = "MEDIUM",
    /** High severity - blocks execution */
    HIGH = "HIGH",
    /** Critical severity - immediate attention required */
    CRITICAL = "CRITICAL"
}
/**
 * Error details interface
 */
export interface ErrorDetails {
    /** Error code */
    code: ErrorCode;
    /** Error category */
    category: ErrorCategory;
    /** Error severity */
    severity: ErrorSeverity;
    /** Error message */
    message: string;
    /** Additional context */
    context?: Record<string, unknown>;
    /** Original error if wrapping */
    cause?: Error;
    /** File path where error occurred */
    filePath?: string;
    /** Line number where error occurred */
    lineNumber?: number;
    /** Whether the error is recoverable */
    recoverable?: boolean;
    /** Suggested remediation steps */
    remediation?: string[];
}
/**
 * Custom error class for Kiro-SkillForge
 *
 * Provides structured error information with codes, categories, and remediation.
 */
export declare class SkillForgeError extends Error {
    /** Error code */
    readonly code: ErrorCode;
    /** Error category */
    readonly category: ErrorCategory;
    /** Error severity */
    readonly severity: ErrorSeverity;
    /** Additional details */
    readonly details?: Record<string, unknown> | undefined;
    /** File path where error occurred */
    readonly filePath?: string | undefined;
    /** Line number where error occurred */
    readonly lineNumber?: number | undefined;
    /** Whether the error is recoverable */
    readonly recoverable: boolean;
    /** Remediation steps */
    readonly remediation?: string[] | undefined;
    /**
     * Create a new SkillForgeError
     *
     * @param code - Error code
     * @param message - Error message
     * @param options - Additional error options
     */
    constructor(code: ErrorCode, message: string, options?: {
        details?: Record<string, unknown> | undefined;
        cause?: Error | undefined;
        filePath?: string | undefined;
        lineNumber?: number | undefined;
        remediation?: string[] | undefined;
    });
    /**
     * Create a SkillForgeError from an unknown error
     *
     * @param error - Unknown error to convert
     * @param code - Error code to use (defaults to UNKNOWN_ERROR)
     * @returns SkillForgeError instance
     */
    static fromUnknown(error: unknown, code?: ErrorCode): SkillForgeError;
    /**
     * Convert error to JSON-serializable object
     *
     * @returns JSON representation
     */
    toJSON(): Record<string, unknown>;
    /**
     * Create a user-friendly error message
     *
     * @returns Formatted error message
     */
    toUserMessage(): string;
}
/**
 * Create a validation error
 *
 * @param message - Error message
 * @param field - Field that failed validation
 * @param options - Additional options
 * @returns SkillForgeError instance
 */
export declare function createValidationError(message: string, field?: string, options?: {
    lineNumber?: number;
    remediation?: string[];
}): SkillForgeError;
/**
 * Create a file not found error
 *
 * @param filePath - Path to missing file
 * @returns SkillForgeError instance
 */
export declare function createFileNotFoundError(filePath: string): SkillForgeError;
/**
 * Create a parse error
 *
 * @param filePath - Path to file with parse error
 * @param message - Error message
 * @param lineNumber - Line number where error occurred
 * @returns SkillForgeError instance
 */
export declare function createParseError(filePath: string, message: string, lineNumber?: number): SkillForgeError;
/**
 * Create a phase execution error
 *
 * @param phaseName - Name of the phase that failed
 * @param message - Error message
 * @param cause - Original error
 * @returns SkillForgeError instance
 */
export declare function createPhaseError(phaseName: string, message: string, cause?: Error): SkillForgeError;
/**
 * Assert a condition and throw if false
 *
 * @param condition - Condition to assert
 * @param message - Error message if assertion fails
 * @param code - Error code (defaults to ASSERTION_FAILED)
 * @throws SkillForgeError if condition is false
 */
export declare function assert(condition: boolean, message: string, code?: ErrorCode): asserts condition;
/**
 * Try to execute a function and wrap any errors
 *
 * @param fn - Function to execute
 * @param code - Error code to use for wrapped errors
 * @returns Function result
 * @throws SkillForgeError if function throws
 */
export declare function tryWrap<T>(fn: () => Promise<T>, code?: ErrorCode): Promise<T>;
/**
 * Try to execute a synchronous function and wrap any errors
 *
 * @param fn - Function to execute
 * @param code - Error code to use for wrapped errors
 * @returns Function result
 * @throws SkillForgeError if function throws
 */
export declare function tryWrapSync<T>(fn: () => T, code?: ErrorCode): T;
//# sourceMappingURL=errors.d.ts.map