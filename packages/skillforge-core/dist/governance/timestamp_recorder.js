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
// In-memory store
// ============================================================================
function copyLineage(lineage) {
    return {
        skillId: lineage.skillId,
        createdAt: lineage.createdAt,
        modifiedAt: [...lineage.modifiedAt],
        compiledAt: [...lineage.compiledAt],
    };
}
/** Default store. Keeps lineages in insertion order in process memory. */
export class InMemoryTimestampStore {
    lineages = new Map();
    get(skillId) {
        const found = this.lineages.get(skillId);
        return found === undefined ? undefined : copyLineage(found);
    }
    set(skillId, lineage) {
        this.lineages.set(skillId, copyLineage(lineage));
    }
    list() {
        return [...this.lineages.values()].map(copyLineage);
    }
}
// ============================================================================
// Recorder
// ============================================================================
function errorMessageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
function validateSkillId(skillId) {
    if (typeof skillId !== "string" || skillId.trim().length === 0) {
        const shown = typeof skillId === "string" ? JSON.stringify(skillId) : typeof skillId;
        throw createValidationError(`skillId must be a non-empty string, got ${shown}`, "skillId");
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
    store;
    clock;
    logger;
    constructor(options = {}) {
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
    recordCreated(skillId) {
        validateSkillId(skillId);
        try {
            const existing = this.store.get(skillId);
            if (existing?.createdAt != null) {
                this.logger.warn(`Creation already recorded for skill "${skillId}"; keeping the original timestamp`, { skillId, createdAt: existing.createdAt });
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
        }
        catch (error) {
            return this.fail(skillId, "created", error);
        }
    }
    /** Record that a skill was changed (Requirement 14.2). Appends to the history. */
    recordModified(skillId) {
        return this.append(skillId, "modified");
    }
    /** Record that a skill was compiled (Requirement 14.3). Appends to the history. */
    recordCompiled(skillId) {
        return this.append(skillId, "compiled");
    }
    /**
     * Timestamp history of a skill, or `undefined` when nothing was recorded for it
     * (or the store could not be read; that failure is logged).
     * The returned object is a copy.
     *
     * @throws if `skillId` is not a non-empty string
     */
    getLineage(skillId) {
        validateSkillId(skillId);
        try {
            const found = this.store.get(skillId);
            return found === undefined ? undefined : copyLineage(found);
        }
        catch (error) {
            this.logger.error(`Failed to read lineage for skill "${skillId}"`, {
                skillId,
                error: errorMessageOf(error),
            });
            return undefined;
        }
    }
    /** Every recorded lineage. Returns an empty array if the store cannot be read (logged). */
    getAll() {
        try {
            return this.store.list().map(copyLineage);
        }
        catch (error) {
            this.logger.error("Failed to list lineages", { error: errorMessageOf(error) });
            return [];
        }
    }
    append(skillId, kind) {
        validateSkillId(skillId);
        try {
            const timestamp = this.now();
            const lineage = this.store.get(skillId) ?? emptyLineage(skillId);
            (kind === "modified" ? lineage.modifiedAt : lineage.compiledAt).push(timestamp);
            this.store.set(skillId, lineage);
            return { ok: true, skillId, kind, timestamp };
        }
        catch (error) {
            return this.fail(skillId, kind, error);
        }
    }
    /** Read the clock; throws if it fails or returns an invalid date. */
    now() {
        return this.clock().toISOString();
    }
    fail(skillId, kind, error) {
        const message = errorMessageOf(error);
        this.logger.error(`Failed to record ${kind} timestamp for skill "${skillId}"`, {
            skillId,
            kind,
            error: message,
        });
        return { ok: false, skillId, kind, error: message };
    }
}
function emptyLineage(skillId) {
    return { skillId, createdAt: null, modifiedAt: [], compiledAt: [] };
}
//# sourceMappingURL=timestamp_recorder.js.map