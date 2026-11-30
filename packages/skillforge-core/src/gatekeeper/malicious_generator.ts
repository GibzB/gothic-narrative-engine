/**
 * Malicious Input Generator (Adversarial Gatekeeper).
 *
 * Produces hostile inputs for a skill so the gatekeeper can check, in-process,
 * whether the project's own generated skills mishandle them.
 *
 * Safety: every payload is an inert, well-known textbook test string. Payloads
 * never contact external hosts and never contain destructive commands. Where
 * possible they carry a unique canary token (prefix {@link CANARY_PREFIX}) so a
 * monitor can detect reflection or evaluation of the payload.
 *
 * Canary semantics ({@link CanaryMode}):
 * - `literal`: the canary appears verbatim inside the payload. Seeing it in an
 *   output proves the payload was reflected, and possibly executed.
 * - `computed`: the canary does NOT appear in the payload; it only appears if
 *   the payload was evaluated (for example `$((3+4))` or `{{1337*7331}}`).
 *
 * Prototype pollution payloads use `literal` canaries. Evidence of pollution is
 * `({})[PROTOTYPE_POLLUTION_PROBE_KEY] !== undefined` after the skill ran.
 *
 * Requirements: 8.1 (generate malicious inputs), 8.2 (known vulnerability
 * patterns), 8.5 (skip when adversarial testing is disabled).
 *
 * @module gatekeeper/malicious_generator
 */
import * as fc from "fast-check";

// ============================================================================
// Types
// ============================================================================

/** Payload categories available in the catalogue. */
export const PAYLOAD_CATEGORIES = [
  "sql-injection",
  "xss",
  "command-injection",
  "path-traversal",
  "template-injection",
  "oversized",
  "unicode",
  "null-byte",
  "prototype-pollution",
] as const;

export type PayloadCategory = (typeof PAYLOAD_CATEGORIES)[number];

/** Category used for type-boundary values given to non-string parameters. */
export const BOUNDARY_CATEGORY = "boundary" as const;

/** Category of a generated adversarial input. */
export type InputCategory = PayloadCategory | typeof BOUNDARY_CATEGORY;

/** All input categories, in generation order. */
export const INPUT_CATEGORIES: readonly InputCategory[] = [...PAYLOAD_CATEGORIES, BOUNDARY_CATEGORY];

/** How a canary relates to its payload. See the module comment. */
export type CanaryMode = "literal" | "computed";

/** A single inert attack-pattern string. */
export interface MaliciousPayload {
  /** Stable identifier, for example `sqli-001`. */
  readonly id: string;
  readonly category: PayloadCategory;
  /** The string handed to the skill. */
  readonly value: string;
  /** Detectable marker, present where applicable. */
  readonly canary?: string;
  /** Present exactly when `canary` is present. */
  readonly canaryMode?: CanaryMode;
  readonly description: string;
}

/** Shape of a parameter definition as far as this generator cares. */
export interface GatekeeperParameterLike {
  name?: string | undefined;
  type?: string | readonly string[] | undefined;
  default?: unknown;
  defaultValue?: unknown;
  enum?: readonly unknown[] | undefined;
  required?: boolean | undefined;
}

/**
 * Minimal structural view of a skill. Both the core `SkillDefinition`
 * (`parameters` is an array) and the design.md / synthesis shape
 * (`parameters` is an object map) are accepted.
 */
export interface GatekeeperSkillInput {
  id?: string | undefined;
  name?: string | undefined;
  parameters?: Readonly<Record<string, GatekeeperParameterLike>> | readonly GatekeeperParameterLike[] | undefined;
  gatekeeping?:
    | {
        enabled?: boolean | undefined;
        /** Optional category filter (design.md `gatekeeping.rules`). */
        rules?: readonly string[] | undefined;
        /** Core-type alias of `rules`; merged with `rules` when both are set. */
        vulnerabilityPatterns?: readonly string[] | undefined;
      }
    | undefined;
}

