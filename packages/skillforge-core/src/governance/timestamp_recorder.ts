/**
 * Timestamp Recorder (Governance Module)
 *
 * Implements Task 2.10.1: Create timestamp recorder
 * - Record creation timestamp when a skill is synthesized
 * - Record modification timestamp when a skill is changed
 * - Record compilation timestamp when a skill is compiled
 *
 * Creation is recorded once per skill. Modification and compilation timestamps
 * are appended to a history in call order. Storage is pluggable through
 * {@link TimestampStore} and the clock is injectable for deterministic tests.
 *
 * A recording failure (store error, clock error) is logged and reported through
 * the returned {@link TimestampRecordResult}. It is never thrown, so governance
 * can not halt the pipeline (Requirement 14.6). An invalid `skillId` is a caller
 * bug and throws a validation error.
 *
 * @module governance/timestamp_recorder
 * @see Requirements 14.1, 14.2, 14.3, 14.6
 */
import { Logger, createValidationError } from "../utils/index.js";
// ============================================================================
// Types
// ============================================================================
/** Timestamp history of one skill. All timestamps are ISO 8601 strings. */
export interface SkillLineage {
  skillId: string;
  /** When the skill was synthesized, or `null` if no creation was recorded. */
  createdAt: string | null;
  /** Every modification, oldest first. */
  modifiedAt: string[];
  /** Every compilation, oldest first. */
  compiledAt: string[];
}
/** Kind of timestamp being recorded. */
export type TimestampKind = "created" | "modified" | "compiled";
/**
 * Storage backend for lineage records.
 * Implementations may throw on failure; the recorder catches and logs it.
 */
export interface TimestampStore {
  /** Return the stored lineage for a skill, or `undefined` if there is none. */
  get(skillId: string): SkillLineage | undefined;
  /** Store (replace) the lineage of a skill. */
  set(skillId: string, lineage: SkillLineage): void;
  /** Return every stored lineage in insertion order. */
  list(): SkillLineage[];
}
/** Outcome of a record call. */
export interface TimestampRecordResult {
  /** True when the store holds the requested information after the call. */
  ok: boolean;
  skillId: string;
  kind: TimestampKind;
  /**
   * The timestamp that was recorded. For a repeated `recordCreated` call this
   * is the original creation timestamp. Absent when recording failed.
   */
  timestamp?: string;
  /** True when `recordCreated` was a no-op because a creation already existed. */
  alreadyRecorded?: boolean;
  /** Failure description when `ok` is false. */
  error?: string;
}
/** Options for {@link TimestampRecorder}. */
export interface TimestampRecorderOptions {
  /** Storage backend. Defaults to an in-memory store. */
  store?: TimestampStore;
  /** Clock used for every timestamp. Defaults to `() => new Date()`. */
  clock?: () => Date;
  /** Logger for warnings and failures. Defaults to `Logger("TimestampRecorder")`. */
  logger?: Logger;
}
// ============================================================================
// In-memory store
// ============================================================================
function copyLineage(lineage: SkillLineage): SkillLineage {
  return {
    skillId: lineage.skillId,
    createdAt: lineage.createdAt,
    modifiedAt: [...lineage.modifiedAt],
    compiledAt: [...lineage.compiledAt],
  };
}
/** Default store. Keeps lineages in insertion order in process memory. */
export class InMemoryTimestampStore implements TimestampStore {
  private readonly lineages = new Map<string, SkillLineage>();
  get(skillId: string): SkillLineage | undefined {
    const found = this.lineages.get(skillId);
    return found === undefined ? undefined : copyLineage(found);
  }
  set(skillId: string, lineage: SkillLineage): void {
    this.lineages.set(skillId, copyLineage(lineage));
  }
  list(): SkillLineage[] {
    return [...this.lineages.values()].map(copyLineage);
  }
}
// ============================================================================
// Recorder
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
 * Records creation, modification and compilation timestamps per skill.
 *
 * @example
 * ```typescript
 * const recorder = new TimestampRecorder();
 * recorder.recordCreated("my-skill");
 * recorder.recordModified("my-skill");
 * recorder.recordCompiled("my-skill");
 * const { createdAt, modifiedAt, compiledAt } = recorder.getLineage("my-skill")!;
 * ```
 */
