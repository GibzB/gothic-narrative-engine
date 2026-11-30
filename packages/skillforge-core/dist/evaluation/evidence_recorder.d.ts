/**
 * Evidence Recorder for property-based tests.
 *
 * Implements Task 2.5.3: Create evidence recorder
 * - Capture test inputs and outputs for all executions
 * - Store evidence of correctness for passing tests
 * - Store failing inputs and expected outputs for failures
 *
 * Storage is pluggable through {@link EvidenceStore}. The default store keeps
 * records in memory. Storage failures are logged and never thrown, so a broken
 * store cannot halt test execution (Requirement 6.5).
 *
 * @module evaluation/evidence_recorder
 * @see Requirements 6.1, 6.2, 6.3, 6.4, 6.5
 */
import { EvidenceRecorder } from "../base/index.js";
import type { EvidenceRecord } from "../types/index.js";
/**
 * Storage backend for evidence records.
 * Implementations may be synchronous or asynchronous.
 */
export interface EvidenceStore {
    /** Append a record to the store. May throw or reject on failure. */
    append(record: EvidenceRecord): void | Promise<void>;
    /** Return every stored record in insertion order. */
    list(): EvidenceRecord[] | Promise<EvidenceRecord[]>;
}
/**
 * Details of one test execution to be recorded.
 */
export interface ExecutionEvidenceInput {
    /** Identifier of the test (for PBT: `<skillId>/<propertyName>`) */
    testId: string;
    /** Human-readable test name (defaults to `testId`) */
    testName?: string;
    /** Inputs the test executed with */
    inputs: Record<string, unknown>;
    /** Actual output of the execution, if any was produced */
    output?: unknown;
    /** Expected output or expectation the output was checked against */
    expected?: unknown;
    /** Whether the test passed */
    passed: boolean;
    /** Error thrown during execution. When set, the status is `error`. */
    error?: unknown;
    /** Execution duration in milliseconds */
    durationMs?: number;
    /** Additional metadata to attach to the record */
    metadata?: Record<string, unknown>;
}
/**
 * Minimal interface the PBT runner needs from an evidence recorder.
 */
export interface ExecutionEvidenceSink {
    recordExecution(input: ExecutionEvidenceInput): Promise<EvidenceRecord | undefined>;
}
/**
 * Default store. Keeps records in insertion order in process memory.
 */
export declare class InMemoryEvidenceStore implements EvidenceStore {
    private readonly records;
    append(record: EvidenceRecord): void;
    list(): EvidenceRecord[];
}
/**
 * Evidence recorder for property-based test executions.
 *
 * - Passing executions produce `correctness` evidence.
 * - Failing or erroring executions produce `violation` evidence containing the
 *   failing input, the actual output (if any) and the expected output.
 *
 * @example
 * ```typescript
 * const recorder = new PbtEvidenceRecorder();
 * await recorder.recordExecution({
 *   testId: "my-skill/validOutput",
 *   inputs: { region: "us-east-1" },
 *   output: { ok: true },
 *   passed: true,
 * });
 * const history = await recorder.getAll();
 * ```
 */
export declare class PbtEvidenceRecorder extends EvidenceRecorder implements ExecutionEvidenceSink {
    protected readonly recorderId = "pbt-evidence-recorder";
    private readonly store;
    /**
     * @param store - Storage backend (defaults to an in-memory store)
     */
    constructor(store?: EvidenceStore);
    /**
     * Build an evidence record from an execution and store it.
     *
     * Never throws. If storage fails the failure is logged and `undefined` is
     * returned.
     *
     * @param input - Execution details
     * @returns The stored record, or undefined if it could not be stored
     */
    recordExecution(input: ExecutionEvidenceInput): Promise<EvidenceRecord | undefined>;
    /**
     * Store an evidence record.
     *
     * @param evidence - Record to store
     * @returns True if stored; false if the store failed (the failure is logged)
     */
    record(evidence: EvidenceRecord): Promise<boolean>;
    /**
     * Retrieve all evidence for one test, in recording order.
     *
     * @param testId - Test identifier
     */
    getByTestId(testId: string): Promise<EvidenceRecord[]>;
    /**
     * Retrieve the complete evidence history in recording order.
     * Errors from the store propagate to the caller.
     */
    getAll(): Promise<EvidenceRecord[]>;
    private buildRecord;
}
/**
 * Create an evidence recorder.
 *
 * @param store - Optional storage backend (defaults to in-memory)
 */
export declare function createEvidenceRecorder(store?: EvidenceStore): PbtEvidenceRecorder;
//# sourceMappingURL=evidence_recorder.d.ts.map