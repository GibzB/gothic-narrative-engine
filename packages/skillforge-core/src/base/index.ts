/**
 * Base classes for Kiro-SkillForge pipeline phases
 * @module skillforge-core/base
 */

import type {
  PhaseResult,
  PipelineContext,
  SkillDefinition,
  EvidenceRecord,
  ErrorDetail,
  IntermediateRepresentation,
  DoctorReport,
} from '../types/index.js';
import { Logger } from '../utils/logger.js';
import { SkillForgeError, ErrorCode } from '../utils/errors.js';

/**
 * Abstract base class for all pipeline phase executors
 *
 * Phase executors implement the core logic for each pipeline phase:
 * - Synthesis Phase
 * - PBT Phase
 * - Diagnostics Phase
 * - MCP Compilation Phase
 */
export abstract class PhaseExecutor {
  /** Phase identifier */
  protected abstract readonly phaseId: string;

  /** Phase name for logging and reporting */
  protected abstract readonly phaseName: string;

  /** Logger instance (lazy initialized) */
  private _logger?: Logger;

  protected get logger(): Logger {
    if (!this._logger) {
      this._logger = new Logger(this.phaseName);
    }
    return this._logger;
  }

  /**
   * Execute the phase logic
   *
   * @param context - Pipeline execution context
   * @returns Phase result with success/failure status
   */
  public async execute(context: PipelineContext): Promise<PhaseResult> {
    const startTime = new Date().toISOString();
    this.logger.info(`Starting ${this.phaseName} phase`);

    try {
      // Validate preconditions
      await this.validatePreconditions(context);

      // Execute phase-specific logic
      const output = await this.run(context);

      const endTime = new Date().toISOString();
      const durationMs =
        new Date(endTime).getTime() - new Date(startTime).getTime();

      this.logger.info(`Completed ${this.phaseName} phase successfully`);

      return {
        phaseId: this.phaseId,
        phaseName: this.phaseName,
        success: true,
        startTime,
        endTime,
        durationMs,
        output,
      };
    } catch (error) {
      const endTime = new Date().toISOString();
      const durationMs =
        new Date(endTime).getTime() - new Date(startTime).getTime();

      this.logger.error(`Failed ${this.phaseName} phase`, error);

      return {
        phaseId: this.phaseId,
        phaseName: this.phaseName,
        success: false,
        startTime,
        endTime,
        durationMs,
        error: this.toErrorDetail(error),
      };
    }
  }

  /**
   * Validate preconditions before executing the phase
   *
   * @param context - Pipeline execution context
   * @throws SkillForgeError if preconditions are not met
   */
  protected async validatePreconditions(
    context: PipelineContext
  ): Promise<void> {
    // Default implementation - no preconditions
    void context; // Suppress unused parameter warning
  }

  /**
   * Execute phase-specific logic
   *
   * @param context - Pipeline execution context
   * @returns Phase output
   */
  protected abstract run(context: PipelineContext): Promise<unknown>;

  /**
   * Convert an error to ErrorDetail
   *
   * @param error - Error to convert
   * @returns Error detail object
   */
  private toErrorDetail(error: unknown): ErrorDetail {
    if (error instanceof SkillForgeError) {
      return {
        code: error.code,
        message: error.message,
        details: error.details,
        stack: error.stack,
        filePath: error.filePath,
        lineNumber: error.lineNumber,
      };
    }

    if (error instanceof Error) {
      return {
        code: ErrorCode.UNKNOWN_ERROR,
        message: error.message,
        stack: error.stack,
      };
    }

    return {
      code: ErrorCode.UNKNOWN_ERROR,
      message: String(error),
    };
  }
}

/**
 * Abstract base class for validators
 *
 * Validators check skill definitions for correctness and compliance.
 */
export abstract class Validator<T = SkillDefinition> {
  /** Validator identifier */
  protected abstract readonly validatorId: string;

  /** Validator name for logging */
  protected abstract readonly validatorName: string;

  /** Logger instance (lazy initialized) */
  private _logger?: Logger;

  protected get logger(): Logger {
    if (!this._logger) {
      this._logger = new Logger(this.validatorName);
    }
    return this._logger;
  }

  /**
   * Validate the input
   *
   * @param input - Input to validate
   * @returns Validation result with success/failure status
   */
  public async validate(input: T): Promise<ValidationResult> {
    this.logger.debug(`Starting validation with ${this.validatorName}`);

    try {
      const result = await this.runValidation(input);

      if (result.valid) {
        this.logger.debug(`Validation passed: ${this.validatorName}`);
      } else {
        this.logger.warn(`Validation failed: ${this.validatorName}`, result.errors);
      }

      return result;
    } catch (error) {
      this.logger.error(`Validation error: ${this.validatorName}`, error);

      return {
        valid: false,
        errors: [
          {
            code: ErrorCode.VALIDATION_ERROR,
            message: error instanceof Error ? error.message : String(error),
          },
        ],
      };
    }
  }

  /**
   * Execute validation logic
   *
   * @param input - Input to validate
   * @returns Validation result
   */
  protected abstract runValidation(input: T): Promise<ValidationResult>;

  /**
   * Check if input is valid without returning details
   *
   * @param input - Input to validate
   * @returns True if valid, false otherwise
   */
  public async isValid(input: T): Promise<boolean> {
    const result = await this.validate(input);
    return result.valid;
  }
}

/**
 * Validation result
 */
export interface ValidationResult {
  /** Whether validation passed */
  valid: boolean;
  /** Validation errors if any */
  errors?: ValidationError[] | undefined;
  /** Validation warnings if any */
  warnings?: ValidationWarning[] | undefined;
}

/**
 * Validation error
 */
