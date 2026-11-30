/**
 * Permission Enforcer (Governance Module)
 *
 * Implements Task 2.10.3: Create permission enforcer
 * - Enforce access control permissions when enabled
 * - Validate user permissions before modification operations
 *
 * This module decides who may act on skills (`create`, `modify`, `compile`,
 * `delete`, `read`). It is separate from the triage `PermissionChecker`, which
 * validates request sources and rate limits.
 *
 * When the enforcer is disabled every check is allowed (the WHERE clause of
 * Requirement 14.5). When it is enabled the default is deny: an action is allowed
 * only if a rule of the {@link AccessPolicy} grants it to the user (directly or
 * through a role) for the skill.
 *
 * Every denial is logged and written to an {@link AccessAuditSink}. A failing
 * sink is logged and never thrown, so auditing can not halt execution
 * (Requirement 14.6) and a denial always stays a denial.
 *
 * @module governance/permission_enforcer
 * @see Requirements 14.5, 14.6
 */
import { ErrorCode, Logger, SkillForgeError, createValidationError, } from "../utils/index.js";
// ============================================================================
// Types
// ============================================================================
/** Every action the enforcer knows. Anything else is denied. */
export const SKILL_ACTIONS = ["create", "modify", "compile", "delete", "read"];
// ============================================================================
// In-memory audit sink
// ============================================================================
/** Default sink. Keeps entries, oldest first, in process memory. */
export class InMemoryAccessAuditSink {
    items = [];
    record(entry) {
        this.items.push({ ...entry });
    }
    /** Copy of the recorded entries, oldest first. */
    entries() {
        return this.items.map((entry) => ({ ...entry }));
    }
    clear() {
        this.items.length = 0;
    }
}
// ============================================================================
// Helpers
// ============================================================================
function errorMessageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
function validateNonEmpty(value, field) {
    if (typeof value !== "string" || value.trim().length === 0) {
        const shown = typeof value === "string" ? JSON.stringify(value) : typeof value;
        throw createValidationError(`${field} must be a non-empty string, got ${shown}`, field);
    }
}
function isSkillAction(value) {
    return typeof value === "string" && SKILL_ACTIONS.includes(value);
}
/** Exact match, or prefix match when the pattern ends in `*`. */
function matchesSkill(pattern, skillId) {
    return pattern.endsWith("*") ? skillId.startsWith(pattern.slice(0, -1)) : pattern === skillId;
}
function validateStringList(value, field, required) {
    if (value === undefined && !required)
        return [];
    if (!Array.isArray(value) || (required && value.length === 0)) {
        throw createValidationError(`${field} must be a${required ? " non-empty" : ""} array of strings`, field);
    }
    for (const item of value)
        validateNonEmpty(item, `${field}[]`);
    return [...value];
}
/** Validate a policy and copy it into lookup-friendly structures. */
function normalizePolicy(policy) {
    if (typeof policy !== "object" || policy === null || !Array.isArray(policy.rules)) {
        throw createValidationError("policy.rules must be an array", "policy.rules");
    }
    const roles = new Map();
    for (const [user, assigned] of Object.entries(policy.roleAssignments ?? {})) {
        roles.set(user, new Set(validateStringList(assigned, `policy.roleAssignments.${user}`, false)));
    }
    const rules = policy.rules.map((rule, index) => {
        const where = `policy.rules[${index}]`;
        if (typeof rule !== "object" || rule === null) {
            throw createValidationError(`${where} must be an object`, where);
        }
        const users = validateStringList(rule.users, `${where}.users`, false);
        const ruleRoles = validateStringList(rule.roles, `${where}.roles`, false);
        if (users.length === 0 && ruleRoles.length === 0) {
            throw createValidationError(`${where} needs at least one user or role`, where);
        }
        const actions = validateStringList(rule.actions, `${where}.actions`, true);
        for (const action of actions) {
            if (!isSkillAction(action)) {
                throw createValidationError(`${where}.actions contains unknown action "${action}" (known: ${SKILL_ACTIONS.join(", ")})`, `${where}.actions`);
            }
        }
        if (rule.id !== undefined)
            validateNonEmpty(rule.id, `${where}.id`);
        return {
            id: rule.id ?? `rule-${index}`,
            users: new Set(users),
            roles: new Set(ruleRoles),
            actions: new Set(actions),
            skills: rule.skills === undefined ? undefined : validateStringList(rule.skills, `${where}.skills`, true),
        };
    });
    return { rules, roles };
}
// ============================================================================
// Enforcer
// ============================================================================
/**
 * Checks whether a user may perform an action on a skill.
 *
 * @example
 * ```typescript
 * const enforcer = new PermissionEnforcer({
 *   enabled: true,
 *   policy: {
 *     roleAssignments: { alice: ["maintainer"] },
 *     rules: [{ roles: ["maintainer"], actions: ["modify", "compile"], skills: ["team-a-*"] }],
 *   },
 * });
 * enforcer.check("alice", "modify", "team-a-parser").allowed; // true
 * enforcer.check("bob", "modify", "team-a-parser").allowed; // false, audited
 * await enforcer.guard(() => update(), { user: "alice", action: "modify", skillId: "team-a-parser" });
 * ```
 */
