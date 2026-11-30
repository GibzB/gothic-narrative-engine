/**
 * Error handling utilities for Kiro-SkillForge
 * @module skillforge-core/utils/errors
 */

/**
 * Error codes for Kiro-SkillForge
 */
export enum ErrorCode {
  // General errors
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
  INTERNAL_ERROR = 'INTERNAL_ERROR',

  // Validation errors
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  MISSING_REQUIRED_FIELD = 'MISSING_REQUIRED_FIELD',
  INVALID_FORMAT = 'INVALID_FORMAT',
  SCHEMA_VIOLATION = 'SCHEMA_VIOLATION',

  // Phase execution errors
  PHASE_ERROR = 'PHASE_ERROR',
  SYNTHESIS_ERROR = 'SYNTHESIS_ERROR',
  PBT_ERROR = 'PBT_ERROR',
  DIAGNOSTICS_ERROR = 'DIAGNOSTICS_ERROR',
  COMPILATION_ERROR = 'COMPILATION_ERROR',

  // Triage errors
  TRIAGE_ERROR = 'TRIAGE_ERROR',
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  INVALID_REQUEST = 'INVALID_REQUEST',

  // File I/O errors
  FILE_NOT_FOUND = 'FILE_NOT_FOUND',
  FILE_READ_ERROR = 'FILE_READ_ERROR',
  FILE_WRITE_ERROR = 'FILE_WRITE_ERROR',
  PARSE_ERROR = 'PARSE_ERROR',

  // Configuration errors
  CONFIG_ERROR = 'CONFIG_ERROR',
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  MISSING_CONFIGURATION = 'MISSING_CONFIGURATION',

  // Environment errors
  ENVIRONMENT_ERROR = 'ENVIRONMENT_ERROR',
  MISSING_DEPENDENCY = 'MISSING_DEPENDENCY',
  VERSION_MISMATCH = 'VERSION_MISMATCH',

  // Test execution errors
  TEST_ERROR = 'TEST_ERROR',
  TEST_TIMEOUT = 'TEST_TIMEOUT',
  PROPERTY_VIOLATION = 'PROPERTY_VIOLATION',
  ASSERTION_FAILED = 'ASSERTION_FAILED',

  // Gatekeeping errors
  GATEKEEPING_ERROR = 'GATEKEEPING_ERROR',
  VULNERABILITY_DETECTED = 'VULNERABILITY_DETECTED',
  SECURITY_VIOLATION = 'SECURITY_VIOLATION',

  // Evidence errors
  EVIDENCE_ERROR = 'EVIDENCE_ERROR',
  EVIDENCE_STORAGE_FAILED = 'EVIDENCE_STORAGE_FAILED',
  EVIDENCE_RETRIEVAL_FAILED = 'EVIDENCE_RETRIEVAL_FAILED',
}

/**
 * Error categories for classification
 */
export enum ErrorCategory {
  /** User input errors - can be corrected by user */
  USER = 'USER',
  /** System errors - internal issues */
  SYSTEM = 'SYSTEM',
  /** Configuration errors - setup issues */
  CONFIGURATION = 'CONFIGURATION',
  /** Security errors - access or vulnerability issues */
  SECURITY = 'SECURITY',
}

/**
 * Error severity levels
 */