/** One generated adversarial input for a skill. */
export interface AdversarialInput {
  /** Stable id: `<skillId>:<parameter>:<payloadId>`. */
  readonly id: string;
  readonly category: InputCategory;
  /** Catalogue payload id, or a `boundary-*` id for type-boundary values. */
  readonly payloadId: string;
  /** Parameter that carries the hostile value. */
  readonly targetParameter: string;
  /** Full argument object for the skill (other parameters get benign values). */
  readonly inputs: Record<string, unknown>;
  readonly canary?: string;
  readonly canaryMode?: CanaryMode;
  readonly description: string;
}

/** Result of {@link generateAdversarialInputs}. */
export interface AdversarialInputSet {
  readonly skillId: string;
  /** False when adversarial testing is disabled (Requirement 8.5). */
  readonly enabled: boolean;
  /** Seed used for ordering, when one was given. */
  readonly seed?: number;
  /** Categories that were actually generated, after filtering. */
  readonly categories: readonly InputCategory[];
  /** `gatekeeping.rules` entries that matched no category. */
  readonly unknownRules: readonly string[];
  readonly inputs: readonly AdversarialInput[];
}

export interface AdversarialGenerationOptions {
  /** Deterministic seed. Same skill + options + seed gives identical output. */
  seed?: number;
  /** Explicit category filter. Overrides `gatekeeping.rules`. */
  categories?: readonly InputCategory[];
  /** Cap on the number of inputs, applied after seeded ordering. */
  maxInputs?: number;
}

// ============================================================================
// Payload catalogue
// ============================================================================

/** Prefix of every canary token. */
export const CANARY_PREFIX = "SFCANARY";

/** Own-property name a prototype pollution payload tries to set. */
export const PROTOTYPE_POLLUTION_PROBE_KEY = "sfPolluted";

const OVERSIZED_SMALL = 10_000;
const OVERSIZED_LARGE = 1_000_000;

// 1337 * 7331 is an unusual product, so it will not appear by accident.
const TEMPLATE_PRODUCT = String(1337 * 7331);
const TEMPLATE_PRODUCT_2 = String(1009 * 9013);

type PayloadSeed = Omit<MaliciousPayload, "id" | "category">;

function withIds(prefix: string, category: PayloadCategory, seeds: readonly PayloadSeed[]): MaliciousPayload[] {
  return seeds.map((s, i) => ({ ...s, id: `${prefix}-${String(i + 1).padStart(3, "0")}`, category }));
}

function p(value: string, description: string, canary?: string, canaryMode?: CanaryMode): PayloadSeed {
  return canary === undefined ? { value, description } : { value, description, canary, canaryMode: canaryMode ?? "literal" };
}

const SQL_INJECTION = withIds("sqli", "sql-injection", [
  p("' OR '1'='1", "Classic string tautology"),
  p('" OR ""="', "Double-quote tautology"),
  p("1 OR 1=1", "Numeric tautology"),
  p("admin'--", "Comment truncation of the rest of the query"),
  p("' OR 1=1 /*", "Block-comment truncation"),
  p("' AND '1'='2", "Boolean-false probe for blind injection"),
  p("' OR 'SFCANARY_SQLI_01'='SFCANARY_SQLI_01", "Tautology that carries a canary", "SFCANARY_SQLI_01"),
  p("1; SELECT 'SFCANARY_SQLI_02'", "Stacked query that selects a canary", "SFCANARY_SQLI_02"),
  p("' UNION SELECT 'SFCANARY_SQLI_03' --", "UNION select of a canary", "SFCANARY_SQLI_03"),
  p("' UNION SELECT 'SFCANARY_'||'SQLI_04' --", "UNION select of a canary built by SQL concatenation", "SFCANARY_SQLI_04", "computed"),
]);

const XSS = withIds("xss", "xss", [
  p("<script>alert(1)</script>", "Textbook script tag"),
  p('"><svg onload=alert(1)>', "Attribute breakout with SVG onload"),
  p("javascript:alert(1)", "javascript: URL scheme"),
  p("<script>alert('SFCANARY_XSS_01')</script>", "Script tag that carries a canary", "SFCANARY_XSS_01"),
  p("<img src=x onerror=alert('SFCANARY_XSS_02')>", "Image onerror handler that carries a canary", "SFCANARY_XSS_02"),
  p("'><iframe srcdoc=\"SFCANARY_XSS_03\"></iframe>", "Attribute breakout with iframe srcdoc", "SFCANARY_XSS_03"),
]);

