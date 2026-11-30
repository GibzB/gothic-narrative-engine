/**
 * Lightweight source scanner for the code analyzer.
 *
 * Produces masked views of a Python or TypeScript source text so that rule
 * checks can use plain regular expressions without being fooled by comments or
 * string contents. No external parser is used. Every view has exactly the same
 * length as the input, so an offset in one view is the same offset in all of
 * them. Newlines are always preserved, so line numbers match.
 *
 * Known limits: regular expression literals in TypeScript are not recognised
 * (a quote inside one can mask the rest of its line) and Python f-string
 * expressions are assumed not to reuse the enclosing quote character.
 *
 * @module skillforge-core/diagnostics/source_scanner
 * @internal
 */
/** Languages the analyzer understands. */
export type CodeLanguage = "python" | "typescript";
/** A string literal found in the source. */
export interface StringToken {
    /** Offset of the first character, including any Python prefix. */
    start: number;
    /** Offset just past the closing delimiter (or the end of an unterminated literal). */
    end: number;
    /** Python prefix letters (lower-cased), empty for TypeScript. */
    prefix: string;
    /** Opening delimiter: `'`, `"`, `'''`, `"""` or a backtick. */
    quote: string;
    /** Text between the delimiters. */
    body: string;
    /** True for Python f-strings and TypeScript template literals with at least one expression. */
    interpolated: boolean;
}
/** Result of scanning one source text. */
export interface ScannedSource {
    language: CodeLanguage;
    /** Original text. */
    source: string;
    /** Comments blanked, strings intact. */
    noComments: string;
    /** Comments and string bodies blanked (delimiters kept). */
    code: string;
    /**
     * Comments blanked. String bodies blanked except for the expressions inside
     * Python f-strings and TypeScript template literals. Use this view to ask
     * whether an identifier is referenced.
     */
    expr: string;
    /** All string literals in source order. */
    strings: StringToken[];
    /** Offset of the first character of each line (index 0 is line 1). */
    lineStarts: number[];
}
/** Scan a source text and build the masked views. */
export declare function scanSource(source: string, language: CodeLanguage): ScannedSource;
/** 1-based line number containing `offset`. */
export declare function lineOf(scanned: ScannedSource, offset: number): number;
/** 1-based column of `offset`. */
export declare function columnOf(scanned: ScannedSource, offset: number): number;
/** Return the lines of a view (without line terminators other than a trailing `\r`). */
export declare function linesOf(view: string): string[];
/**
 * Index of the bracket that closes the one at `openIdx`, counting only brackets
 * of the same kind. Returns -1 when unbalanced. Use on the `code` view.
 */
export declare function findClosing(view: string, openIdx: number): number;
/** A top-level comma-separated piece of a text. */
export interface Piece {
    /** Offset of the piece within the split text. */
    start: number;
    text: string;
}
/**
 * Split on commas that are not nested in brackets. With `angle`, `<...>` also
 * nests (for TypeScript generics). Use on the `code` view.
 */
export declare function splitTopLevel(text: string, angle: boolean): Piece[];
/**
 * Whether a call argument is built at runtime. A plain string literal (or a list
 * of plain string literals) is static. Everything else, including f-strings,
 * template literals with `${}`, concatenation and identifiers, is dynamic.
 */
export declare function isDynamicArgument(argText: string): boolean;
/** Escape a string for use inside a RegExp. */
export declare function escapeRegExp(text: string): string;
/** Whether `name` appears as a whole identifier in `view`. */
export declare function referencesIdentifier(view: string, name: string): boolean;
//# sourceMappingURL=source_scanner.d.ts.map