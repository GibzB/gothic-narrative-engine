/**
 * Base classes for Kiro-SkillForge pipeline phases
 * @module skillforge-core/base
 */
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
export class PhaseExecutor {
    /** Logger instance (lazy initialized) */
    _logger;
    get logger() {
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
    async execute(context) {
        const startTime = new Date().toISOString();
        this.logger.info(`Starting ${this.phaseName} phase`);
        try {
            // Validate preconditions
            await this.validatePreconditions(context);
            // Execute phase-specific logic
            const output = await this.run(context);
            const endTime = new Date().toISOString();
            const durationMs = new Date(endTime).getTime() - new Date(startTime).getTime();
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
        }
        catch (error) {
            const endTime = new Date().toISOString();
            const durationMs = new Date(endTime).getTime() - new Date(startTime).getTime();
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
    async validatePreconditions(context) {
        // Default implementation - no preconditions
        void context; // Suppress unused parameter warning
    }
    /**
     * Convert an error to ErrorDetail
     *
     * @param error - Error to convert
     * @returns Error detail object
     */
    toErrorDetail(error) {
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
export class Validator {
    /** Logger instance (lazy initialized) */
    _logger;
    get logger() {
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
    async validate(input) {
        this.logger.debug(`Starting validation with ${this.validatorName}`);
        try {
            const result = await this.runValidation(input);
            if (result.valid) {
                this.logger.debug(`Validation passed: ${this.validatorName}`);
            }
            else {
                this.logger.warn(`Validation failed: ${this.validatorName}`, result.errors);
            }
            return result;
        }
        catch (error) {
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
     * Check if input is valid without returning details
     *
     * @param input - Input to validate
     * @returns True if valid, false otherwise
     */
    async isValid(input) {
        const result = await this.validate(input);
        return result.valid;
    }
}
/**
 * Abstract base class for compilers
 *
 * Compilers transform intermediate representations into target artifacts.
 */
export class Compiler {
    /** Logger instance (lazy initialized) */
    _logger;
    get logger() {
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
    async compile(ir) {
        this.logger.info(`Starting compilation with ${this.compilerName}`);
        try {
            const output = await this.runCompilation(ir);
            this.logger.info(`Compilation completed: ${this.compilerName}`);
            return {
                success: true,
                output,
            };
        }
        catch (error) {
            this.logger.error(`Compilation failed: ${this.compilerName}`, error);
            return {
                success: false,
                error: this.toCompilationError(error),
            };
        }
    }
    /**
     * Convert an error to CompilationError
     *
     * @param error - Error to convert
     * @returns Compilation error object
     */
    toCompilationError(error) {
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
 * Abstract base class for diagnostic components
 *
 * Diagnostic components check system health and configuration.
 */
export class Diagnostician {
    /** Logger instance (lazy initialized) */
    _logger;
    get logger() {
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
    async diagnose() {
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
        }
        catch (error) {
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
}
/**
 * Abstract base class for evidence recorders
 *
 * Evidence recorders capture test execution details for audit trails.
 */
export class EvidenceRecorder {
    /** Logger instance */
    logger;
    constructor(loggerName) {
        this.logger = new Logger(loggerName);
    }
}
//# sourceMappingURL=index.js.map