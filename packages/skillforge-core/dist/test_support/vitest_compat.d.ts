type Hook = () => void | Promise<void>;
type TestFn = () => void | Promise<void>;
/**
 * Group tests. Group names are joined with " > " into the uvu test name.
 */
export declare function describe(name: string, body: () => void): void;
/**
 * Register a hook that runs before every test in the enclosing `describe`,
 * including nested groups.
 */
export declare function beforeEach(hook: Hook): void;
/**
 * Register a test.
 */
export declare function it(name: string, fn: TestFn): void;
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
export declare function expect(actual: unknown, message?: string): Matchers;
/**
 * Run all registered tests. Call once at the end of each test file.
 */
export declare function run(): void;
export {};
//# sourceMappingURL=vitest_compat.d.ts.map