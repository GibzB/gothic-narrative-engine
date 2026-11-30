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
export function scanSource(source: string, language: CodeLanguage): ScannedSource {
  const n = source.length;
  const noComments = source.split("");
  const code = source.split("");
  const expr = source.split("");
  const strings: StringToken[] = [];

  const blank = (view: string[], from: number, to: number): void => {
    for (let k = from; k < to; k++) {
      const c = source.charAt(k);
      if (c !== "\n" && c !== "\r") view[k] = " ";
    }
  };
  const blankComment = (from: number, to: number): void => {
    blank(noComments, from, to);
    blank(code, from, to);
    blank(expr, from, to);
  };
  const restore = (view: string[], from: number, to: number): void => {
    for (let k = from; k < to; k++) view[k] = source.charAt(k);
  };

  let i = 0;
  while (i < n) {
    const c = source.charAt(i);

    if (language === "python") {
      if (c === "#") {
        const eol = endOfLine(source, i);
        blankComment(i, eol);
        i = eol;
        continue;
      }
      if (c === '"' || c === "'") {
        let prefixStart = i;
        while (
          prefixStart > 0 &&
          i - prefixStart < 2 &&
          /[rRbBfFuU]/.test(source.charAt(prefixStart - 1))
        ) {
          prefixStart--;
        }
        if (prefixStart > 0 && /[\w]/.test(source.charAt(prefixStart - 1))) prefixStart = i;
        const prefix = source.slice(prefixStart, i).toLowerCase();
        const triple = source.startsWith(c.repeat(3), i);
        const quote = triple ? c.repeat(3) : c;
        const bodyStart = i + quote.length;
        let k = bodyStart;
        let closed = false;
        while (k < n) {
          const d = source.charAt(k);
          if (d === "\\") {
            k += 2;
            continue;
          }
          if (triple) {
            if (source.startsWith(quote, k)) {
              closed = true;
              break;
            }
          } else {
            if (d === c) {
              closed = true;
              break;
            }
            if (d === "\n") break;
          }
          k++;
        }
        const bodyEnd = Math.min(k, n);
        const end = closed ? bodyEnd + quote.length : bodyEnd;
        const ranges = prefix.includes("f") ? pythonFStringRanges(source, bodyStart, bodyEnd) : [];
        pushString(strings, source, prefixStart, end, prefix, quote, bodyStart, bodyEnd, ranges);
        blank(code, bodyStart, bodyEnd);
        blank(expr, bodyStart, bodyEnd);
        for (const [a, b] of ranges) restore(expr, a, b);
        i = end;
        continue;
      }
      i++;
      continue;
    }

    // TypeScript
    if (c === "/" && source.charAt(i + 1) === "/") {
      const eol = endOfLine(source, i);
      blankComment(i, eol);
      i = eol;
      continue;
    }
    if (c === "/" && source.charAt(i + 1) === "*") {
      const close = source.indexOf("*/", i + 2);
      const end = close === -1 ? n : close + 2;
      blankComment(i, end);
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = skipQuoted(source, i);
      const closed = end > i + 1 && source.charAt(end - 1) === c && end - 1 > i;
      const bodyEnd = closed ? end - 1 : end;
      pushString(strings, source, i, end, "", c, i + 1, bodyEnd, []);
      blank(code, i + 1, bodyEnd);
      blank(expr, i + 1, bodyEnd);
      i = end;
      continue;
    }
    if (c === "`") {
      const end = skipTemplate(source, i);
      const closed = end <= n && source.charAt(end - 1) === "`" && end - 1 > i;
      const bodyEnd = closed ? end - 1 : end;
      const ranges = templateExprRanges(source, i + 1, bodyEnd);
      pushString(strings, source, i, end, "", "`", i + 1, bodyEnd, ranges);
      blank(code, i + 1, bodyEnd);
      blank(expr, i + 1, bodyEnd);
      for (const [a, b] of ranges) restore(expr, a, b);
      i = end;
      continue;
    }
    i++;
  }

  const lineStarts = [0];
  for (let k = 0; k < n; k++) {
    if (source.charAt(k) === "\n") lineStarts.push(k + 1);
  }

  return {
    language,
    source,
    noComments: noComments.join(""),
    code: code.join(""),
    expr: expr.join(""),
    strings,
    lineStarts,
  };
}

