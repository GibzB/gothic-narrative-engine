/**
 * Minimal vitest-style API (`describe`, `it`, `beforeEach`, `expect`) on top of uvu.
 *
 * The triage and syntax checker suites were written with `describe`/`it`/`expect`.
 * The rest of this package uses uvu. This adapter lets those suites run under the
 * package's single test runner without rewriting every assertion. It covers only
 * the matchers those suites use. Add a matcher here before using a new one.
 *
 * Each test file must call `run()` once, after all tests are registered.
 *
 * @module test_support/vitest_compat
 */
import { test } from "uvu";
import * as assert from "uvu/assert";

type Hook = () => void | Promise<void>;
type TestFn = () => void | Promise<void>;

interface Scope {
  name: string;
  beforeEach: Hook[];
}

const scopes: Scope[] = [];

/**
 * Group tests. Group names are joined with " > " into the uvu test name.
 */
export function describe(name: string, body: () => void): void {
  scopes.push({ name, beforeEach: [] });
  try {
    body();
  } finally {
    scopes.pop();
  }
}

/**
 * Register a hook that runs before every test in the enclosing `describe`,
 * including nested groups.
 */
export function beforeEach(hook: Hook): void {
  const scope = scopes[scopes.length - 1];
  if (scope === undefined) {
    throw new Error("beforeEach must be called inside describe()");
  }
  scope.beforeEach.push(hook);
}

/**
 * Register a test.
 */
export function it(name: string, fn: TestFn): void {
  const chain = [...scopes];
  const fullName = [...chain.map((s) => s.name), name].join(" > ");
  test(fullName, async () => {
    for (const scope of chain) {
      for (const hook of scope.beforeEach) {
        await hook();
      }
    }
    await fn();
  });
}

/**
 * Matchers supported by `expect`.
 */
export interface Matchers {
  toBe(expected: unknown): void;
  toBeDefined(): void;
  toBeUndefined(): void;
  toBeInstanceOf(expected: abstract new (...args: never[]) => unknown): void;
  toBeGreaterThanOrEqual(expected: number | bigint): void;
  toHaveLength(expected: number): void;
  toContain(expected: unknown): void;
}

/**
 * Assert on a value with a vitest-style matcher.
 *
 * @param actual - The value under test
 * @param message - Optional message reported when the assertion fails
 */
export function expect(actual: unknown, message?: string): Matchers {
  return {
    toBe(expected) {
      assert.is(actual, expected, message);
    },
    toBeDefined() {
      assert.is.not(actual, undefined, message);
    },
    toBeUndefined() {
      assert.is(actual, undefined, message);
    },
    toBeInstanceOf(expected) {
      assert.instance(actual, expected as new (...args: never[]) => unknown, message);
    },
    toBeGreaterThanOrEqual(expected) {
      assert.ok(
        (actual as number | bigint) >= expected,
        message ?? `Expected ${String(actual)} >= ${String(expected)}`
      );
    },
    toHaveLength(expected) {
      const length = (actual as { length?: unknown } | null | undefined)?.length;
      assert.is(length, expected, message);
    },
    toContain(expected) {
      if (typeof actual === "string") {
        assert.ok(
          actual.includes(String(expected)),
          message ??
            `Expected string to contain ${JSON.stringify(expected)}: ${JSON.stringify(actual)}`
        );
      } else if (Array.isArray(actual)) {
        assert.ok(
          actual.includes(expected),
          message ?? `Expected array to contain ${JSON.stringify(expected)}`
        );
      } else {
        throw new Error("toContain expects a string or an array");
      }
    },
  };
}

/**
 * Run all registered tests. Call once at the end of each test file.
 */
export function run(): void {
  test.run();
}
