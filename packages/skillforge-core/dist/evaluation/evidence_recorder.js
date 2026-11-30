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
import { randomUUID } from "node:crypto";
import { EvidenceRecorder } from "../base/index.js";
// ============================================================================
// In-memory store
// ============================================================================
/**
 * Default store. Keeps records in insertion order in process memory.
 */
export class InMemoryEvidenceStore {
    records = [];
    append(record) {
        this.records.push(record);
    }
    list() {
        return [...this.records];
    }
}
// ============================================================================
// Helpers
// ============================================================================
/**
 * Snapshot a value so later mutation by the code under test cannot alter the
 * evidence. Falls back to the original value when it cannot be cloned
 * (for example, objects containing functions).
 */
function snapshot(value) {
    try {
        return structuredClone(value);
    }
    catch {
        return value;
    }
}
function errorMessageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
// ============================================================================
// Recorder
// ============================================================================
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
export class PbtEvidenceRecorder extends EvidenceRecorder {
    recorderId = "pbt-evidence-recorder";
    store;
    /**
     * @param store - Storage backend (defaults to an in-memory store)
     */
    constructor(store = new InMemoryEvidenceStore()) {
        super("PbtEvidenceRecorder");
        this.store = store;
    }
    /**
     * Build an evidence record from an execution and store it.
     *
     * Never throws. If storage fails the failure is logged and `undefined` is
     * returned.
     *
     * @param input - Execution details
     * @returns The stored record, or undefined if it could not be stored
     */
    async recordExecution(input) {
        let record;
        try {
            record = this.buildRecord(input);
        }
        catch (error) {
            this.logger.error(`Failed to build evidence for test "${input.testId}"`, error);
            return undefined;
        }
        return (await this.record(record)) ? record : undefined;
    }
    /**
     * Store an evidence record.
     *
     * @param evidence - Record to store
     * @returns True if stored; false if the store failed (the failure is logged)
     */
    async record(evidence) {
        try {
            await this.store.append(evidence);
            return true;
        }
        catch (error) {
            this.logger.error(`Failed to store evidence ${evidence.recordId} for test "${evidence.testId}"`, error);
            return false;
        }
    }
    /**
     * Retrieve all evidence for one test, in recording order.
     *
     * @param testId - Test identifier
     */
    async getByTestId(testId) {
        const all = await this.getAll();
        return all.filter((r) => r.testId === testId);
    }
    /**
     * Retrieve the complete evidence history in recording order.
     * Errors from the store propagate to the caller.
     */
    async getAll() {
        return [...(await this.store.list())];
    }
    buildRecord(input) {
        const hasError = input.error !== undefined;
        const status = hasError ? "error" : input.passed ? "pass" : "fail";
        const evidenceType = status === "pass" ? "correctness" : "violation";
        const inputs = snapshot(input.inputs);
        const output = snapshot(input.output);
        const expected = snapshot(input.expected);
        const record = {
            recordId: randomUUID(),
            testId: input.testId,
            timestamp: new Date().toISOString(),
            testCase: {
                id: input.testId,
                name: input.testName ?? input.testId,
                inputs,
                ...(expected !== undefined ? { expected } : {}),
            },
            output,
            status,
            evidenceType,
        };
        if (expected !== undefined) {
            record.expected = expected;
        }
        if (hasError) {
            record.errorMessage = errorMessageOf(input.error);
            if (input.error instanceof Error && input.error.stack !== undefined) {
                record.stackTrace = input.error.stack;
            }
        }
        if (input.durationMs !== undefined) {
            record.durationMs = input.durationMs;
        }
        if (input.metadata !== undefined) {
            record.metadata = snapshot(input.metadata);
        }
        return record;
    }
}
/**
 * Create an evidence recorder.
 *
 * @param store - Optional storage backend (defaults to in-memory)
 */
export function createEvidenceRecorder(store) {
    return new PbtEvidenceRecorder(store);
}
//# sourceMappingURL=evidence_recorder.js.map