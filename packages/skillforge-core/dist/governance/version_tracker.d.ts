import { Logger } from "../utils/index.js";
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
/**
 * Deep diff of two JSON-compatible skill states.
 *
 * Objects are compared by key, arrays by index. A value whose type changed
 * (for example object to array) is reported once as `changed` at its own path.
 * Results are ordered by path within each object (keys sorted) and by index
 * within each array.
 */
export declare function diffSkillStates(before: unknown, after: unknown): SkillStateChange[];
/** Default store. Keeps histories in process memory. */
export declare class InMemoryVersionStore implements VersionStore {
    private readonly histories;
    list(skillId: string): readonly VersionSnapshot[];
    append(skillId: string, snapshot: VersionSnapshot): void;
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
export declare class VersionTracker {
    private readonly enabled;
    private readonly store;
    private readonly clock;
    private readonly logger;
    constructor(options?: VersionTrackerOptions);
    /** Whether version control is enabled. */
    isEnabled(): boolean;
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
    snapshot(skillId: string, skillState: unknown, options?: VersionSnapshotOptions): VersionSnapshotResult;
    /**
     * Every snapshot of a skill, oldest first. Empty when there are none, version
     * control is disabled, or the store could not be read (that failure is logged).
     *
     * @throws if `skillId` is not a non-empty string
     */
    getHistory(skillId: string): VersionSnapshot[];
    /**
     * One snapshot of a skill, or `undefined` if that version does not exist.
     *
     * @throws if `skillId` is not a non-empty string
     */
    getVersion(skillId: string, version: number): VersionSnapshot | undefined;
    /**
     * The newest snapshot of a skill, or `undefined` if it has none.
     *
     * @throws if `skillId` is not a non-empty string
     */
    getLatest(skillId: string): VersionSnapshot | undefined;
    /**
     * Differences between two versions of a skill, from version `a` to version `b`.
     * Returns an empty array when the states are equal, and `undefined` (with a
     * warning) when either version does not exist.
     *
     * @throws if `skillId` is not a non-empty string
     */
    diff(skillId: string, a: number, b: number): SkillStateChange[] | undefined;
}
//# sourceMappingURL=version_tracker.d.ts.map