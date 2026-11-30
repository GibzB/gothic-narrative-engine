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
import type { EvidenceRecord, EvidenceStatus, EvidenceType } from "../types/index.js";

// ============================================================================
// Types
// ============================================================================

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

// ============================================================================
// In-memory store
// ============================================================================

/**
 * Default store. Keeps records in insertion order in process memory.
 */
export class InMemoryEvidenceStore implements EvidenceStore {
  private readonly records: EvidenceRecord[] = [];

  append(record: EvidenceRecord): void {
    this.records.push(record);
  }

  list(): EvidenceRecord[] {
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
function snapshot<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

function errorMessageOf(error: unknown): string {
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
export class PbtEvidenceRecorder extends EvidenceRecorder implements ExecutionEvidenceSink {
  protected readonly recorderId = "pbt-evidence-recorder";

  private readonly store: EvidenceStore;

  /**
   * @param store - Storage backend (defaults to an in-memory store)
   */
  constructor(store: EvidenceStore = new InMemoryEvidenceStore()) {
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
  async recordExecution(input: ExecutionEvidenceInput): Promise<EvidenceRecord | undefined> {
    let record: EvidenceRecord;
    try {
      record = this.buildRecord(input);
    } catch (error) {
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
  async record(evidence: EvidenceRecord): Promise<boolean> {
    try {
      await this.store.append(evidence);
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to store evidence ${evidence.recordId} for test "${evidence.testId}"`,
        error
      );
      return false;
    }
  }

  /**
   * Retrieve all evidence for one test, in recording order.
   *
   * @param testId - Test identifier
   */
  async getByTestId(testId: string): Promise<EvidenceRecord[]> {
    const all = await this.getAll();
    return all.filter((r) => r.testId === testId);
  }

  /**
   * Retrieve the complete evidence history in recording order.
   * Errors from the store propagate to the caller.
   */
  async getAll(): Promise<EvidenceRecord[]> {
    return [...(await this.store.list())];
  }

  private buildRecord(input: ExecutionEvidenceInput): EvidenceRecord {
    const hasError = input.error !== undefined;
    const status: EvidenceStatus = hasError ? "error" : input.passed ? "pass" : "fail";
    const evidenceType: EvidenceType = status === "pass" ? "correctness" : "violation";

    const inputs = snapshot(input.inputs);
    const output = snapshot(input.output);
    const expected = snapshot(input.expected);

    const record: EvidenceRecord = {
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
export function createEvidenceRecorder(store?: EvidenceStore): PbtEvidenceRecorder {
  return new PbtEvidenceRecorder(store);
}
