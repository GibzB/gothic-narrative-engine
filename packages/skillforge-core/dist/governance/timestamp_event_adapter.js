/**
 * Optional adapter that feeds a {@link TimestampRecorder} from pipeline phase events.
 *
 * - `synthesis` complete   => `recordCreated(skillId)`
 * - `compilation` complete => `recordCompiled(skillId)`
 *
 * Events without a `skillId` are skipped with a warning. Recording failures are
 * already logged by the recorder and never thrown from the hook handlers.
 *
 * @module governance/timestamp_event_adapter
 * @see Requirements 14.1, 14.3, 14.6
 */
import { Logger } from "../utils/index.js";
/**
 * Subscribe a recorder to synthesis and compilation completion events.
 *
 * @returns A function that unregisters both hooks.
 */
export function attachTimestampRecorder(registry, recorder, options = {}) {
    const logger = options.logger ?? new Logger("TimestampEventAdapter");
    const priority = options.priority ?? 0;
    const handle = (kind) => (payload) => {
        const skillId = payload.skillId;
        if (typeof skillId !== "string" || skillId.trim().length === 0) {
            logger.warn(`Skipping ${kind} timestamp: ${payload.phase} event has no skillId`, {
                phase: payload.phase,
            });
            return;
        }
        if (kind === "created")
            recorder.recordCreated(skillId);
        else
            recorder.recordCompiled(skillId);
    };
    const ids = [
        registry.onPhaseComplete("synthesis", handle("created"), {
            priority,
            name: "governance:record-created",
        }),
        registry.onPhaseComplete("compilation", handle("compiled"), {
            priority,
            name: "governance:record-compiled",
        }),
    ];
    return () => {
        for (const id of ids)
            registry.unregister(id);
    };
}
//# sourceMappingURL=timestamp_event_adapter.js.map