export enum ErrorSeverity {
  /** Low severity - warning level */
  LOW = 'LOW',
  /** Medium severity - should be addressed */
  MEDIUM = 'MEDIUM',
  /** High severity - blocks execution */
  HIGH = 'HIGH',
  /** Critical severity - immediate attention required */
  CRITICAL = 'CRITICAL',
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
 * Error metadata mapping
 */
const ERROR_METADATA: Record<
  ErrorCode,
  { category: ErrorCategory; severity: ErrorSeverity; recoverable: boolean }
> = {
  // General errors
  [ErrorCode.UNKNOWN_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.INTERNAL_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },

  // Validation errors
  [ErrorCode.VALIDATION_ERROR]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.INVALID_INPUT]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.MISSING_REQUIRED_FIELD]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.INVALID_FORMAT]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.SCHEMA_VIOLATION]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },

  // Phase execution errors
  [ErrorCode.PHASE_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.SYNTHESIS_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.PBT_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.DIAGNOSTICS_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.COMPILATION_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },

  // Triage errors
  [ErrorCode.TRIAGE_ERROR]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.PERMISSION_DENIED]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.RATE_LIMIT_EXCEEDED]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.INVALID_REQUEST]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },

  // File I/O errors
  [ErrorCode.FILE_NOT_FOUND]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.FILE_READ_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.FILE_WRITE_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.PARSE_ERROR]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },

  // Configuration errors
  [ErrorCode.CONFIG_ERROR]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },
  [ErrorCode.INVALID_CONFIGURATION]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },
  [ErrorCode.MISSING_CONFIGURATION]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },

  // Environment errors
  [ErrorCode.ENVIRONMENT_ERROR]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },
  [ErrorCode.MISSING_DEPENDENCY]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },
  [ErrorCode.VERSION_MISMATCH]: {
    category: ErrorCategory.CONFIGURATION,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },

  // Test execution errors
  [ErrorCode.TEST_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: false,
  },
  [ErrorCode.TEST_TIMEOUT]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: false,
  },
  [ErrorCode.PROPERTY_VIOLATION]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.HIGH,
    recoverable: true,
  },
  [ErrorCode.ASSERTION_FAILED]: {
    category: ErrorCategory.USER,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },

  // Gatekeeping errors
  [ErrorCode.GATEKEEPING_ERROR]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.HIGH,
    recoverable: false,
  },
  [ErrorCode.VULNERABILITY_DETECTED]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.CRITICAL,
    recoverable: false,
  },
  [ErrorCode.SECURITY_VIOLATION]: {
    category: ErrorCategory.SECURITY,
    severity: ErrorSeverity.CRITICAL,
    recoverable: false,
  },

  // Evidence errors
  [ErrorCode.EVIDENCE_ERROR]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.EVIDENCE_STORAGE_FAILED]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
  [ErrorCode.EVIDENCE_RETRIEVAL_FAILED]: {
    category: ErrorCategory.SYSTEM,
    severity: ErrorSeverity.MEDIUM,
    recoverable: true,
  },
};

/**
 * Custom error class for Kiro-SkillForge
 *
 * Provides structured error information with codes, categories, and remediation.
 */
export class SkillForgeError extends Error {
  /** Error code */
  public readonly code: ErrorCode;

  /** Error category */
  public readonly category: ErrorCategory;

  /** Error severity */
  public readonly severity: ErrorSeverity;

  /** Additional details */
  public readonly details?: Record<string, unknown> | undefined;

  /** File path where error occurred */
  public readonly filePath?: string | undefined;

  /** Line number where error occurred */
  public readonly lineNumber?: number | undefined;

  /** Whether the error is recoverable */
  public readonly recoverable: boolean;

  /** Remediation steps */
  public readonly remediation?: string[] | undefined;

  /**
   * Create a new SkillForgeError
   *
   * @param code - Error code
   * @param message - Error message
   * @param options - Additional error options
   */
  constructor(
    code: ErrorCode,
    message: string,
    options?: {
      details?: Record<string, unknown> | undefined;
      cause?: Error | undefined;
      filePath?: string | undefined;
      lineNumber?: number | undefined;
      remediation?: string[] | undefined;
    }
  ) {
    super(message, { cause: options?.cause });

    this.name = 'SkillForgeError';
    this.code = code;
    this.details = options?.details;
    this.filePath = options?.filePath;
    this.lineNumber = options?.lineNumber;
    this.remediation = options?.remediation;

    // Get metadata for error code
    const metadata = ERROR_METADATA[code];
    this.category = metadata.category;
    this.severity = metadata.severity;
    this.recoverable = metadata.recoverable;

    // Maintain proper stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, SkillForgeError);
    }
  }

  /**
   * Create a SkillForgeError from an unknown error
   *
   * @param error - Unknown error to convert
   * @param code - Error code to use (defaults to UNKNOWN_ERROR)
   * @returns SkillForgeError instance
   */
  public static fromUnknown(
    error: unknown,
    code: ErrorCode = ErrorCode.UNKNOWN_ERROR
  ): SkillForgeError {
    if (error instanceof SkillForgeError) {
      return error;
    }

    if (error instanceof Error) {
      return new SkillForgeError(code, error.message, {
        cause: error,
        details: { originalName: error.name },
      });
    }

    return new SkillForgeError(code, String(error));
  }

  /**
   * Convert error to JSON-serializable object
   *
   * @returns JSON representation
   */
  public toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      category: this.category,
      severity: this.severity,
      message: this.message,
      details: this.details,
      filePath: this.filePath,
      lineNumber: this.lineNumber,
      recoverable: this.recoverable,
      remediation: this.remediation,
      stack: this.stack,
    };
  }

  /**
   * Create a user-friendly error message
   *
   * @returns Formatted error message
   */
  public toUserMessage(): string {
    const parts = [this.message];

    if (this.filePath) {
      parts.push(`File: ${this.filePath}`);
      if (this.lineNumber) {
        parts.push(`Line: ${this.lineNumber}`);
      }
    }

    if (this.remediation && this.remediation.length > 0) {
      parts.push('Suggested actions:');
      this.remediation.forEach((step, i) => {
        parts.push(`  ${i + 1}. ${step}`);
      });
    }

    return parts.join('\n');
  }
}

