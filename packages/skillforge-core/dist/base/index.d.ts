/**
 * Base classes for Kiro-SkillForge pipeline phases
 * @module skillforge-core/base
 */
import type { PhaseResult, PipelineContext, SkillDefinition, EvidenceRecord, IntermediateRepresentation, DoctorReport } from '../types/index.js';
import { Logger } from '../utils/logger.js';
/**
 * Abstract base class for all pipeline phase executors
 *
 * Phase executors implement the core logic for each pipeline phase:
 * - Synthesis Phase
 * - PBT Phase
 * - Diagnostics Phase
 * - MCP Compilation Phase
 */
export declare abstract class PhaseExecutor {
    /** Phase identifier */
    protected abstract readonly phaseId: string;
    /** Phase name for logging and reporting */
    protected abstract readonly phaseName: string;
    /** Logger instance (lazy initialized) */
    private _logger?;
    protected get logger(): Logger;
    /**
     * Execute the phase logic
     *
     * @param context - Pipeline execution context
     * @returns Phase result with success/failure status
     */
    execute(context: PipelineContext): Promise<PhaseResult>;
    /**
     * Validate preconditions before executing the phase
     *
     * @param context - Pipeline execution context
     * @throws SkillForgeError if preconditions are not met
     */
    protected validatePreconditions(context: PipelineContext): Promise<void>;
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
    private toErrorDetail;
}
/**
 * Abstract base class for validators
 *
 * Validators check skill definitions for correctness and compliance.
 */
export declare abstract class Validator<T = SkillDefinition> {
    /** Validator identifier */
    protected abstract readonly validatorId: string;
    /** Validator name for logging */
    protected abstract readonly validatorName: string;
    /** Logger instance (lazy initialized) */
    private _logger?;
    protected get logger(): Logger;
    /**
     * Validate the input
     *
     * @param input - Input to validate
     * @returns Validation result with success/failure status
     */
    validate(input: T): Promise<ValidationResult>;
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
    isValid(input: T): Promise<boolean>;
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
export declare abstract class Compiler<TOutput = IntermediateRepresentation> {
    /** Compiler identifier */
    protected abstract readonly compilerId: string;
    /** Compiler name for logging */
    protected abstract readonly compilerName: string;
    /** Logger instance (lazy initialized) */
    private _logger?;
    protected get logger(): Logger;
    /**
     * Compile the intermediate representation
     *
     * @param ir - Intermediate representation to compile
     * @returns Compilation result
     */
    compile(ir: IntermediateRepresentation): Promise<CompilationResult<TOutput>>;
    /**
     * Execute compilation logic
     *
     * @param ir - Intermediate representation to compile
     * @returns Compiled output
     */
    protected abstract runCompilation(ir: IntermediateRepresentation): Promise<TOutput>;
    /**
     * Convert an error to CompilationError
     *
     * @param error - Error to convert
     * @returns Compilation error object
     */
    private toCompilationError;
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
export declare abstract class Diagnostician {
    /** Diagnostician identifier */
    protected abstract readonly diagnosticianId: string;
    /** Diagnostician name for logging */
    protected abstract readonly diagnosticianName: string;
    /** Logger instance (lazy initialized) */
    private _logger?;
    protected get logger(): Logger;
    /**
     * Run diagnostics
     *
     * @returns Doctor report with health check results
     */
    diagnose(): Promise<DoctorReport>;
    /**
     * Execute diagnostic checks
     *
     * @returns Array of health check results
     */
    protected abstract runChecks(): Promise<Array<{
        component: string;
        healthy: boolean;
        error?: string;
        remediation?: string;
    }>>;
}
/**
 * Abstract base class for evidence recorders
 *
 * Evidence recorders capture test execution details for audit trails.
 */
export declare abstract class EvidenceRecorder {
    /** Recorder identifier */
    protected abstract readonly recorderId: string;
    /** Logger instance */
    protected readonly logger: Logger;
    constructor(loggerName: string);
    /**
     * Record evidence from a test execution
     *
     * @param evidence - Evidence to record
     * @returns True if recording succeeded
     */
    abstract record(evidence: EvidenceRecord): Promise<boolean>;
    /**
     * Retrieve evidence by test ID
     *
     * @param testId - Test identifier
     * @returns Array of evidence records
     */
    abstract getByTestId(testId: string): Promise<EvidenceRecord[]>;
    /**
     * Retrieve all evidence
     *
     * @returns Array of all evidence records
     */
    abstract getAll(): Promise<EvidenceRecord[]>;
}
//# sourceMappingURL=index.d.ts.map