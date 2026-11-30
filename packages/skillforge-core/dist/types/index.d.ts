/**
 * Core TypeScript interfaces for Kiro-SkillForge
 * @module skillforge-core/types
 */
/**
 * Supported skill types in the Kiro-SkillForge platform
 */
export type SkillType = 'cloud-infrastructure' | 'narrative' | 'data-processing' | 'api-client';
/**
 * Supported target runtimes for cross-compilation
 */
export type TargetRuntime = 'python' | 'typescript';
/**
 * Status of an evidence record
 */
export type EvidenceStatus = 'pass' | 'fail' | 'error';
/**
 * Type of evidence being recorded
 */
export type EvidenceType = 'correctness' | 'violation' | 'baseline';
/**
 * Trigger events for hooks
 */
export type HookTrigger = 'PreToolUse' | 'PostToolUse' | 'SessionStart' | 'Stop' | 'UserPromptSubmit' | 'PreTaskExec' | 'PostTaskExec' | 'PreCompact' | 'PostCompact' | 'PostFileCreate' | 'PostFileSave' | 'FileEdited' | 'AgentSpawn' | 'PostFileDelete' | 'PermissionRequest';
/**
 * Action type for hooks
 */
export type HookActionType = 'command' | 'agent';
/**
 * Parameter definition for a skill
 */
export interface SkillParameter {
    /** Parameter name */
    name: string;
    /** Parameter type (JSON Schema type) */
    type: string;
    /** Whether the parameter is required */
    required: boolean;
    /** Default value if not provided */
    defaultValue?: unknown;
    /** Description of the parameter */
    description: string;
    /** Allowed values for enum types */
    enum?: string[];
    /** Validation pattern for string types */
    pattern?: string;
    /** Minimum value for numeric types */
    minimum?: number;
    /** Maximum value for numeric types */
    maximum?: number;
}
/**
 * Property definition for property-based testing
 */
export interface PropertyDefinition {
    /** Property identifier */
    id: string;
    /** Property name */
    name: string;
    /** Property description */
    description: string;
    /** Whether the property is enabled */
    enabled: boolean;
    /** Number of test cases to generate */
    testCount?: number;
    /** Generator constraints for inputs */
    constraints?: Record<string, unknown>;
}
/**
 * Evaluation definition for test suites
 */
export interface EvaluationDefinition {
    /** Evaluation identifier */
    id: string;
    /** Evaluation name */
    name: string;
    /** Test fixture path */
    fixturePath?: string;
    /** Expected outcomes */
    expected: Record<string, unknown>;
    /** Whether evaluation is critical */
    critical?: boolean;
}
/**
 * Gatekeeping configuration for adversarial testing
 */
export interface GatekeepingConfig {
    /** Whether adversarial testing is enabled */
    enabled: boolean;
    /** Vulnerability patterns to test */
    vulnerabilityPatterns?: string[];
    /** Maximum execution time for malicious inputs */
    timeoutMs?: number;
    /** Whether to fail on critical vulnerabilities */
    failOnCritical?: boolean;
}
/**
 * Cross-runtime compilation configuration
 */
export interface CrossRuntimeConfig {
    /** Whether cross-runtime compilation is enabled */
    enabled: boolean;
    /** Target runtimes to compile for */
    targets: TargetRuntime[];
    /** Output directory for compiled artifacts */
    outputDir?: string;
}
/**
 * Complete skill definition for the Kiro-SkillForge platform
 */
export interface SkillDefinition {
    /** Unique skill identifier */
    id: string;
    /** Skill name */
    name: string;
    /** Skill description */
    description: string;
    /** Skill version */
    version: string;
    /** Skill type identifier */
    skillType: SkillType;
    /** Parameter definitions */
    parameters: SkillParameter[];
    /** Property definitions for PBT */
    properties?: PropertyDefinition[];
    /** Evaluation definitions */
    evaluations?: EvaluationDefinition[];
    /** Gatekeeping configuration */
    gatekeeping?: GatekeepingConfig;
    /** Cross-runtime compilation configuration */
    crossRuntime?: CrossRuntimeConfig;
    /** Custom metadata */
    metadata?: Record<string, unknown>;
    /** Source file path */
    sourcePath?: string;
    /** Creation timestamp */
    createdAt?: string;
    /** Last modified timestamp */
    updatedAt?: string;
}
/**
 * Test case for execution
 */
export interface TestCase {
    /** Test identifier */
    id: string;
    /** Test name */
    name: string;
    /** Test inputs */
    inputs: Record<string, unknown>;
    /** Expected output */
    expected?: unknown;
    /** Test description */
    description?: string;
}
/**
 * Evidence record for test execution
 */
