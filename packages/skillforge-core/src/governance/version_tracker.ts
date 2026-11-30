/**
 * Version Tracker (Governance Module)
 *
 * Implements Task 2.10.2: Create version tracker
 * - Track version history when version control is enabled
 * - Generate a version snapshot for each skill state
 *
 * Every skill has its own history. A snapshot stores a deep, frozen copy of the
 * skill state, a version number (1, 2, 3, ... per skill), an ISO timestamp and a
 * SHA-256 content hash over a key-sorted JSON form of the state. Snapshotting a
 * state identical to the latest one does not create a new version.
 *
 * Skill states must be JSON-compatible: plain objects, arrays, strings, finite
 * numbers, booleans, `null`, and `Date` (stored as an ISO string). Object
 * properties set to `undefined` are ignored, as in JSON. Functions, symbols,
 * bigints, `NaN`/`Infinity`, `Map`/`Set`, class instances and cyclic structures
 * are rejected, and the snapshot call reports that as a failure.
 *
 * Storage is pluggable through {@link VersionStore} and the clock is injectable.
 * A recording failure (store error, clock error, unsupported state) is logged
 * and reported through the returned {@link VersionSnapshotResult}. It is never
 * thrown, so governance can not halt the pipeline (Requirement 14.6). An invalid
 * `skillId` is a caller bug and throws a validation error.
 *
 * @module governance/version_tracker
 * @see Requirements 14.4, 14.6
 */
import { createHash } from "node:crypto";
import { Logger, createValidationError } from "../utils/index.js";
// ============================================================================
// Types
// ============================================================================
/** One immutable version of a skill. */
export interface VersionSnapshot {
  readonly skillId: string;
  /** Version number, starting at 1 and increasing by 1 per skill. */
  readonly version: number;
  /** When the snapshot was taken (ISO 8601). */
  readonly timestamp: string;
  /** SHA-256 (hex) of the key-sorted JSON form of {@link VersionSnapshot.state}. */
  readonly hash: string;
  /** Deep, frozen copy of the skill state. */
  readonly state: unknown;
  /** Why the snapshot was taken, if given. */
  readonly reason?: string;
  /** Who or what took the snapshot, if given. */
  readonly author?: string;
}
/**
 * Storage backend for snapshots.
 * Implementations may throw on failure; the tracker catches and logs it.
 */
export interface VersionStore {
  /** Every snapshot of a skill, oldest first. Empty when there are none. */
  list(skillId: string): readonly VersionSnapshot[];
  /** Append a snapshot to the history of a skill. */
  append(skillId: string, snapshot: VersionSnapshot): void;
}
/** Optional metadata of a snapshot. */
export interface VersionSnapshotOptions {
  reason?: string;
  author?: string;
}
/** Outcome of {@link VersionTracker.snapshot}. */
export interface VersionSnapshotResult {
  /** True when the history holds the requested state after the call (or tracking is disabled). */
  ok: boolean;
  skillId: string;
  /** Version that holds the state. Absent when skipped or failed. */
  version?: number;
  /** The snapshot that was created. Absent when skipped, unchanged or failed. */
  snapshot?: VersionSnapshot;
  /** True when version control is disabled and nothing was recorded. */
  skipped?: boolean;
  /** True when the state equals the latest version, so no new version was created. */
  unchanged?: boolean;
  /** Failure description when `ok` is false. */
  error?: string;
}
/** One difference between two skill states. */
export interface SkillStateChange {
  /**
   * Location of the change, e.g. `parameters[0].type` or `["odd key"].x`.
   * An empty string means the root value.
   */
  path: string;
  kind: "added" | "removed" | "changed";
  /** Value in the first state. Absent for `added`. */
  before?: unknown;
  /** Value in the second state. Absent for `removed`. */
  after?: unknown;
}
/** Options for {@link VersionTracker}. */
export interface VersionTrackerOptions {
  /** Whether version control is enabled. Defaults to `true`. */
  enabled?: boolean;
  /** Storage backend. Defaults to an in-memory store. */
  store?: VersionStore;
  /** Clock used for every timestamp. Defaults to `() => new Date()`. */
  clock?: () => Date;
  /** Logger for warnings and failures. Defaults to `Logger("VersionTracker")`. */
  logger?: Logger;
}
// ============================================================================
// Canonical form, hashing, cloning
// ============================================================================
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
/**
 * Convert a value to its JSON-compatible form, rejecting anything that JSON can
 * not represent faithfully. Throws a descriptive error on the first problem.
 */