export class PermissionEnforcer {
    enabled;
    sink;
    clock;
    logger;
    rules;
    roles;
    /**
     * @throws if the policy is malformed (unknown action, rule without user or role, empty lists)
     */
    constructor(options = {}) {
        this.enabled = options.enabled ?? false;
        this.sink = options.auditSink ?? new InMemoryAccessAuditSink();
        this.clock = options.clock ?? (() => new Date());
        this.logger = options.logger ?? new Logger("PermissionEnforcer");
        const { rules, roles } = normalizePolicy(options.policy ?? { rules: [] });
        this.rules = rules;
        this.roles = roles;
    }
    /** Whether enforcement is on. */
    isEnabled() {
        return this.enabled;
    }
    /**
     * Replace the policy. A malformed policy throws and leaves the current one in place.
     */
    setPolicy(policy) {
        const { rules, roles } = normalizePolicy(policy);
        this.rules = rules;
        this.roles = roles;
    }
    /**
     * Decide whether `user` may perform `action` on `skillId` (Requirement 14.5).
     *
     * Disabled: always allowed. Enabled: allowed only when a rule grants it.
     * An unknown action is denied. Denials are logged and audited.
     *
     * @throws if `user` or `skillId` is not a non-empty string
     */
    check(user, action, skillId) {
        validateNonEmpty(user, "user");
        validateNonEmpty(skillId, "skillId");
        if (!this.enabled) {
            return { allowed: true, reason: "Access control is disabled" };
        }
        if (!isSkillAction(action)) {
            return this.deny(user, action, skillId, `Unknown action ${JSON.stringify(String(action))}`);
        }
        const userRoles = this.roles.get(user);
        for (const rule of this.rules) {
            if (!rule.actions.has(action))
                continue;
            const subjectMatches = rule.users.has(user) || (userRoles !== undefined && [...rule.roles].some((r) => userRoles.has(r)));
            if (!subjectMatches)
                continue;
            if (rule.skills !== undefined && !rule.skills.some((p) => matchesSkill(p, skillId)))
                continue;
            return {
                allowed: true,
                reason: `User "${user}" may ${action} skill "${skillId}" by ${rule.id}`,
                matchedRule: rule.id,
            };
        }
        return this.deny(user, action, skillId, `User "${user}" has no permission to ${action} skill "${skillId}"`);
    }
    /**
     * Like {@link check}, but throws when access is denied.
     *
     * @throws SkillForgeError with code `ErrorCode.PERMISSION_DENIED` when denied
     * @throws if `user` or `skillId` is not a non-empty string
     */
    assertAllowed(user, action, skillId) {
        const decision = this.check(user, action, skillId);
        if (!decision.allowed) {
            throw new SkillForgeError(ErrorCode.PERMISSION_DENIED, decision.reason, {
                details: { user, action: String(action), skillId },
                remediation: ["Ask an administrator to grant the action in the access policy"],
            });
        }
        return decision;
    }
    /**
     * Run a modification only when permitted. The check happens before `fn` is
     * called; a denial rejects with the error of {@link assertAllowed} and `fn`
     * never runs. Errors from `fn` pass through unchanged.
     */
    async guard(fn, request) {
        this.assertAllowed(request.user, request.action, request.skillId);
        return await fn();
    }
    /** Synchronous variant of {@link guard}. */
    guardSync(fn, request) {
        this.assertAllowed(request.user, request.action, request.skillId);
        return fn();
    }
    deny(user, action, skillId, reason) {
        this.audit({
            type: "permission_denied",
            timestamp: this.timestamp(),
            user,
            action: typeof action === "string" ? action : typeof action,
            skillId,
            reason,
        });
        return { allowed: false, reason };
    }
    /** Log the denial, then hand it to the sink. Nothing here may throw. */
    audit(entry) {
        this.logger.warn("Security event: permission denied", entry);
        try {
            const pending = this.sink.record(entry);
            if (pending instanceof Promise) {
                pending.then(undefined, (error) => this.sinkFailed(entry, error));
            }
        }
        catch (error) {
            this.sinkFailed(entry, error);
        }
    }
    sinkFailed(entry, error) {
        try {
            this.logger.error("Failed to write access audit entry; the denial still applies", {
                user: entry.user,
                action: entry.action,
                skillId: entry.skillId,
                error: errorMessageOf(error),
            });
        }
        catch {
            // Logging must not escape either.
        }
    }
    /** Clock reading; a broken clock must not turn a denial into an exception. */
    timestamp() {
        try {
            return this.clock().toISOString();
        }
        catch (error) {
            this.logger.error("Failed to read clock for access audit entry", {
                error: errorMessageOf(error),
            });
            return new Date().toISOString();
        }
    }
}
//# sourceMappingURL=permission_enforcer.js.map