export class TimestampRecorder {
  private readonly store: TimestampStore;
  private readonly clock: () => Date;
  private readonly logger: Logger;
  constructor(options: TimestampRecorderOptions = {}) {
    this.store = options.store ?? new InMemoryTimestampStore();
    this.clock = options.clock ?? (() => new Date());
    this.logger = options.logger ?? new Logger("TimestampRecorder");
  }
  /**
   * Record when a skill was synthesized (Requirement 14.1).
   * Only the first call per skill records; later calls are a no-op that
   * returns the original timestamp with `alreadyRecorded: true` and log a warning.
   *
   * @throws if `skillId` is not a non-empty string
   */
  recordCreated(skillId: string): TimestampRecordResult {
    validateSkillId(skillId);
    try {
      const existing = this.store.get(skillId);
      if (existing?.createdAt != null) {
        this.logger.warn(
          `Creation already recorded for skill "${skillId}"; keeping the original timestamp`,
          { skillId, createdAt: existing.createdAt },
        );
        return {
          ok: true,
          skillId,
          kind: "created",
          timestamp: existing.createdAt,
          alreadyRecorded: true,
        };
      }
      const timestamp = this.now();
      const lineage = existing ?? emptyLineage(skillId);
      lineage.createdAt = timestamp;
      this.store.set(skillId, lineage);
      return { ok: true, skillId, kind: "created", timestamp };
    } catch (error) {
      return this.fail(skillId, "created", error);
    }
  }
  /** Record that a skill was changed (Requirement 14.2). Appends to the history. */
  recordModified(skillId: string): TimestampRecordResult {
    return this.append(skillId, "modified");
  }
  /** Record that a skill was compiled (Requirement 14.3). Appends to the history. */
  recordCompiled(skillId: string): TimestampRecordResult {
    return this.append(skillId, "compiled");
  }
  /**
   * Timestamp history of a skill, or `undefined` when nothing was recorded for it
   * (or the store could not be read; that failure is logged).
   * The returned object is a copy.
   *
   * @throws if `skillId` is not a non-empty string
   */
  getLineage(skillId: string): SkillLineage | undefined {
    validateSkillId(skillId);
    try {
      const found = this.store.get(skillId);
      return found === undefined ? undefined : copyLineage(found);
    } catch (error) {
      this.logger.error(`Failed to read lineage for skill "${skillId}"`, {
        skillId,
        error: errorMessageOf(error),
      });
      return undefined;
    }
  }
  /** Every recorded lineage. Returns an empty array if the store cannot be read (logged). */
  getAll(): SkillLineage[] {
    try {
      return this.store.list().map(copyLineage);
    } catch (error) {
      this.logger.error("Failed to list lineages", { error: errorMessageOf(error) });
      return [];
    }
  }
  private append(skillId: string, kind: "modified" | "compiled"): TimestampRecordResult {
    validateSkillId(skillId);
    try {
      const timestamp = this.now();
      const lineage = this.store.get(skillId) ?? emptyLineage(skillId);
      (kind === "modified" ? lineage.modifiedAt : lineage.compiledAt).push(timestamp);
      this.store.set(skillId, lineage);
      return { ok: true, skillId, kind, timestamp };
    } catch (error) {
      return this.fail(skillId, kind, error);
    }
  }
  /** Read the clock; throws if it fails or returns an invalid date. */
  private now(): string {
    return this.clock().toISOString();
  }
  private fail(skillId: string, kind: TimestampKind, error: unknown): TimestampRecordResult {
    const message = errorMessageOf(error);
    this.logger.error(`Failed to record ${kind} timestamp for skill "${skillId}"`, {
      skillId,
      kind,
      error: message,
    });
    return { ok: false, skillId, kind, error: message };
  }
}
function emptyLineage(skillId: string): SkillLineage {
  return { skillId, createdAt: null, modifiedAt: [], compiledAt: [] };
}