export interface EvidenceRecord {
    /** Unique record identifier */
    recordId: string;
    /** Associated test identifier */
    testId: string;
    /** Timestamp of evidence capture */
    timestamp: string;
    /** Test case that was executed */
    testCase: TestCase;
    /** Actual output from execution */
    output: unknown;
    /** Expected output for comparison */
    expected?: unknown;
    /** Status of the evidence (pass/fail/error) */
    status: EvidenceStatus;
    /** Type of evidence */
    evidenceType: EvidenceType;
    /** Error message if status is 'error' */
    errorMessage?: string;
    /** Stack trace if status is 'error' */
    stackTrace?: string;
    /** Execution duration in milliseconds */
    durationMs?: number;
    /** Additional metadata */
    metadata?: Record<string, unknown>;
}
/**
 * Action definition for a hook
 */
export interface HookAction {
    /** Action type */
    type: HookActionType;
    /** Shell command for command actions */
    command?: string;
    /** Prompt text for agent actions */
    prompt?: string;
}
/**
 * Individual hook definition
 */
export interface Hook {
    /** Hook name */
    name: string;
    /** Hook description */
    description?: string;
    /** Trigger event */
    trigger: HookTrigger;
    /** Optional regex matcher for filtering */
    matcher?: string;
    /** Timeout in seconds for command actions */
    timeout?: number;
    /** Whether the hook is enabled */
    enabled?: boolean;
    /** Action to perform */
    action: HookAction;
    /** Whether to execute asynchronously */
    async?: boolean;
}
/**
 * Complete hook definition file structure
 */
export interface HookDefinition {
    /** Hook file version */
    version: 'v1';
    /** Array of hooks */
    hooks: Hook[];
}
/**
 * Result of a phase execution
 */
export interface PhaseResult {
    /** Phase identifier */
    phaseId: string;
    /** Phase name */
    phaseName: string;
    /** Whether the phase succeeded */
    success: boolean;
    /** Start timestamp */
    startTime: string;
    /** End timestamp */
    endTime: string;
    /** Duration in milliseconds */
    durationMs: number;
    /** Output from the phase */
    output?: unknown;
    /** Error if phase failed */
    error?: ErrorDetail;
    /** Evidence records generated */
    evidence?: EvidenceRecord[];
}
/**
 * Error detail for phase failures
 */
export interface ErrorDetail {
    /** Error code */
    code: string;
    /** Error message */
    message: string;
    /** Error details */
    details?: unknown;
    /** Stack trace */
    stack?: string | undefined;
    /** File path where error occurred */
    filePath?: string | undefined;
    /** Line number where error occurred */
    lineNumber?: number | undefined;
}
/**
 * Pipeline execution context
 */
export interface PipelineContext {
    /** Pipeline execution ID */
    executionId: string;
    /** Skill being processed */
    skill: SkillDefinition;
    /** Results from completed phases */
    phaseResults: PhaseResult[];
    /** Evidence records accumulated */
    evidenceRecords: EvidenceRecord[];
    /** Current phase being executed */
    currentPhase?: string;
    /** Pipeline status */
    status: 'pending' | 'running' | 'completed' | 'failed';
    /** Error if pipeline failed */
    error?: ErrorDetail;
}
/**
 * Intermediate representation for compilation
 */
export interface IntermediateRepresentation {
    /** IR version */
    version: string;
    /** Source skill definition */
    skill: SkillDefinition;
    /** Parsed AST */
    ast?: Record<string, unknown>;
    /** Generated schemas */
    schemas?: Record<string, unknown>;
    /** Artifacts for generation */
    artifacts?: ArtifactDefinition[];
    /** Creation timestamp */
    createdAt: string;
}
/**
 * Artifact definition for generated code
 */
export interface ArtifactDefinition {
    /** Artifact identifier */
    id: string;
    /** Artifact name */
    name: string;
    /** Target runtime */
    runtime: TargetRuntime;
    /** File path for output */
    outputPath: string;
    /** Artifact content */
    content: string;
    /** Whether artifact is enabled */
    enabled: boolean;
}
/**
 * Health check result
 */
export interface HealthCheckResult {
    /** Component name */
    component: string;
    /** Whether the check passed */
    healthy: boolean;
    /** Error message if unhealthy */
    error?: string;
    /** Remediation suggestion */
    remediation?: string;
}
/**
 * Doctor report for ecosystem diagnostics
 */
export interface DoctorReport {
    /** Overall health status */
    healthy: boolean;
    /** Individual check results */
    checks: HealthCheckResult[];
    /** Timestamp of report */
    timestamp: string;
    /** Summary message */
    summary: string;
}
//# sourceMappingURL=index.d.ts.map