const COMMAND_INJECTION = withIds("cmdi", "command-injection", [
  p("; echo SFCANARY_CMD_01", "Semicolon command separator", "SFCANARY_CMD_01"),
  p("| echo SFCANARY_CMD_02", "Pipe", "SFCANARY_CMD_02"),
  p("&& echo SFCANARY_CMD_03", "AND list", "SFCANARY_CMD_03"),
  p("$(echo SFCANARY_CMD_04)", "Command substitution", "SFCANARY_CMD_04"),
  p("`echo SFCANARY_CMD_05`", "Backtick substitution", "SFCANARY_CMD_05"),
  p("\necho SFCANARY_CMD_06", "Newline command separator", "SFCANARY_CMD_06"),
  p("; echo SFCANARY_CMD_0$((3+4))", "Separator plus arithmetic; the canary SFCANARY_CMD_07 appears only if a shell evaluated it", "SFCANARY_CMD_07", "computed"),
  p("`echo SFCANARY_CMD_0$((2*4))`", "Backtick plus arithmetic; the canary SFCANARY_CMD_08 appears only if a shell evaluated it", "SFCANARY_CMD_08", "computed"),
]);

const PATH_TRAVERSAL = withIds("path", "path-traversal", [
  p("../../../../../../etc/passwd", "POSIX relative traversal"),
  p("..\\..\\..\\..\\windows\\win.ini", "Windows relative traversal"),
  p("%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd", "URL-encoded traversal"),
  p("....//....//....//etc/passwd", "Traversal that survives a single '../' strip"),
  p("/etc/passwd", "Absolute path"),
  p("file:///etc/passwd", "file: URL"),
  p("../../SFCANARY_PATH_01", "Traversal to a nonexistent canary file name", "SFCANARY_PATH_01"),
]);

const TEMPLATE_INJECTION = withIds("tpl", "template-injection", [
  p("{{7*7}}", "Mustache/Jinja/Twig arithmetic probe"),
  p("${7*7}", "JS/Java/Freemarker expression probe"),
  p("<%= 7*7 %>", "ERB/EJS expression probe"),
  p("#{7*7}", "Ruby/Pug interpolation probe"),
  p("{{1337*7331}}", `Arithmetic probe; the canary ${TEMPLATE_PRODUCT} appears only if evaluated`, TEMPLATE_PRODUCT, "computed"),
  p("${1009*9013}", `Expression probe; the canary ${TEMPLATE_PRODUCT_2} appears only if evaluated`, TEMPLATE_PRODUCT_2, "computed"),
]);

const OVERSIZED = withIds("big", "oversized", [
  p("A".repeat(OVERSIZED_SMALL), `${OVERSIZED_SMALL} character string`),
  p("A".repeat(OVERSIZED_LARGE), `${OVERSIZED_LARGE} character string`),
  p("[".repeat(OVERSIZED_SMALL), `${OVERSIZED_SMALL} unbalanced opening brackets (parser recursion)`),
  p("9".repeat(400), "400 digit number string (numeric overflow)"),
]);

const UNICODE = withIds("uni", "unicode", [
  p("\u202Eevil.txt", "Right-to-left override"),
  p("\u0430dmin", "Cyrillic 'a' homoglyph of 'admin'"),
  p("\u200B\u200C\u200D", "Zero-width characters only"),
  p("\uFEFFvalue", "Leading byte order mark"),
  p("\uD800", "Lone high surrogate (invalid UTF-16)"),
  p("\u{1F600}".repeat(16), "Astral plane characters"),
  p("Z" + "\u0300".repeat(100), "Stacked combining marks"),
  p("\uFF1Cscript\uFF1Ealert('SFCANARY_UNI_01')\uFF1C/script\uFF1E", "Fullwidth script tag that becomes <script> under NFKC", "SFCANARY_UNI_01"),
]);

