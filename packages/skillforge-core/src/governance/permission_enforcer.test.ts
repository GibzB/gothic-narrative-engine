/**
 * Tests for the governance permission enforcer.
 *
 * **Validates: Requirements 14.5, 14.6**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { ErrorCode, Logger, LogLevel, SkillForgeError } from "../utils/index.js";
import { InMemoryAccessAuditSink, PermissionEnforcer, SKILL_ACTIONS } from "./permission_enforcer.js";
import type {
  AccessAuditEntry,
  AccessAuditSink,
  AccessPolicy,
  SkillAction,
} from "./permission_enforcer.js";
/** Logger that collects messages instead of printing them. */
function capturingLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  const stream = { write: (chunk: string) => (lines.push(chunk), true) };
  const logger = new Logger("test", {
    level: LogLevel.DEBUG,
    colors: false,
    outputStream: stream as unknown as NodeJS.WriteStream,
  });
  return { logger, lines };
}
const FIXED = new Date(Date.UTC(2025, 0, 1, 0, 0, 0));
const POLICY: AccessPolicy = {
  roleAssignments: { alice: ["maintainer"], carol: ["reader"] },
  rules: [
    { id: "maintainers-team-a", roles: ["maintainer"], actions: ["modify", "compile"], skills: ["team-a-*"] },
    { id: "bob-all", users: ["bob"], actions: ["create", "modify", "compile", "delete", "read"] },
    { id: "readers", roles: ["reader"], actions: ["read"], skills: ["exact-skill", "docs-*"] },
  ],
};
function setup(options: { enabled?: boolean; policy?: AccessPolicy; auditSink?: AccessAuditSink } = {}) {
  const { logger, lines } = capturingLogger();
  const sink = options.auditSink ?? new InMemoryAccessAuditSink();
  const enforcer = new PermissionEnforcer({
    enabled: options.enabled ?? true,
    policy: options.policy ?? POLICY,
    auditSink: sink,
    clock: () => FIXED,
    logger,
  });
  return { enforcer, sink, lines };
}
test("disabled - every check is allowed, even without a policy, and nothing is audited (14.5)", () => {
  const { enforcer, sink } = setup({ enabled: false, policy: { rules: [] } });
  const decision = enforcer.check("nobody", "delete", "any-skill");
  assert.is(decision.allowed, true);
  assert.is(decision.matchedRule, undefined);
  assert.is(enforcer.isEnabled(), false);
  assert.equal((sink as InMemoryAccessAuditSink).entries(), []);
});
test("enabled - defaults to deny with an empty policy", () => {
  const { enforcer } = setup({ policy: { rules: [] } });
  assert.is(enforcer.check("alice", "read", "s").allowed, false);
});
test("enabled - omitting the option leaves enforcement off", () => {
  assert.is(new PermissionEnforcer().check("u", "delete", "s").allowed, true);
});
test("role grant - scoped by prefix and action, reports the matched rule", () => {
  const { enforcer } = setup();
  const ok = enforcer.check("alice", "modify", "team-a-parser");
  assert.is(ok.allowed, true);
  assert.is(ok.matchedRule, "maintainers-team-a");
  assert.is(enforcer.check("alice", "compile", "team-a-").allowed, true);
  assert.is(enforcer.check("alice", "modify", "team-b-parser").allowed, false);
  assert.is(enforcer.check("alice", "delete", "team-a-parser").allowed, false);
});
test("user grant - applies to every skill when no skills are listed", () => {
  const { enforcer } = setup();
  for (const action of SKILL_ACTIONS) {
    assert.is(enforcer.check("bob", action, "whatever").matchedRule, "bob-all");
  }
});
test("skill scope - exact id and prefix both work, and exact ids do not match prefixes", () => {
  const { enforcer } = setup();
  assert.is(enforcer.check("carol", "read", "exact-skill").allowed, true);
  assert.is(enforcer.check("carol", "read", "exact-skill-2").allowed, false);
  assert.is(enforcer.check("carol", "read", "docs-intro").allowed, true);
  assert.is(enforcer.check("carol", "modify", "docs-intro").allowed, false);
});
test("default rule id is rule-<index>", () => {
  const { enforcer } = setup({ policy: { rules: [{ users: ["u"], actions: ["read"] }] } });
  assert.is(enforcer.check("u", "read", "s").matchedRule, "rule-0");
});
test("unknown user and inherited object keys get no access", () => {
  const { enforcer } = setup({
    policy: { roleAssignments: {}, rules: [{ roles: ["constructor"], actions: ["read"] }] },
  });
  assert.is(enforcer.check("constructor", "read", "s").allowed, false);
  assert.is(enforcer.check("__proto__", "read", "s").allowed, false);
  assert.is(enforcer.check("stranger", "read", "s").allowed, false);
});
test("unknown action is denied and audited, not allowed", () => {
  const { enforcer, sink } = setup();
  for (const bad of ["admin", "", undefined, 7]) {
    const decision = enforcer.check("bob", bad as unknown as SkillAction, "s");
    assert.is(decision.allowed, false);
    assert.match(decision.reason, "Unknown action");
  }
  const entries = (sink as InMemoryAccessAuditSink).entries();
  assert.is(entries.length, 4);
  assert.equal(
    entries.map((e) => e.action),
    ["admin", "", "undefined", "number"],
  );
});
test("invalid user or skillId throws a validation error", () => {
  const { enforcer } = setup();
  for (const [user, skillId] of [["", "s"], ["  ", "s"], ["u", ""], [undefined, "s"], ["u", 3]]) {
    try {
      enforcer.check(user as string, "read", skillId as string);
      assert.unreachable("should have thrown");
    } catch (error) {
      assert.instance(error, SkillForgeError);
      assert.is((error as SkillForgeError).code, ErrorCode.VALIDATION_ERROR);
    }
  }
});
test("malformed policies are rejected and setPolicy keeps the old policy on failure", () => {
  const bad: unknown[] = [
    { rules: [{ users: ["u"], actions: ["fly"] }] },
    { rules: [{ actions: ["read"] }] },
    { rules: [{ users: ["u"], actions: [] }] },
    { rules: [{ users: ["u"], actions: ["read"], skills: [] }] },
    { rules: [{ users: [""], actions: ["read"] }] },
    { rules: "nope" },
    { roleAssignments: { u: "admin" }, rules: [] },
  ];
  for (const policy of bad) {
    assert.throws(() => new PermissionEnforcer({ enabled: true, policy: policy as AccessPolicy }));
  }
  const { enforcer } = setup();
  assert.throws(() => enforcer.setPolicy(bad[0] as AccessPolicy));
  assert.is(enforcer.check("bob", "read", "s").allowed, true);
  enforcer.setPolicy({ rules: [] });
  assert.is(enforcer.check("bob", "read", "s").allowed, false);
});
test("policy is copied: later mutation of the input does not change decisions", () => {
  const policy: AccessPolicy = { rules: [{ users: ["u"], actions: ["read"] }] };
  const { enforcer } = setup({ policy });
  policy.rules[0]!.actions.push("delete");
  assert.is(enforcer.check("u", "delete", "s").allowed, false);
});
test("denial - written to the audit log and logged as a security event", () => {
  const { enforcer, sink, lines } = setup();
  const decision = enforcer.check("mallory", "delete", "team-a-parser");
  assert.is(decision.allowed, false);
  assert.equal((sink as InMemoryAccessAuditSink).entries(), [
    {
      type: "permission_denied",
      timestamp: FIXED.toISOString(),
      user: "mallory",
      action: "delete",
      skillId: "team-a-parser",
      reason: decision.reason,
    },
  ]);
  assert.ok(lines.some((l) => l.includes("[WARN]") && l.includes("permission denied") && l.includes("mallory")));
});
test("allowed checks are not audited", () => {
  const { enforcer, sink } = setup();
  enforcer.check("bob", "modify", "s");
  assert.equal((sink as InMemoryAccessAuditSink).entries(), []);
});
test("sink that throws - logged, not thrown, and the denial still stands (14.6)", () => {
  const { enforcer, lines } = setup({
    auditSink: {
      record() {
        throw new Error("audit disk full");
      },
    },
  });
  const decision = enforcer.check("mallory", "modify", "s");
  assert.is(decision.allowed, false);
  assert.ok(lines.some((l) => l.includes("[ERROR]") && l.includes("audit disk full")));
  assert.throws(() => enforcer.assertAllowed("mallory", "modify", "s"), /no permission/);
});
test("sink that rejects asynchronously - logged, no unhandled rejection (14.6)", async () => {
  const { enforcer, lines } = setup({
    auditSink: { record: () => Promise.reject(new Error("remote audit down")) },
  });
  assert.is(enforcer.check("mallory", "modify", "s").allowed, false);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(lines.some((l) => l.includes("[ERROR]") && l.includes("remote audit down")));
});
test("clock that throws - denial still returned and audited", () => {
  const { logger } = capturingLogger();
  const sink = new InMemoryAccessAuditSink();
  const enforcer = new PermissionEnforcer({
    enabled: true,
    auditSink: sink,
    logger,
    clock: () => {
      throw new Error("clock broken");
    },
  });
  assert.is(enforcer.check("u", "read", "s").allowed, false);
  assert.is(sink.entries().length, 1);
});
test("assertAllowed - returns the decision when allowed, throws PERMISSION_DENIED when denied", () => {
  const { enforcer, sink } = setup();
  assert.is(enforcer.assertAllowed("bob", "delete", "s").allowed, true);
  try {
    enforcer.assertAllowed("carol", "delete", "s");
    assert.unreachable("should have thrown");
  } catch (error) {
    assert.instance(error, SkillForgeError);
    const e = error as SkillForgeError;
    assert.is(e.code, ErrorCode.PERMISSION_DENIED);
    assert.equal(e.details, { user: "carol", action: "delete", skillId: "s" });
  }
  assert.is((sink as InMemoryAccessAuditSink).entries().length, 1);
});
test("assertAllowed - never throws when disabled", () => {
  const { enforcer } = setup({ enabled: false });
  enforcer.assertAllowed("anyone", "delete", "s");
});
test("guard - runs fn when permitted and returns its value (sync and async fn)", async () => {
  const { enforcer } = setup();
  const request = { user: "bob", action: "modify" as const, skillId: "s" };
  assert.is(await enforcer.guard(() => 1, request), 1);
  assert.is(await enforcer.guard(async () => 2, request), 2);
  assert.is(enforcer.guardSync(() => 3, request), 3);
});
test("guard - does not run fn when denied, rejects with PERMISSION_DENIED, audits once", async () => {
  const { enforcer, sink } = setup();
  let ran = 0;
  const request = { user: "carol", action: "modify" as const, skillId: "s" };
  try {
    await enforcer.guard(() => ++ran, request);
    assert.unreachable("should have rejected");
  } catch (error) {
    assert.is((error as SkillForgeError).code, ErrorCode.PERMISSION_DENIED);
  }
  assert.throws(() => enforcer.guardSync(() => ++ran, request));
  assert.is(ran, 0);
  assert.is((sink as InMemoryAccessAuditSink).entries().length, 2);
});
test("guard - errors from fn pass through unchanged", async () => {
  const { enforcer } = setup();
  const boom = new Error("boom");
  const request = { user: "bob", action: "modify" as const, skillId: "s" };
  try {
    await enforcer.guard(() => {
      throw boom;
    }, request);
    assert.unreachable("should have rejected");
  } catch (error) {
    assert.is(error, boom);
  }
});
test("in-memory sink - entries() returns copies and clear() empties it", () => {
  const sink = new InMemoryAccessAuditSink();
  const entry: AccessAuditEntry = {
    type: "permission_denied",
    timestamp: "t",
    user: "u",
    action: "read",
    skillId: "s",
    reason: "r",
  };
  sink.record(entry);
  sink.entries()[0]!.user = "changed";
  assert.is(sink.entries()[0]!.user, "u");
  sink.clear();
  assert.equal(sink.entries(), []);
});
// ---------------------------------------------------------------------------
// Property tests
// ---------------------------------------------------------------------------
const idArb = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0);
const actionArb = fc.constantFrom(...SKILL_ACTIONS);
test("property - disabled enforcer allows every request (14.5)", () => {
  fc.assert(
    fc.property(idArb, actionArb, idArb, (user, action, skillId) => {
      const { enforcer } = setup({ enabled: false, policy: { rules: [] } });
      return enforcer.check(user, action, skillId).allowed === true;
    }),
  );
});
test("property - enabled enforcer with an empty policy denies and audits every request", () => {
  fc.assert(
    fc.property(idArb, actionArb, idArb, (user, action, skillId) => {
      const { enforcer, sink } = setup({ policy: { rules: [] } });
      const denied = enforcer.check(user, action, skillId).allowed === false;
      return denied && (sink as InMemoryAccessAuditSink).entries().length === 1;
    }),
  );
});
test("property - a prefix rule grants exactly the skills that start with the prefix", () => {
  fc.assert(
    fc.property(idArb, idArb, actionArb, (prefix, skillId, action) => {
      const { enforcer } = setup({
        policy: { rules: [{ users: ["u"], actions: [action], skills: [`${prefix}*`] }] },
      });
      return enforcer.check("u", action, skillId).allowed === skillId.startsWith(prefix);
    }),
  );
});
test("property - a granted action never grants a different action", () => {
  fc.assert(
    fc.property(idArb, actionArb, actionArb, (skillId, granted, asked) => {
      const { enforcer } = setup({ policy: { rules: [{ users: ["u"], actions: [granted] }] } });
      return enforcer.check("u", asked, skillId).allowed === (granted === asked);
    }),
  );
});
test.run();
