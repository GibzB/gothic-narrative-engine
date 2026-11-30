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
/** Maximum nesting depth accepted before the parser gives up. */
const MAX_DEPTH = 200;
/**
 * Thrown when the input is not valid JSON. Carries the position of the problem.
 */
export class JsonSyntaxError extends Error {
    /** 1-indexed line of the problem */
    line;
    /** 1-indexed column of the problem */
    column;
    constructor(message, line, column) {
        super(`${message} (line ${line}, column ${column})`);
        this.name = "JsonSyntaxError";
        this.line = line;
        this.column = column;
    }
}
const NUMBER_PATTERN = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
/**
 * Parse JSON text and index the line of every value.
 *
 * @param text - JSON text
 * @throws JsonSyntaxError if the text is not valid JSON
 */
export function parseJsonLocated(text) {
    const lineStarts = [0];
    for (let i = 0; i < text.length; i++) {
        if (text.charCodeAt(i) === 10) {
            lineStarts.push(i + 1);
        }
    }
    const lines = new Map();
    let pos = 0;
    const lineOf = (offset) => {
        let lo = 0;
        let hi = lineStarts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if ((lineStarts[mid] ?? 0) <= offset) {
                lo = mid;
            }
            else {
                hi = mid - 1;
            }
        }
        return lo + 1;
    };
    const fail = (message, offset = pos) => {
        const line = lineOf(offset);
        throw new JsonSyntaxError(message, line, offset - (lineStarts[line - 1] ?? 0) + 1);
    };
    const skipWhitespace = () => {
        while (pos < text.length) {
            const ch = text.charCodeAt(pos);
            if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
                pos++;
            }
            else {
                break;
            }
        }
    };
    const parseString = () => {
        const start = pos;
        pos++; // opening quote
        while (pos < text.length) {
            const ch = text[pos];
            if (ch === "\\") {
                pos += 2;
                continue;
            }
            if (ch === '"') {
                pos++;
                try {
                    return JSON.parse(text.slice(start, pos));
                }
                catch {
                    return fail("Invalid string escape or control character", start);
                }
            }
            pos++;
        }
        return fail("Unterminated string", start);
    };
    const parseValue = (path, depth) => {
        if (depth > MAX_DEPTH) {
            fail(`Nesting deeper than ${MAX_DEPTH} levels`);
        }
        skipWhitespace();
        if (pos >= text.length) {
            return fail("Unexpected end of input");
        }
        lines.set(JSON.stringify(path), lineOf(pos));
        const ch = text[pos];
        if (ch === "{") {
            pos++;
            const obj = {};
            skipWhitespace();
            if (text[pos] === "}") {
                pos++;
                return obj;
            }
            for (;;) {
                skipWhitespace();
                if (text[pos] !== '"') {
                    return fail("Expected a quoted property name");
                }
                const keyOffset = pos;
                const key = parseString();
                skipWhitespace();
                if (text[pos] !== ":") {
                    return fail("Expected ':' after property name");
                }
                pos++;
                const childPath = [...path, key];
                const child = parseValue(childPath, depth + 1);
                // The key line is where the field is written, which is what users look for.
                lines.set(JSON.stringify(childPath), lineOf(keyOffset));
                Object.defineProperty(obj, key, {
                    value: child,
                    enumerable: true,
                    writable: true,
                    configurable: true,
                });
                skipWhitespace();
                if (text[pos] === ",") {
                    pos++;
                    continue;
                }
                if (text[pos] === "}") {
                    pos++;
                    return obj;
                }
                return fail("Expected ',' or '}' in object");
            }
        }
        if (ch === "[") {
            pos++;
            const arr = [];
            skipWhitespace();
            if (text[pos] === "]") {
                pos++;
                return arr;
            }
            for (;;) {
                arr.push(parseValue([...path, arr.length], depth + 1));
                skipWhitespace();
                if (text[pos] === ",") {
                    pos++;
                    continue;
                }
                if (text[pos] === "]") {
                    pos++;
                    return arr;
                }
                return fail("Expected ',' or ']' in array");
            }
        }
        if (ch === '"') {
            return parseString();
        }
        if (text.startsWith("true", pos)) {
            pos += 4;
            return true;
        }
        if (text.startsWith("false", pos)) {
            pos += 5;
            return false;
        }
        if (text.startsWith("null", pos)) {
            pos += 4;
            return null;
        }
        NUMBER_PATTERN.lastIndex = pos;
        const match = NUMBER_PATTERN.exec(text);
        if (match) {
            pos += match[0].length;
            return Number(match[0]);
        }
        return fail(`Unexpected character '${ch ?? ""}'`);
    };
    const value = parseValue([], 0);
    skipWhitespace();
    if (pos < text.length) {
        fail("Unexpected content after the JSON value");
    }
    return {
        value,
        locate(path) {
            for (let len = path.length; len >= 0; len--) {
                const line = lines.get(JSON.stringify(path.slice(0, len)));
                if (line !== undefined) {
                    return line;
                }
            }
            return 1;
        },
    };
}
//# sourceMappingURL=json_locator.js.map