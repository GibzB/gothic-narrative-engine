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
import { Logger } from "../utils/index.js";
/** Every action the enforcer knows. Anything else is denied. */
export declare const SKILL_ACTIONS: readonly ["create", "modify", "compile", "delete", "read"];
/** An action a user may perform on a skill. */
export type SkillAction = (typeof SKILL_ACTIONS)[number];
/**
 * One grant. It applies when the user matches `users` or has one of `roles`,
 * the action is in `actions`, and the skill id matches `skills`.
 */
export interface AccessRule {
    /** Name reported as `matchedRule`. Defaults to `rule-<index>`. */
    id?: string;
    /** User ids (exact match) the rule applies to. */
    users?: string[];
    /** Roles the rule applies to. Users get roles from {@link AccessPolicy.roleAssignments}. */
    roles?: string[];
    /** Actions the rule grants. */
    actions: SkillAction[];
    /**
     * Skill ids the rule is limited to. Each entry is an exact id or a prefix
     * ending in `*` (`team-a-*`; `*` alone matches every skill).
     * Omitted means every skill.
     */
    skills?: string[];
}
/** Who may do what. */
export interface AccessPolicy {
    /** Roles per user id, for example `{ alice: ["maintainer"] }`. */
    roleAssignments?: Record<string, string[]>;
    /** Grants. A request is allowed when at least one rule matches. */
    rules: AccessRule[];
}
/** Result of {@link PermissionEnforcer.check}. */
export interface AccessDecision {
    allowed: boolean;
    /** Human-readable explanation of the decision. */
    reason: string;
    /** Id of the rule that granted access. Present only when a rule granted it. */
    matchedRule?: string;
}
/** A denied access attempt, as written to the audit log. */
export interface AccessAuditEntry {
    /** Security event type. */
    type: "permission_denied";
    /** ISO 8601 time of the denial. */
    timestamp: string;
    user: string;
    /** The requested action. A non-string action is recorded by its type name. */
    action: string;
    skillId: string;
    reason: string;
}
/**
 * Destination for audit entries. May throw or return a rejecting promise; the
 * enforcer logs that and carries on.
 */
export interface AccessAuditSink {
    record(entry: AccessAuditEntry): void | Promise<void>;
}
/** The user, action and skill of a guarded operation. */
export interface GuardRequest {
    user: string;
    action: SkillAction;
    skillId: string;
}
/** Options for {@link PermissionEnforcer}. */
export interface PermissionEnforcerOptions {
    /** Turns enforcement on. Defaults to `false`: every check is allowed. */
    enabled?: boolean;
    /** Policy to enforce. Defaults to an empty policy, which denies everything. */
    policy?: AccessPolicy;
    /** Audit destination. Defaults to a fresh {@link InMemoryAccessAuditSink}. */
    auditSink?: AccessAuditSink;
    /** Clock for audit timestamps. Defaults to `() => new Date()`. */
    clock?: () => Date;
    /** Logger. Defaults to `Logger("PermissionEnforcer")`. */
    logger?: Logger;
}
/** Default sink. Keeps entries, oldest first, in process memory. */
export declare class InMemoryAccessAuditSink implements AccessAuditSink {
    private readonly items;
    record(entry: AccessAuditEntry): void;
    /** Copy of the recorded entries, oldest first. */
    entries(): AccessAuditEntry[];
    clear(): void;
}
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
export declare class PermissionEnforcer {
    private readonly enabled;
    private readonly sink;
    private readonly clock;
    private readonly logger;
    private rules;
    private roles;
    /**
     * @throws if the policy is malformed (unknown action, rule without user or role, empty lists)
     */
    constructor(options?: PermissionEnforcerOptions);
    /** Whether enforcement is on. */
    isEnabled(): boolean;
    /**
     * Replace the policy. A malformed policy throws and leaves the current one in place.
     */
    setPolicy(policy: AccessPolicy): void;
    /**
     * Decide whether `user` may perform `action` on `skillId` (Requirement 14.5).
     *
     * Disabled: always allowed. Enabled: allowed only when a rule grants it.
     * An unknown action is denied. Denials are logged and audited.
     *
     * @throws if `user` or `skillId` is not a non-empty string
     */
    check(user: string, action: SkillAction, skillId: string): AccessDecision;
    /**
     * Like {@link check}, but throws when access is denied.
     *
     * @throws SkillForgeError with code `ErrorCode.PERMISSION_DENIED` when denied
     * @throws if `user` or `skillId` is not a non-empty string
     */
    assertAllowed(user: string, action: SkillAction, skillId: string): AccessDecision;
    /**
     * Run a modification only when permitted. The check happens before `fn` is
     * called; a denial rejects with the error of {@link assertAllowed} and `fn`
     * never runs. Errors from `fn` pass through unchanged.
     */
    guard<T>(fn: () => T | Promise<T>, request: GuardRequest): Promise<T>;
    /** Synchronous variant of {@link guard}. */
    guardSync<T>(fn: () => T, request: GuardRequest): T;
    private deny;
    /** Log the denial, then hand it to the sink. Nothing here may throw. */
    private audit;
    private sinkFailed;
    /** Clock reading; a broken clock must not turn a denial into an exception. */
    private timestamp;
}
//# sourceMappingURL=permission_enforcer.d.ts.map