export interface ValidationError {
  /** Error code */
  code: string;
  /** Error message */
  message: string;
  /** Field that failed validation */
  field?: string;
  /** Line number for file-based validation */
  lineNumber?: number;
  /** Additional details */
  details?: unknown;
}

/**
 * Validation warning
 */
export interface ValidationWarning {
  /** Warning code */
  code: string;
  /** Warning message */
  message: string;
  /** Field that generated warning */
  field?: string;
  /** Line number for file-based validation */
  lineNumber?: number;
}

/**
 * Abstract base class for compilers
 *
 * Compilers transform intermediate representations into target artifacts.
 */
export abstract class Compiler<TOutput = IntermediateRepresentation> {
  /** Compiler identifier */
  protected abstract readonly compilerId: string;

  /** Compiler name for logging */
  protected abstract readonly compilerName: string;

  /** Logger instance (lazy initialized) */
  private _logger?: Logger;

  protected get logger(): Logger {
    if (!this._logger) {
      this._logger = new Logger(this.compilerName);
    }
    return this._logger;
  }

  /**
   * Compile the intermediate representation
   *
   * @param ir - Intermediate representation to compile
   * @returns Compilation result
   */
  public async compile(ir: IntermediateRepresentation): Promise<CompilationResult<TOutput>> {
    this.logger.info(`Starting compilation with ${this.compilerName}`);

    try {
      const output = await this.runCompilation(ir);

      this.logger.info(`Compilation completed: ${this.compilerName}`);

      return {
        success: true,
        output,
      };
    } catch (error) {
      this.logger.error(`Compilation failed: ${this.compilerName}`, error);

      return {
        success: false,
        error: this.toCompilationError(error),
      };
    }
  }

  /**
   * Execute compilation logic
   *
   * @param ir - Intermediate representation to compile
   * @returns Compiled output
   */
  protected abstract runCompilation(
    ir: IntermediateRepresentation
  ): Promise<TOutput>;

  /**
   * Convert an error to CompilationError
   *
   * @param error - Error to convert
   * @returns Compilation error object
   */
  private toCompilationError(error: unknown): CompilationError {
    if (error instanceof SkillForgeError) {
      return {
        code: error.code,
        message: error.message,
        details: error.details,
        filePath: error.filePath,
        lineNumber: error.lineNumber,
      };
    }

    if (error instanceof Error) {
      return {
        code: ErrorCode.COMPILATION_ERROR,
        message: error.message,
      };
    }

    return {
      code: ErrorCode.COMPILATION_ERROR,
      message: String(error),
    };
  }
}

/**
 * Compilation result
 */
export interface CompilationResult<T> {
  /** Whether compilation succeeded */
  success: boolean;
  /** Compiled output if successful */
  output?: T;
  /** Compilation error if failed */
  error?: CompilationError;
}

/**
 * Compilation error
 */
export interface CompilationError {
  /** Error code */
  code: string;
  /** Error message */
  message: string;
  /** Additional details */
  details?: unknown;
  /** File path where error occurred */
  filePath?: string | undefined;
  /** Line number where error occurred */
  lineNumber?: number | undefined;
}

/**
 * Abstract base class for diagnostic components
 *
 * Diagnostic components check system health and configuration.
 */
export abstract class Diagnostician {
  /** Diagnostician identifier */
  protected abstract readonly diagnosticianId: string;

  /** Diagnostician name for logging */
  protected abstract readonly diagnosticianName: string;

  /** Logger instance (lazy initialized) */
  private _logger?: Logger;

  protected get logger(): Logger {
    if (!this._logger) {
      this._logger = new Logger(this.diagnosticianName);
    }
    return this._logger;
  }

  /**
   * Run diagnostics
   *
   * @returns Doctor report with health check results
   */
  public async diagnose(): Promise<DoctorReport> {
    this.logger.info(`Running diagnostics: ${this.diagnosticianName}`);

    try {
      const checks = await this.runChecks();
      const healthy = checks.every((check) => check.healthy);
      const summary = healthy
        ? 'All checks passed'
        : `${checks.filter((c) => !c.healthy).length} check(s) failed`;

      this.logger.info(`Diagnostics completed: ${summary}`);

      return {
        healthy,
        checks,
        timestamp: new Date().toISOString(),
        summary,
      };
    } catch (error) {
      this.logger.error(`Diagnostics failed: ${this.diagnosticianName}`, error);

      return {
        healthy: false,
        checks: [
          {
            component: this.diagnosticianName,
            healthy: false,
            error: error instanceof Error ? error.message : String(error),
          },
        ],
        timestamp: new Date().toISOString(),
        summary: 'Diagnostics failed with error',
      };
    }
  }

  /**
   * Execute diagnostic checks
   *
   * @returns Array of health check results
   */
  protected abstract runChecks(): Promise<
    Array<{ component: string; healthy: boolean; error?: string; remediation?: string }>
  >;
}

/**
 * Abstract base class for evidence recorders
 *
 * Evidence recorders capture test execution details for audit trails.
 */
export abstract class EvidenceRecorder {
  /** Recorder identifier */
  protected abstract readonly recorderId: string;

  /** Logger instance */
  protected readonly logger: Logger;

  constructor(loggerName: string) {
    this.logger = new Logger(loggerName);
  }

  /**
   * Record evidence from a test execution
   *
   * @param evidence - Evidence to record
   * @returns True if recording succeeded
   */
  public abstract record(evidence: EvidenceRecord): Promise<boolean>;

  /**
   * Retrieve evidence by test ID
   *
   * @param testId - Test identifier
   * @returns Array of evidence records
   */
  public abstract getByTestId(testId: string): Promise<EvidenceRecord[]>;

  /**
   * Retrieve all evidence
   *
   * @returns Array of all evidence records
   */
  public abstract getAll(): Promise<EvidenceRecord[]>;
}