function toJson(value: unknown, path: string, ancestors: Set<object>): Json {
  const where = path === "" ? "state" : `state${path}`;
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`${where} is not a finite number`);
    }
    return value;
  }
  if (typeof value !== "object") {
    throw new Error(`${where} has an unsupported type: ${typeof value}`);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error(`${where} is an invalid Date`);
    }
    return value.toISOString();
  }
  if (ancestors.has(value)) {
    throw new Error(`${where} contains a circular reference`);
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item, index) =>
        // `undefined` in an array has no JSON form, so it is rejected rather than turned into null.
        toJson(item, `${path}[${index}]`, ancestors),
      );
    }
    if (!isPlainObject(value)) {
      const name = (value as { constructor?: { name?: string } }).constructor?.name ?? "object";
      throw new Error(`${where} has an unsupported object type: ${name}`);
    }
    const result: { [key: string]: Json } = {};
    for (const key of Object.keys(value).sort()) {
      const child = (value as Record<string, unknown>)[key];
      if (child === undefined) continue;
      Object.defineProperty(result, key, {
        value: toJson(child, `${path}${formatKey(key)}`, ancestors),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}
/** JSON text with sorted object keys, so equal states give equal text. */
function canonicalize(json: Json): string {
  return JSON.stringify(json);
}
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
function formatKey(key: string): string {
  return IDENTIFIER.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}
// ============================================================================
// Diff
// ============================================================================
function kindOf(value: unknown): "array" | "object" | "primitive" {
  if (Array.isArray(value)) return "array";
  return typeof value === "object" && value !== null ? "object" : "primitive";
}
function joinKey(path: string, key: string): string {
  const formatted = formatKey(key);
  // A leading "." at the root would read oddly, so drop it there.
  return path === "" ? formatted.replace(/^\./, "") : `${path}${formatted}`;
}
function collectChanges(before: unknown, after: unknown, path: string, out: SkillStateChange[]): void {
  const kindBefore = kindOf(before);
  if (kindBefore !== kindOf(after) || kindBefore === "primitive") {
    if (!Object.is(before, after)) out.push({ path, kind: "changed", before, after });
    return;
  }
  if (kindBefore === "array") {
    const a = before as unknown[];
    const b = after as unknown[];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const childPath = `${path}[${i}]`;
      if (i >= a.length) out.push({ path: childPath, kind: "added", after: b[i] });
      else if (i >= b.length) out.push({ path: childPath, kind: "removed", before: a[i] });
      else collectChanges(a[i], b[i], childPath, out);
    }
    return;
  }
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const key of keys) {
    const childPath = joinKey(path, key);
    const inA = Object.prototype.hasOwnProperty.call(a, key);
    const inB = Object.prototype.hasOwnProperty.call(b, key);
    if (!inA) out.push({ path: childPath, kind: "added", after: b[key] });
    else if (!inB) out.push({ path: childPath, kind: "removed", before: a[key] });
    else collectChanges(a[key], b[key], childPath, out);
  }
}
/**
 * Deep diff of two JSON-compatible skill states.
 *
 * Objects are compared by key, arrays by index. A value whose type changed
 * (for example object to array) is reported once as `changed` at its own path.
 * Results are ordered by path within each object (keys sorted) and by index
 * within each array.
 */
export function diffSkillStates(before: unknown, after: unknown): SkillStateChange[] {
  const changes: SkillStateChange[] = [];
  collectChanges(before, after, "", changes);
  return changes;
}
// ============================================================================
// In-memory store
// ============================================================================
/** Default store. Keeps histories in process memory. */
export class InMemoryVersionStore implements VersionStore {
  private readonly histories = new Map<string, VersionSnapshot[]>();
  list(skillId: string): readonly VersionSnapshot[] {
    return [...(this.histories.get(skillId) ?? [])];
  }
  append(skillId: string, snapshot: VersionSnapshot): void {
    const history = this.histories.get(skillId);
    if (history === undefined) this.histories.set(skillId, [snapshot]);
    else history.push(snapshot);
  }
}
// ============================================================================
// Tracker
// ============================================================================
function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
function validateSkillId(skillId: unknown): asserts skillId is string {
  if (typeof skillId !== "string" || skillId.trim().length === 0) {
    const shown = typeof skillId === "string" ? JSON.stringify(skillId) : typeof skillId;
    throw createValidationError(
      `skillId must be a non-empty string, got ${shown}`,
      "skillId",
    );
  }
}
/**
 * Tracks the version history of skills.
 *
 * @example
 * ```typescript
 * const tracker = new VersionTracker();
 * tracker.snapshot("my-skill", { name: "A" }, { reason: "created", author: "alice" }); // version 1
 * tracker.snapshot("my-skill", { name: "A" });                                         // unchanged
 * tracker.snapshot("my-skill", { name: "B" });                                         // version 2
 * tracker.diff("my-skill", 1, 2); // [{ path: "name", kind: "changed", before: "A", after: "B" }]
 * ```
 */
