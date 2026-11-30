/**
 * JSON parser that records the source line of every value.
 *
 * The compilers report malformed intermediate representations with line
 * numbers (Requirement 5.5). `JSON.parse` cannot tell us where a field lives,
 * so this module parses JSON text itself and keeps a path-to-line index.
 *
 * @module compiler/json_locator
 * @see Requirements 5.5
 */
/**
 * Thrown when the input is not valid JSON. Carries the position of the problem.
 */
export declare class JsonSyntaxError extends Error {
    /** 1-indexed line of the problem */
    readonly line: number;
    /** 1-indexed column of the problem */
    readonly column: number;
    constructor(message: string, line: number, column: number);
}
/**
 * A parsed JSON value together with a path-to-line index.
 */
export interface LocatedJson {
    /** The parsed value */
    value: unknown;
    /**
     * Find the 1-indexed line of the value at `path`. When the path does not
     * exist (for example a missing field), the line of the nearest existing
     * ancestor is returned.
     */
    locate(path: ReadonlyArray<string | number>): number;
}
/**
 * Parse JSON text and index the line of every value.
 *
 * @param text - JSON text
 * @throws JsonSyntaxError if the text is not valid JSON
 */
export declare function parseJsonLocated(text: string): LocatedJson;
//# sourceMappingURL=json_locator.d.ts.map