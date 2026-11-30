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
import { Logger } from "../utils/index.js";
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
/** Default store. Keeps lineages in insertion order in process memory. */
export declare class InMemoryTimestampStore implements TimestampStore {
    private readonly lineages;
    get(skillId: string): SkillLineage | undefined;
    set(skillId: string, lineage: SkillLineage): void;
    list(): SkillLineage[];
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
export declare class TimestampRecorder {
    private readonly store;
    private readonly clock;
    private readonly logger;
    constructor(options?: TimestampRecorderOptions);
    /**
     * Record when a skill was synthesized (Requirement 14.1).
     * Only the first call per skill records; later calls are a no-op that
     * returns the original timestamp with `alreadyRecorded: true` and log a warning.
     *
     * @throws if `skillId` is not a non-empty string
     */
    recordCreated(skillId: string): TimestampRecordResult;
    /** Record that a skill was changed (Requirement 14.2). Appends to the history. */
    recordModified(skillId: string): TimestampRecordResult;
    /** Record that a skill was compiled (Requirement 14.3). Appends to the history. */
    recordCompiled(skillId: string): TimestampRecordResult;
    /**
     * Timestamp history of a skill, or `undefined` when nothing was recorded for it
     * (or the store could not be read; that failure is logged).
     * The returned object is a copy.
     *
     * @throws if `skillId` is not a non-empty string
     */
    getLineage(skillId: string): SkillLineage | undefined;
    /** Every recorded lineage. Returns an empty array if the store cannot be read (logged). */
    getAll(): SkillLineage[];
    private append;
    /** Read the clock; throws if it fails or returns an invalid date. */
    private now;
    private fail;
}
//# sourceMappingURL=timestamp_recorder.d.ts.map