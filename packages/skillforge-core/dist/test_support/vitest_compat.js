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
const scopes = [];
/**
 * Group tests. Group names are joined with " > " into the uvu test name.
 */
export function describe(name, body) {
    scopes.push({ name, beforeEach: [] });
    try {
        body();
    }
    finally {
        scopes.pop();
    }
}
/**
 * Register a hook that runs before every test in the enclosing `describe`,
 * including nested groups.
 */
export function beforeEach(hook) {
    const scope = scopes[scopes.length - 1];
    if (scope === undefined) {
        throw new Error("beforeEach must be called inside describe()");
    }
    scope.beforeEach.push(hook);
}
/**
 * Register a test.
 */
export function it(name, fn) {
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
 * Assert on a value with a vitest-style matcher.
 *
 * @param actual - The value under test
 * @param message - Optional message reported when the assertion fails
 */
export function expect(actual, message) {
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
            assert.instance(actual, expected, message);
        },
        toBeGreaterThanOrEqual(expected) {
            assert.ok(actual >= expected, message ?? `Expected ${String(actual)} >= ${String(expected)}`);
        },
        toHaveLength(expected) {
            const length = actual?.length;
            assert.is(length, expected, message);
        },
        toContain(expected) {
            if (typeof actual === "string") {
                assert.ok(actual.includes(String(expected)), message ??
                    `Expected string to contain ${JSON.stringify(expected)}: ${JSON.stringify(actual)}`);
            }
            else if (Array.isArray(actual)) {
                assert.ok(actual.includes(expected), message ?? `Expected array to contain ${JSON.stringify(expected)}`);
            }
            else {
                throw new Error("toContain expects a string or an array");
            }
        },
    };
}
/**
 * Run all registered tests. Call once at the end of each test file.
 */
export function run() {
    test.run();
}
//# sourceMappingURL=vitest_compat.js.map