/**
 * Create a validation error
 *
 * @param message - Error message
 * @param field - Field that failed validation
 * @param options - Additional options
 * @returns SkillForgeError instance
 */
export function createValidationError(
  message: string,
  field?: string,
  options?: { lineNumber?: number; remediation?: string[] }
): SkillForgeError {
  return new SkillForgeError(ErrorCode.VALIDATION_ERROR, message, {
    details: field ? { field } : undefined,
    lineNumber: options?.lineNumber,
    remediation: options?.remediation,
  });
}

/**
 * Create a file not found error
 *
 * @param filePath - Path to missing file
 * @returns SkillForgeError instance
 */
export function createFileNotFoundError(filePath: string): SkillForgeError {
  return new SkillForgeError(ErrorCode.FILE_NOT_FOUND, `File not found: ${filePath}`, {
    filePath,
    remediation: [
      'Verify the file path is correct',
      'Check if the file exists',
      'Ensure you have read permissions',
    ],
  });
}

/**
 * Create a parse error
 *
 * @param filePath - Path to file with parse error
 * @param message - Error message
 * @param lineNumber - Line number where error occurred
 * @returns SkillForgeError instance
 */
export function createParseError(
  filePath: string,
  message: string,
  lineNumber?: number
): SkillForgeError {
  return new SkillForgeError(ErrorCode.PARSE_ERROR, message, {
    filePath,
    lineNumber,
    remediation: [
      'Check the file syntax',
      'Validate JSON/YAML format',
      'Look for missing brackets or quotes',
    ],
  });
}

/**
 * Create a phase execution error
 *
 * @param phaseName - Name of the phase that failed
 * @param message - Error message
 * @param cause - Original error
 * @returns SkillForgeError instance
 */
export function createPhaseError(
  phaseName: string,
  message: string,
  cause?: Error
): SkillForgeError {
  return new SkillForgeError(ErrorCode.PHASE_ERROR, `${phaseName} phase failed: ${message}`, {
    cause,
    details: { phaseName },
    remediation: [
      'Check the phase logs for details',
      'Verify input data is correct',
      'Try running the phase in isolation',
    ],
  });
}

/**
 * Assert a condition and throw if false
 *
 * @param condition - Condition to assert
 * @param message - Error message if assertion fails
 * @param code - Error code (defaults to ASSERTION_FAILED)
 * @throws SkillForgeError if condition is false
 */
export function assert(
  condition: boolean,
  message: string,
  code: ErrorCode = ErrorCode.ASSERTION_FAILED
): asserts condition {
  if (!condition) {
    throw new SkillForgeError(code, message);
  }
}

/**
 * Try to execute a function and wrap any errors
 *
 * @param fn - Function to execute
 * @param code - Error code to use for wrapped errors
 * @returns Function result
 * @throws SkillForgeError if function throws
 */
export async function tryWrap<T>(
  fn: () => Promise<T>,
  code: ErrorCode = ErrorCode.INTERNAL_ERROR
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw SkillForgeError.fromUnknown(error, code);
  }
}

/**
 * Try to execute a synchronous function and wrap any errors
 *
 * @param fn - Function to execute
 * @param code - Error code to use for wrapped errors
 * @returns Function result
 * @throws SkillForgeError if function throws
 */
export function tryWrapSync<T>(
  fn: () => T,
  code: ErrorCode = ErrorCode.INTERNAL_ERROR
): T {
  try {
    return fn();
  } catch (error) {
    throw SkillForgeError.fromUnknown(error, code);
  }
}