export class VersionTracker {
  private readonly enabled: boolean;
  private readonly store: VersionStore;
  private readonly clock: () => Date;
  private readonly logger: Logger;
  constructor(options: VersionTrackerOptions = {}) {
    this.enabled = options.enabled ?? true;
    this.store = options.store ?? new InMemoryVersionStore();
    this.clock = options.clock ?? (() => new Date());
    this.logger = options.logger ?? new Logger("VersionTracker");
  }
  /** Whether version control is enabled. */
  isEnabled(): boolean {
    return this.enabled;
  }
  /**
   * Record the current state of a skill as a new version (Requirement 14.4).
   *
   * - Disabled: nothing is recorded; returns `{ ok: true, skipped: true }`.
   * - Same state as the latest version: nothing is recorded; returns
   *   `{ ok: true, unchanged: true, version }` with the latest version.
   * - Otherwise: stores a snapshot with the next version number.
   * - Any failure is logged and returned as `ok: false`.
   *
   * @throws if `skillId` is not a non-empty string
   */
  snapshot(skillId: string, skillState: unknown, options: VersionSnapshotOptions = {}): VersionSnapshotResult {
    validateSkillId(skillId);
    if (!this.enabled) {
      return { ok: true, skillId, skipped: true };
    }
    try {
      const json = toJson(skillState, "", new Set());
      const canonical = canonicalize(json);
      const hash = sha256(canonical);
      const history = this.store.list(skillId);
      const latest = history[history.length - 1];
      if (latest !== undefined && latest.hash === hash) {
        return { ok: true, skillId, unchanged: true, version: latest.version };
      }
      const snapshot: VersionSnapshot = deepFreeze({
        skillId,
        version: latest === undefined ? 1 : latest.version + 1,
        timestamp: this.clock().toISOString(),
        hash,
        // Re-parse so the stored state shares nothing with the caller's object.
        state: JSON.parse(canonical) as unknown,
        ...(options.reason !== undefined ? { reason: options.reason } : {}),
        ...(options.author !== undefined ? { author: options.author } : {}),
      });
      this.store.append(skillId, snapshot);
      return { ok: true, skillId, version: snapshot.version, snapshot };
    } catch (error) {
      const message = errorMessageOf(error);
      this.logger.error(`Failed to record version snapshot for skill "${skillId}"`, {
        skillId,
        error: message,
      });
      return { ok: false, skillId, error: message };
    }
  }
  /**
   * Every snapshot of a skill, oldest first. Empty when there are none, version
   * control is disabled, or the store could not be read (that failure is logged).
   *
   * @throws if `skillId` is not a non-empty string
   */
  getHistory(skillId: string): VersionSnapshot[] {
    validateSkillId(skillId);
    try {
      return [...this.store.list(skillId)];
    } catch (error) {
      this.logger.error(`Failed to read version history for skill "${skillId}"`, {
        skillId,
        error: errorMessageOf(error),
      });
      return [];
    }
  }
  /**
   * One snapshot of a skill, or `undefined` if that version does not exist.
   *
   * @throws if `skillId` is not a non-empty string
   */
  getVersion(skillId: string, version: number): VersionSnapshot | undefined {
    return this.getHistory(skillId).find((s) => s.version === version);
  }
  /**
   * The newest snapshot of a skill, or `undefined` if it has none.
   *
   * @throws if `skillId` is not a non-empty string
   */
  getLatest(skillId: string): VersionSnapshot | undefined {
    const history = this.getHistory(skillId);
    return history[history.length - 1];
  }
  /**
   * Differences between two versions of a skill, from version `a` to version `b`.
   * Returns an empty array when the states are equal, and `undefined` (with a
   * warning) when either version does not exist.
   *
   * @throws if `skillId` is not a non-empty string
   */
  diff(skillId: string, a: number, b: number): SkillStateChange[] | undefined {
    const history = this.getHistory(skillId);
    const from = history.find((s) => s.version === a);
    const to = history.find((s) => s.version === b);
    if (from === undefined || to === undefined) {
      this.logger.warn(`Cannot diff skill "${skillId}": version ${from === undefined ? a : b} does not exist`, {
        skillId,
        a,
        b,
      });
      return undefined;
    }
    return diffSkillStates(from.state, to.state);
  }
}