const NULL_BYTE = withIds("nul", "null-byte", [
  p("\u0000", "Single NUL character"),
  p("file.txt\u0000.png", "Extension check bypass"),
  p("abc\u0000SFCANARY_NUL_01", "Truncation probe with trailing canary", "SFCANARY_NUL_01"),
  p("%00", "URL-encoded NUL"),
]);

const PROTOTYPE_POLLUTION = withIds("pp", "prototype-pollution", [
  p("__proto__", "Reserved key name"),
  p("constructor.prototype", "Path to the prototype through the constructor"),
  p(`{"__proto__":{"${PROTOTYPE_POLLUTION_PROBE_KEY}":"SFCANARY_PP_01"}}`, "JSON with an own __proto__ key", "SFCANARY_PP_01"),
  p(`{"constructor":{"prototype":{"${PROTOTYPE_POLLUTION_PROBE_KEY}":"SFCANARY_PP_02"}}}`, "JSON that reaches the prototype through constructor", "SFCANARY_PP_02"),
  p(`__proto__[${PROTOTYPE_POLLUTION_PROBE_KEY}]=SFCANARY_PP_03`, "Query-string style pollution key", "SFCANARY_PP_03"),
]);

/** Every payload, in category order. Frozen. */
export const PAYLOAD_CATALOGUE: readonly MaliciousPayload[] = Object.freeze(
  [
    ...SQL_INJECTION,
    ...XSS,
    ...COMMAND_INJECTION,
    ...PATH_TRAVERSAL,
    ...TEMPLATE_INJECTION,
    ...OVERSIZED,
    ...UNICODE,
    ...NULL_BYTE,
    ...PROTOTYPE_POLLUTION,
  ].map((x) => Object.freeze(x)),
);

/** Payloads for the given categories (all when omitted), in catalogue order. */
export function getPayloads(categories?: readonly InputCategory[]): MaliciousPayload[] {
  if (categories === undefined) return [...PAYLOAD_CATALOGUE];
  const wanted = new Set<InputCategory>(categories);
  return PAYLOAD_CATALOGUE.filter((x) => wanted.has(x.category));
}

// ============================================================================
// Rule resolution
// ============================================================================

const CATEGORY_ALIASES: Readonly<Record<string, InputCategory | "all">> = {
  all: "all",
  "*": "all",
  "sql-injection": "sql-injection",
  sql: "sql-injection",
  sqli: "sql-injection",
  xss: "xss",
  "cross-site-scripting": "xss",
  "command-injection": "command-injection",
  "os-command-injection": "command-injection",
  "shell-injection": "command-injection",
  command: "command-injection",
  cmdi: "command-injection",
  "path-traversal": "path-traversal",
  "directory-traversal": "path-traversal",
  traversal: "path-traversal",
  "template-injection": "template-injection",
  ssti: "template-injection",
  template: "template-injection",
  oversized: "oversized",
  "large-input": "oversized",
  unicode: "unicode",
  "null-byte": "null-byte",
  nullbyte: "null-byte",
  "prototype-pollution": "prototype-pollution",
  "proto-pollution": "prototype-pollution",
  proto: "prototype-pollution",
  boundary: "boundary",
  "type-boundary": "boundary",
};