/** 1-based line number containing `offset`. */
export function lineOf(scanned: ScannedSource, offset: number): number {
  const starts = scanned.lineStarts;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** 1-based column of `offset`. */
export function columnOf(scanned: ScannedSource, offset: number): number {
  const line = lineOf(scanned, offset);
  return offset - (scanned.lineStarts[line - 1] ?? 0) + 1;
}

/** Return the lines of a view (without line terminators other than a trailing `\r`). */
export function linesOf(view: string): string[] {
  return view.split("\n");
}

/**
 * Index of the bracket that closes the one at `openIdx`, counting only brackets
 * of the same kind. Returns -1 when unbalanced. Use on the `code` view.
 */
export function findClosing(view: string, openIdx: number): number {
  const open = view.charAt(openIdx);
  const close = open === "(" ? ")" : open === "[" ? "]" : open === "{" ? "}" : "";
  if (close === "") return -1;
  let depth = 0;
  for (let k = openIdx; k < view.length; k++) {
    const c = view.charAt(k);
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return k;
    }
  }
  return -1;
}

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
export function splitTopLevel(text: string, angle: boolean): Piece[] {
  const pieces: Piece[] = [];
  let depth = 0;
  let start = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text.charAt(k);
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (angle && c === "<") depth++;
    else if (angle && c === ">" && text.charAt(k - 1) !== "=") depth = Math.max(0, depth - 1);
    else if (c === "," && depth === 0) {
      pieces.push({ start, text: text.slice(start, k) });
      start = k + 1;
    }
  }
  const last = text.slice(start);
  if (last.trim() !== "") pieces.push({ start, text: last });
  return pieces;
}

/**
 * Whether a call argument is built at runtime. A plain string literal (or a list
 * of plain string literals) is static. Everything else, including f-strings,
 * template literals with `${}`, concatenation and identifiers, is dynamic.
 */
export function isDynamicArgument(argText: string): boolean {
  const t = argText.trim();
  if (t === "") return false;
  const lit = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')`;
  if (new RegExp(`^[rRbBuU]{0,2}${lit}$`).test(t)) return false;
  if (new RegExp(`^\\[\\s*(?:${lit}\\s*,?\\s*)*\\]$`).test(t)) return false;
  if (/^`(?:[^`\\$]|\\.|\$(?!\{))*`$/.test(t)) return false;
  if (/^[rRbBuU]{0,2}("""|''')[\s\S]*\1$/.test(t)) return false;
  return true;
}

/** Escape a string for use inside a RegExp. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether `name` appears as a whole identifier in `view`. */
export function referencesIdentifier(view: string, name: string): boolean {
  return new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`).test(view);
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function endOfLine(source: string, from: number): number {
  const idx = source.indexOf("\n", from);
  return idx === -1 ? source.length : idx;
}

function pushString(
  strings: StringToken[],
  source: string,
  start: number,
  end: number,
  prefix: string,
  quote: string,
  bodyStart: number,
  bodyEnd: number,
  ranges: Array<[number, number]>
): void {
  strings.push({
    start,
    end,
    prefix,
    quote,
    body: source.slice(bodyStart, Math.max(bodyStart, bodyEnd)),
    interpolated: ranges.length > 0,
  });
}

/** Skip a '...' or "..." literal. Returns the offset past the closing quote, or at the newline. */
function skipQuoted(src: string, i: number): number {
  const q = src.charAt(i);
  let k = i + 1;
  while (k < src.length) {
    const c = src.charAt(k);
    if (c === "\\") {
      k += 2;
      continue;
    }
    if (c === q) return k + 1;
    if (c === "\n") return k;
    k++;
  }
  return src.length;
}

/** Skip a template literal starting at the backtick at `i`. */
function skipTemplate(src: string, i: number): number {
  let k = i + 1;
  while (k < src.length) {
    const c = src.charAt(k);
    if (c === "\\") {
      k += 2;
      continue;
    }
    if (c === "`") return k + 1;
    if (c === "$" && src.charAt(k + 1) === "{") {
      k = skipBraceExpr(src, k + 2);
      continue;
    }
    k++;
  }
  return src.length;
}

/** Skip a `${ ... }` expression body. `k` is just past the `${`. Returns the offset past the `}`. */
function skipBraceExpr(src: string, k: number): number {
  let depth = 1;
  let p = k;
  while (p < src.length) {
    const c = src.charAt(p);
    if (c === "'" || c === '"') {
      p = skipQuoted(src, p);
      continue;
    }
    if (c === "`") {
      p = skipTemplate(src, p);
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return p + 1;
    }
    p++;
  }
  return src.length;
}

function templateExprRanges(src: string, from: number, to: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let k = from;
  while (k < to) {
    const c = src.charAt(k);
    if (c === "\\") {
      k += 2;
      continue;
    }
    if (c === "$" && src.charAt(k + 1) === "{") {
      const after = skipBraceExpr(src, k + 2);
      ranges.push([k + 2, Math.max(k + 2, Math.min(after - 1, to))]);
      k = after;
      continue;
    }
    k++;
  }
  return ranges;
}

function pythonFStringRanges(src: string, from: number, to: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let k = from;
  while (k < to) {
    const c = src.charAt(k);
    if (c === "\\") {
      k += 2;
      continue;
    }
    if (c === "{" && src.charAt(k + 1) === "{") {
      k += 2;
      continue;
    }
    if (c === "{") {
      let depth = 1;
      let p = k + 1;
      while (p < to && depth > 0) {
        const d = src.charAt(p);
        if (d === "{") depth++;
        else if (d === "}") depth--;
        p++;
      }
      ranges.push([k + 1, depth === 0 ? p - 1 : p]);
      k = p;
      continue;
    }
    k++;
  }
  return ranges;
}
