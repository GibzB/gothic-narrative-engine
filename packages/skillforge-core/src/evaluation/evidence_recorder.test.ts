/**
 * Tests for the PBT evidence recorder.
 *
 * **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5**
 */

import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { EvidenceRecorder } from "../base/index.js";
import { Logger, LogLevel } from "../utils/index.js";
import type { EvidenceRecord } from "../types/index.js";
import {
  InMemoryEvidenceStore,
  PbtEvidenceRecorder,
  createEvidenceRecorder,
} from "./evidence_recorder.js";
import type { EvidenceStore } from "./evidence_recorder.js";
import { PBTRunner } from "./pbt_runner.js";
import type { PropertyDefinition } from "../synthesis/types.js";

/** Store whose writes always fail. */
class FailingStore implements EvidenceStore {
  attempts = 0;
  append(): void {
    this.attempts++;
    throw new Error("disk full");
  }
  list(): EvidenceRecord[] {
    return [];
  }
}

/** Run a function while capturing logger output written to the stream. */
async function captureLogs(fn: () => Promise<void>): Promise<string> {
  let captured = "";
  const stream = { write: (chunk: string) => ((captured += chunk), true) };
  Logger.setGlobalConfig({
    outputStream: stream as unknown as NodeJS.WriteStream,
    colors: false,
    level: LogLevel.ERROR,
  });
  try {
    await fn();
  } finally {
    Logger.setGlobalConfig({
      outputStream: undefined as unknown as NodeJS.WriteStream,
      colors: true,
      level: LogLevel.INFO,
    });
  }
  return captured;
}

test("extends the abstract EvidenceRecorder base class", () => {
  const recorder = createEvidenceRecorder();
  assert.ok(recorder instanceof EvidenceRecorder);
  assert.ok(recorder instanceof PbtEvidenceRecorder);
});

test("passing execution produces correctness evidence with input and output (6.1, 6.2)", async () => {
  const recorder = new PbtEvidenceRecorder();
  const record = await recorder.recordExecution({
    testId: "skill/prop",
    inputs: { region: "us-east-1" },
    output: { ok: true },
    passed: true,
    durationMs: 3,
  });
  assert.ok(record);
  assert.is(record.status, "pass");
  assert.is(record.evidenceType, "correctness");
  assert.equal(record.testCase.inputs, { region: "us-east-1" });
  assert.equal(record.output, { ok: true });
  assert.is(record.testId, "skill/prop");
  assert.is(record.durationMs, 3);
  assert.ok(record.recordId.length > 0);
  assert.ok(!Number.isNaN(Date.parse(record.timestamp)));
});

test("failing execution produces violation evidence with failing input and expected output (6.3)", async () => {
  const recorder = new PbtEvidenceRecorder();
  const record = await recorder.recordExecution({
    testId: "skill/prop",
    inputs: { count: 0 },
    output: null,
    expected: { nonNull: true },
    passed: false,
  });
  assert.ok(record);
  assert.is(record.status, "fail");
  assert.is(record.evidenceType, "violation");
  assert.equal(record.testCase.inputs, { count: 0 });
  assert.equal(record.expected, { nonNull: true });
  assert.equal(record.testCase.expected, { nonNull: true });
  assert.is(record.output, null);
});

test("thrown error produces error status with message and stack", async () => {
  const recorder = new PbtEvidenceRecorder();
  const record = await recorder.recordExecution({
    testId: "skill/prop",
    inputs: { a: 1 },
    passed: false,
    error: new Error("boom"),
  });
  assert.ok(record);
  assert.is(record.status, "error");
  assert.is(record.evidenceType, "violation");
  assert.is(record.errorMessage, "boom");
  assert.ok(record.stackTrace?.includes("boom"));
});

test("evidence is a snapshot, unaffected by later mutation of inputs", async () => {
  const recorder = new PbtEvidenceRecorder();
  const inputs: Record<string, unknown> = { list: [1, 2] };
  await recorder.recordExecution({ testId: "t", inputs, passed: true });
  (inputs.list as number[]).push(3);
  const [stored] = await recorder.getAll();
  assert.equal(stored?.testCase.inputs, { list: [1, 2] });
});

test("getAll returns the complete history in order; getByTestId filters (6.4)", async () => {
  const recorder = new PbtEvidenceRecorder();
  await recorder.recordExecution({ testId: "a", inputs: { n: 1 }, passed: true });
  await recorder.recordExecution({ testId: "b", inputs: { n: 2 }, passed: false });
  await recorder.recordExecution({ testId: "a", inputs: { n: 3 }, passed: true });

  const all = await recorder.getAll();
  assert.equal(
    all.map((r) => r.testCase.inputs.n),
    [1, 2, 3]
  );
  const forA = await recorder.getByTestId("a");
  assert.is(forA.length, 2);
  assert.equal((await recorder.getByTestId("missing")).length, 0);

  // Returned array is a copy; mutating it does not change the history.
  all.pop();
  assert.is((await recorder.getAll()).length, 3);
});

test("record() stores a prebuilt record and returns true", async () => {
  const store = new InMemoryEvidenceStore();
  const recorder = new PbtEvidenceRecorder(store);
  const rec: EvidenceRecord = {
    recordId: "r1",
    testId: "t",
    timestamp: new Date().toISOString(),
    testCase: { id: "t", name: "t", inputs: {} },
    output: 1,
    status: "pass",
    evidenceType: "baseline",
  };
  assert.is(await recorder.record(rec), true);
  assert.is(store.list().length, 1);
});