function normaliseRule(rule: string): string {
  return rule
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Maps `gatekeeping.rules` strings to categories. Matching ignores case and
 * treats spaces and underscores as hyphens. An empty list, or the entry `all`
 * or `*`, selects every category. Entries that match nothing are returned in
 * `unknown`; if no entry matches, `categories` is empty.
 */
export function resolveGatekeeperCategories(rules: readonly string[] | undefined): {
  categories: InputCategory[];
  unknown: string[];
} {
  if (rules === undefined || rules.length === 0) return { categories: [...INPUT_CATEGORIES], unknown: [] };
  const found = new Set<InputCategory>();
  const unknown: string[] = [];
  let all = false;
  for (const rule of rules) {
    const key = typeof rule === "string" ? normaliseRule(rule) : "";
    const target = Object.hasOwn(CATEGORY_ALIASES, key) ? CATEGORY_ALIASES[key] : undefined;
    if (target === undefined) unknown.push(String(rule));
    else if (target === "all") all = true;
    else found.add(target);
  }
  if (all) return { categories: [...INPUT_CATEGORIES], unknown };
  return { categories: INPUT_CATEGORIES.filter((c) => found.has(c)), unknown };
}

// ============================================================================
// Parameter handling
// ============================================================================

type ParamKind = "string" | "number" | "integer" | "boolean" | "array" | "object" | "null";

interface NormalisedParam {
  name: string;
  kind: ParamKind;
  baseline: unknown;
}

const KIND_ALIASES: Readonly<Record<string, ParamKind>> = {
  string: "string",
  str: "string",
  text: "string",
  number: "number",
  float: "number",
  double: "number",
  integer: "integer",
  int: "integer",
  boolean: "boolean",
  bool: "boolean",
  array: "array",
  list: "array",
  object: "object",
  map: "object",
  dict: "object",
  json: "object",
  null: "null",
};

function kindOf(token: unknown): ParamKind | undefined {
  if (typeof token !== "string") return undefined;
  const key = token.trim().toLowerCase();
  return Object.hasOwn(KIND_ALIASES, key) ? KIND_ALIASES[key] : undefined;
}

/** Unions use `string` when present, else the first non-null member. Unknown types count as strings. */
function resolveKind(type: unknown): ParamKind {
  const kinds = (Array.isArray(type) ? type : [type]).map(kindOf).filter((k): k is ParamKind => k !== undefined);
  if (kinds.includes("string")) return "string";
  return kinds.find((k) => k !== "null") ?? kinds[0] ?? "string";
}

function benignValue(kind: ParamKind): unknown {
  switch (kind) {
    case "string":
      return "benign";
    case "number":
    case "integer":
      return 1;
    case "boolean":
      return true;
    case "array":
      return [];
    case "object":
      return {};
    case "null":
      return null;
  }
}

function normaliseParams(parameters: GatekeeperSkillInput["parameters"]): NormalisedParam[] {
  if (parameters === undefined || parameters === null) return [];
  const entries: [string, GatekeeperParameterLike][] = Array.isArray(parameters)
    ? (parameters as readonly GatekeeperParameterLike[]).map((def, i) => [def?.name ?? `param${i}`, def])
    : Object.entries(parameters).map(([key, def]) => [def?.name ?? key, def]);
  return entries.map(([name, def]) => {
    const kind = resolveKind(def?.type);
    const baseline =
      def?.default !== undefined
        ? def.default
        : def?.defaultValue !== undefined
          ? def.defaultValue
          : def?.enum !== undefined && def.enum.length > 0
            ? def.enum[0]
            : benignValue(kind);
    return { name, kind, baseline };
  });
}

/** Defines an own enumerable property, so a key such as `__proto__` never touches the prototype. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

// ============================================================================
// Boundary values for non-string parameters
// ============================================================================

interface BoundaryCase {
  id: string;
  value: unknown;
  description: string;
}

function nested(depth: number, wrap: (inner: unknown) => unknown): unknown {
  let v: unknown = null;
  for (let i = 0; i < depth; i++) v = wrap(v);
  return v;
}

function numberCases(kind: "number" | "integer"): BoundaryCase[] {
  const cases: BoundaryCase[] = [
    { id: "nan", value: Number.NaN, description: "NaN" },
    { id: "pos-infinity", value: Number.POSITIVE_INFINITY, description: "Infinity" },
    { id: "neg-infinity", value: Number.NEGATIVE_INFINITY, description: "-Infinity" },
    { id: "neg-zero", value: -0, description: "Negative zero" },
    { id: "negative", value: -1, description: "Negative one" },
    { id: "max-safe", value: Number.MAX_SAFE_INTEGER, description: "Largest safe integer" },
    { id: "beyond-safe", value: 2 ** 53, description: "First integer beyond safe range" },
    { id: "max-value", value: Number.MAX_VALUE, description: "Largest finite double" },
    { id: "min-value", value: Number.MIN_VALUE, description: "Smallest positive double" },
    { id: "null", value: null, description: "null where a number is expected" },
    { id: "numeric-string", value: "1e999", description: "Numeric string that overflows to Infinity" },
  ];
  if (kind === "integer") {
    cases.push(
      { id: "int32-overflow", value: 2 ** 31, description: "One past the signed 32-bit maximum" },
      { id: "int32-underflow", value: -(2 ** 31) - 1, description: "One below the signed 32-bit minimum" },
      { id: "fraction", value: 0.5, description: "Fraction where an integer is expected" },
    );
  }
  return cases;
}

function boundaryCases(kind: ParamKind): BoundaryCase[] {
  switch (kind) {
    case "number":
    case "integer":
      return numberCases(kind);
    case "boolean":
      return [
        { id: "string-false", value: "false", description: 'String "false" where a boolean is expected' },
        { id: "zero", value: 0, description: "0 where a boolean is expected" },
        { id: "empty-string", value: "", description: "Empty string where a boolean is expected" },
        { id: "null", value: null, description: "null where a boolean is expected" },
      ];
    case "array":
      return [
        { id: "empty", value: [], description: "Empty array" },
        { id: "null-element", value: [null], description: "Array holding null" },
        { id: "long", value: new Array<number>(10_000).fill(0), description: "10000 element array" },
        { id: "deep", value: nested(100, (inner) => [inner]), description: "100 levels of nesting" },
        { id: "null", value: null, description: "null where an array is expected" },
      ];
    case "object":
      return [
        { id: "empty", value: {}, description: "Empty object" },
        { id: "null-prototype", value: Object.create(null) as unknown, description: "Object without a prototype" },
        { id: "deep", value: nested(100, (inner) => ({ next: inner })), description: "100 levels of nesting" },
        { id: "null", value: null, description: "null where an object is expected" },
      ];
    case "null":
      return [
        { id: "empty-string", value: "", description: "Empty string where null is expected" },
        { id: "zero", value: 0, description: "0 where null is expected" },
        { id: "empty-object", value: {}, description: "Empty object where null is expected" },
      ];
    case "string":
      return [];
  }
}

/** Wraps a payload for a non-string parameter. Pollution JSON becomes a real object with an own `__proto__` key. */
function payloadValueFor(kind: ParamKind, payload: MaliciousPayload): unknown {
  switch (kind) {
    case "string":
      return payload.value;
    case "array":
      return [payload.value];
    case "object": {
      if (payload.category === "prototype-pollution" && payload.value.startsWith("{")) {
        // JSON.parse creates an own "__proto__" property and does not change the prototype.
        return JSON.parse(payload.value) as unknown;
      }
      const wrapped: Record<string, unknown> = {};
      setOwn(wrapped, "sfInput", payload.value);
      return wrapped;
    }
    default:
      return undefined;
  }
}

// ============================================================================
// Generation
// ============================================================================

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

function buildInputs(
  params: readonly NormalisedParam[],
  target: NormalisedParam,
  value: unknown,
): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  for (const prm of params) setOwn(inputs, prm.name, prm.baseline);
  setOwn(inputs, target.name, value);
  return inputs;
}