test("storage failure is logged and does not throw (6.5)", async () => {
  const store = new FailingStore();
  let result: unknown = "unset";
  const logs = await captureLogs(async () => {
    const failed = new PbtEvidenceRecorder(store);
    result = await failed.recordExecution({ testId: "skill/prop", inputs: {}, passed: true });
  });
  assert.is(result, undefined);
  assert.is(store.attempts, 1);
  assert.ok(logs.includes("Failed to store evidence"), logs);
  assert.ok(logs.includes("disk full"), logs);
  await captureLogs(async () => {
    assert.is(await new PbtEvidenceRecorder(store).record({ testId: "x" } as EvidenceRecord), false);
  });
});

test("async store rejection is logged and does not throw (6.5)", async () => {
  const store: EvidenceStore = {
    append: () => Promise.reject(new Error("network down")),
    list: () => [],
  };
  const logs = await captureLogs(async () => {
    // The recorder must be created inside the capture: loggers read global config at construction.
    const recorder = new PbtEvidenceRecorder(store);
    const r = await recorder.recordExecution({ testId: "t", inputs: {}, passed: false });
    assert.is(r, undefined);
  });
  assert.ok(logs.includes("network down"), logs);
});

// ----------------------------------------------------------------------------
// PBT runner integration
// ----------------------------------------------------------------------------

const prop = (name: string): PropertyDefinition => ({
  name,
  description: `${name} holds`,
  testable: true,
});

test("runner records every execution as correctness evidence when properties pass", async () => {
  const recorder = new PbtEvidenceRecorder();
  const runner = new PBTRunner({ numRuns: 20, evidenceRecorder: recorder });
  const result = await runner.runProperties({
    skillId: "s",
    properties: [prop("p")],
    inputGenerator: fc.record({ n: fc.integer() }),
    executor: async (input) => ({ doubled: (input.n as number) * 2 }),
    predicates: { p: async (input, output) => (output as { doubled: number }).doubled === (input.n as number) * 2 },
  });
  assert.ok(result.passed);
  const all = await recorder.getAll();
  assert.is(all.length, 20);
  assert.ok(all.every((r) => r.status === "pass" && r.evidenceType === "correctness"));
  assert.ok(all.every((r) => r.testId === "s/p"));
  assert.ok(all.every((r) => typeof (r.output as { doubled: number }).doubled === "number"));
});

test("runner records the failing input as violation evidence", async () => {
  const recorder = new PbtEvidenceRecorder();
  const runner = new PBTRunner({ numRuns: 50, seed: 42, evidenceRecorder: recorder });
  const result = await runner.runProperties({
    skillId: "s",
    properties: [prop("small")],
    inputGenerator: fc.record({ n: fc.integer({ min: 0, max: 1000 }) }),
    executor: async (input) => input.n,
    predicates: { small: async (_input, output) => (output as number) < 10 },
  });
  assert.not.ok(result.passed);
  const violations = (await recorder.getAll()).filter((r) => r.evidenceType === "violation");
  assert.ok(violations.length > 0);
  const shrunk = result.propertyResults[0]?.failingExample as { n: number };
  assert.ok(
    violations.some((r) => (r.testCase.inputs as { n: number }).n === shrunk.n),
    "the minimal failing example must appear in the evidence"
  );
  const first = violations[0]!;
  assert.is(first.status, "fail");
  assert.equal(first.expected, { property: "small", description: "small holds" });
});

test("runner records thrown executor errors as error evidence and still fails the property", async () => {
  const recorder = new PbtEvidenceRecorder();
  const runner = new PBTRunner({ numRuns: 5, evidenceRecorder: recorder });
  const result = await runner.runProperties({
    skillId: "s",
    properties: [prop("p")],
    inputGenerator: fc.record({ n: fc.integer() }),
    executor: async () => {
      throw new Error("Executor failed");
    },
    predicates: { p: async () => true },
  });
  assert.not.ok(result.passed);
  assert.ok(result.propertyResults[0]?.errorMessage?.includes("Executor failed"));
  const all = await recorder.getAll();
  assert.ok(all.length > 0);
  assert.ok(all.every((r) => r.status === "error" && r.errorMessage === "Executor failed"));
});

test("runner keeps running when the evidence store fails (6.5)", async () => {
  const store = new FailingStore();
  let passed: boolean | undefined;
  await captureLogs(async () => {
    const recorder = new PbtEvidenceRecorder(store);
    const runner = new PBTRunner({ numRuns: 10, evidenceRecorder: recorder });
    const result = await runner.runProperties({
      skillId: "s",
      properties: [prop("p")],
      inputGenerator: fc.record({ n: fc.integer() }),
      executor: async (input) => input,
      predicates: { p: async () => true },
    });
    passed = result.passed;
    assert.is(result.totalTestCases, 10);
  });
  assert.is(passed, true);
  assert.is(store.attempts, 10);
});

test("runner records nothing and behaves as before when no recorder is configured", async () => {
  const runner = new PBTRunner({ numRuns: 10 });
  const result = await runner.runProperties({
    skillId: "s",
    properties: [prop("p")],
    inputGenerator: fc.record({ n: fc.integer() }),
    executor: async (input) => input,
    predicates: { p: async () => true },
  });
  assert.ok(result.passed);
  assert.is(result.totalTestCases, 10);
});

test.run();