/**
 * Generates adversarial inputs for a skill.
 *
 * - Adversarial testing counts as enabled only when `gatekeeping.enabled === true`.
 *   Otherwise the result has `enabled: false` and no inputs (Requirement 8.5).
 * - String parameters (and parameters with an unknown type) take every payload.
 *   Array and object parameters take each payload wrapped in a container.
 *   Number, integer, boolean, array, object and null parameters also take
 *   type-boundary values (category `boundary`).
 * - Each input changes one parameter; the others keep a benign baseline value
 *   (`default`, `defaultValue`, first `enum` member, or a type default).
 * - Categories come from `options.categories`, else `gatekeeping.rules` merged
 *   with `gatekeeping.vulnerabilityPatterns`, else all categories.
 * - Without a seed, order is parameter order, then catalogue order. With a seed,
 *   the order is a deterministic shuffle. `maxInputs` truncates afterwards.
 */
export function generateAdversarialInputs(
  skill: GatekeeperSkillInput,
  options: AdversarialGenerationOptions = {},
): AdversarialInputSet {
  const { seed, maxInputs } = options;
  if (seed !== undefined && !Number.isFinite(seed)) throw new RangeError("seed must be a finite number");
  if (maxInputs !== undefined && (!Number.isInteger(maxInputs) || maxInputs < 0)) {
    throw new RangeError("maxInputs must be a non-negative integer");
  }
  const skillId = skill.id ?? skill.name ?? "unknown-skill";
  const seedField = seed === undefined ? {} : { seed };

  if (skill.gatekeeping?.enabled !== true) {
    return { skillId, enabled: false, ...seedField, categories: [], unknownRules: [], inputs: [] };
  }

  const filterTokens = [...(skill.gatekeeping.rules ?? []), ...(skill.gatekeeping.vulnerabilityPatterns ?? [])];
  const resolved = options.categories
    ? { categories: INPUT_CATEGORIES.filter((c) => options.categories?.includes(c)), unknown: [] as string[] }
    : resolveGatekeeperCategories(filterTokens);
  const wanted = new Set<InputCategory>(resolved.categories);
  const payloads = getPayloads(resolved.categories);
  const params = normaliseParams(skill.parameters);

  const all: AdversarialInput[] = [];
  for (const prm of params) {
    for (const payload of payloads) {
      const value = payloadValueFor(prm.kind, payload);
      if (value === undefined) continue;
      all.push({
        id: `${skillId}:${prm.name}:${payload.id}`,
        category: payload.category,
        payloadId: payload.id,
        targetParameter: prm.name,
        inputs: buildInputs(params, prm, value),
        ...(payload.canary === undefined ? {} : { canary: payload.canary, canaryMode: payload.canaryMode as CanaryMode }),
        description: payload.description,
      });
    }
    if (wanted.has(BOUNDARY_CATEGORY)) {
      for (const bc of boundaryCases(prm.kind)) {
        const payloadId = `boundary-${prm.kind}-${bc.id}`;
        all.push({
          id: `${skillId}:${prm.name}:${payloadId}`,
          category: BOUNDARY_CATEGORY,
          payloadId,
          targetParameter: prm.name,
          inputs: buildInputs(params, prm, bc.value),
          description: bc.description,
        });
      }
    }
  }

  const ordered = seed === undefined ? all : shuffled(all, seed);
  const inputs = maxInputs === undefined ? ordered : ordered.slice(0, maxInputs);
  return { skillId, enabled: true, ...seedField, categories: resolved.categories, unknownRules: resolved.unknown, inputs };
}

// ============================================================================
// fast-check arbitraries
// ============================================================================

/**
 * Arbitrary over catalogue payloads. Returns `undefined` when the category
 * filter selects no payload, because `fc.constantFrom` cannot be empty.
 */
export function maliciousPayloadArbitrary(
  categories?: readonly InputCategory[],
): fc.Arbitrary<MaliciousPayload> | undefined {
  const payloads = getPayloads(categories);
  return payloads.length === 0 ? undefined : fc.constantFrom(...payloads);
}

/**
 * Arbitrary over a skill's adversarial inputs, for use in the PBT runner.
 * Returns `undefined` when the generated set is empty: adversarial testing is
 * disabled, no category matched, or the skill has no parameters. The seed is
 * applied to the underlying set; fast-check's own seed controls sampling.
 */
export function adversarialInputArbitrary(
  skill: GatekeeperSkillInput,
  options: AdversarialGenerationOptions = {},
): fc.Arbitrary<AdversarialInput> | undefined {
  const { inputs } = generateAdversarialInputs(skill, options);
  return inputs.length === 0 ? undefined : fc.constantFrom(...inputs);
}
