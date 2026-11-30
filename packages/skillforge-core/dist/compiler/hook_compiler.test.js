/**
 * Tests for the Hook Compiler.
 *
 * Covers:
 * - Generating PreToolUse, PostToolUse and FileEdited hooks from a skill
 * - Explicit hooks declared in skill.metadata.hooks
 * - Validation against the Hook Definition Schema, with paths and line numbers
 * - The HookCompiler class (base Compiler integration)
 * - Property: generated definitions always validate (Property 9)
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import fc from "fast-check";
import { HookCompiler, HookIssueCode, HOOK_SCHEMA_TRIGGERS, DEFAULT_GATE_COMMAND, DEFAULT_EVAL_COMMAND, createHookCompiler, generateHookDefinition, serializeHookDefinition, validateHookDefinition, } from "./hook_compiler.js";
function makeSkill(overrides = {}) {
    return {
        id: "s3-auditor",
        name: "S3 Auditor",
        description: "Audits S3 buckets",
        version: "1.0.0",
        skillType: "cloud-infrastructure",
        parameters: [],
        gatekeeping: { enabled: true },
        sourcePath: ".kiro/skills/s3-auditor/SKILL.md",
        ...overrides,
    };
}
function makeIr(skill) {
    return { version: "1.0", skill, createdAt: "2025-01-01T00:00:00.000Z" };
}
function validHook(extra = {}) {
    return {
        name: "Hook",
        trigger: "PreToolUse",
        action: { type: "command", command: "echo ok" },
        ...extra,
    };
}
function codes(issues) {
    return issues.map((i) => i.code);
}
// ============================================================================
// Generation
// ============================================================================
test("generateHookDefinition - generates PreToolUse, PostToolUse and FileEdited hooks", () => {
    const result = generateHookDefinition(makeSkill());
    assert.ok(result.success, JSON.stringify(result.errors));
    const def = result.definition;
    assert.ok(def);
    assert.is(def.version, "v1");
    assert.equal(def.hooks.map((h) => h.trigger), ["PreToolUse", "PostToolUse", "FileEdited"]);
    assert.equal(result.warnings, []);
});
test("generateHookDefinition - PreToolUse is a command gate scoped to the skill id", () => {
    const def = generateHookDefinition(makeSkill({ id: "a.b" })).definition;
    const pre = def?.hooks.find((h) => h.trigger === "PreToolUse");
    assert.ok(pre);
    assert.is(pre.action.type, "command");
    assert.is(pre.action.command, DEFAULT_GATE_COMMAND);
    assert.is(pre.matcher, ".*a\\.b.*");
    assert.ok(new RegExp(pre.matcher ?? "").test("mcp_a.b_run"));
    assert.not.ok(new RegExp(pre.matcher ?? "").test("mcp_axb_run"));
});
test("generateHookDefinition - PostToolUse is an agent action", () => {
    const def = generateHookDefinition(makeSkill()).definition;
    const post = def?.hooks.find((h) => h.trigger === "PostToolUse");
    assert.ok(post);
    assert.is(post.action.type, "agent");
    assert.ok(post.action.prompt?.includes("S3 Auditor"));
});
test("generateHookDefinition - FileEdited matcher matches only the skill source", () => {
    const def = generateHookDefinition(makeSkill()).definition;
    const edited = def?.hooks.find((h) => h.trigger === "FileEdited");
    assert.ok(edited);
    assert.is(edited.action.command, DEFAULT_EVAL_COMMAND);
    const re = new RegExp(edited.matcher ?? "");
    assert.ok(re.test("/ws/.kiro/skills/s3-auditor/SKILL.md"));
    assert.not.ok(re.test("/ws/.kiro/skills/s3-auditor/SKILLxmd"));
});
test("generateHookDefinition - skips PreToolUse without gatekeeping, with a warning", () => {
    const result = generateHookDefinition(makeSkill({ gatekeeping: { enabled: false } }));
    assert.ok(result.success);
    assert.not.ok(result.definition?.hooks.some((h) => h.trigger === "PreToolUse"));
    assert.equal(codes(result.warnings), [HookIssueCode.TRIGGER_SKIPPED]);
});
test("generateHookDefinition - skips FileEdited without sourcePath, with a warning", () => {
    const skill = makeSkill();
    delete skill.sourcePath;
    const result = generateHookDefinition(skill);
    assert.ok(result.success);
    assert.not.ok(result.definition?.hooks.some((h) => h.trigger === "FileEdited"));
    assert.ok(result.warnings.some((w) => w.path === "skill.sourcePath"));
});
test("generateHookDefinition - fileMatcher option replaces the sourcePath matcher", () => {
    const skill = makeSkill();
    delete skill.sourcePath;
    const def = generateHookDefinition(skill, { fileMatcher: ".*\\.md$" }).definition;
    assert.is(def?.hooks.find((h) => h.trigger === "FileEdited")?.matcher, ".*\\.md$");
});
test("generateHookDefinition - triggers option limits default hooks", () => {
    const def = generateHookDefinition(makeSkill(), { triggers: ["PostToolUse"] }).definition;
    assert.equal(def?.hooks.map((h) => h.trigger), ["PostToolUse"]);
});
test("generateHookDefinition - warns for triggers without a default hook", () => {
    const result = generateHookDefinition(makeSkill(), { triggers: ["Stop"] });
    assert.ok(result.success);
    assert.equal(result.definition?.hooks, []);
    assert.ok(codes(result.warnings).includes(HookIssueCode.NO_HOOKS));
    assert.ok(result.warnings.some((w) => w.message.includes("'Stop'")));
});
test("generateHookDefinition - custom commands are used", () => {
    const def = generateHookDefinition(makeSkill(), {
        gateCommand: "gate --strict",
        evalCommand: "run-evals",
    }).definition;
    assert.is(def?.hooks[0]?.action.command, "gate --strict");
    assert.is(def?.hooks[2]?.action.command, "run-evals");
});
test("generateHookDefinition - appends explicit hooks from metadata.hooks", () => {
    const skill = makeSkill({
        metadata: {
            hooks: [
                { trigger: "AgentSpawn", action: { type: "agent", prompt: "Load steering" } },
                validHook({ name: "Named", trigger: "Stop" }),
            ],
        },
    });
    const def = generateHookDefinition(skill).definition;
    assert.is(def?.hooks.length, 5);
    assert.is(def?.hooks[3]?.name, "SkillForge S3 Auditor Custom Hook 1");
    assert.is(def?.hooks[3]?.trigger, "AgentSpawn");
    assert.is(def?.hooks[4]?.name, "Named");
});
test("generateHookDefinition - reports invalid explicit hooks with path and line", () => {
    const skill = makeSkill({
        metadata: { hooks: [{ trigger: "PostFileSave", action: { type: "command", command: "x" } }] },
    });
    const result = generateHookDefinition(skill);
    assert.not.ok(result.success);
    assert.is(result.definition, undefined);
    const err = result.errors[0];
    assert.ok(err);
    assert.is(err.code, HookIssueCode.INVALID_TRIGGER);
    assert.is(err.path, "hooks[3].trigger");
    assert.ok(err.message.includes("FileEdited"));
    assert.ok(typeof err.lineNumber === "number" && err.lineNumber > 1);
});
test("generateHookDefinition - rejects non-array metadata.hooks", () => {
    const result = generateHookDefinition(makeSkill({ metadata: { hooks: "nope" } }));
    assert.not.ok(result.success);
    assert.is(result.errors[0]?.code, HookIssueCode.INVALID_SPEC);
});
test("generateHookDefinition - rejects skills without id or name", () => {
    const result = generateHookDefinition(makeSkill({ id: "" }));
    assert.not.ok(result.success);
    assert.is(result.errors[0]?.code, HookIssueCode.INVALID_SKILL);
});
// ============================================================================
// Validation
// ============================================================================
test("validateHookDefinition - accepts a minimal valid definition", () => {
    const result = validateHookDefinition({ version: "v1", hooks: [validHook()] });
    assert.ok(result.valid, JSON.stringify(result.errors));
    assert.equal(result.errors, []);
});
test("validateHookDefinition - accepts every schema trigger", () => {
    for (const trigger of HOOK_SCHEMA_TRIGGERS) {
        const result = validateHookDefinition({ version: "v1", hooks: [validHook({ trigger })] });
        assert.ok(result.valid, trigger);
    }
});
test("validateHookDefinition - accepts empty hooks array", () => {
    assert.ok(validateHookDefinition({ version: "v1", hooks: [] }).valid);
});
test("validateHookDefinition - rejects non-object input", () => {
    for (const input of [null, undefined, 5, "x", []]) {
        const result = validateHookDefinition(input);
        assert.not.ok(result.valid);
        assert.is(result.errors[0]?.code, HookIssueCode.INVALID_TYPE);
    }
});
test("validateHookDefinition - requires version and hooks", () => {
    const result = validateHookDefinition({});
    assert.equal(result.errors.map((e) => e.path), ["version", "hooks"]);
});
test("validateHookDefinition - rejects wrong version", () => {
    const result = validateHookDefinition({ version: "v2", hooks: [] });
    assert.is(result.errors[0]?.code, HookIssueCode.INVALID_VERSION);
    assert.is(result.errors[0]?.lineNumber, 2);
});
test("validateHookDefinition - rejects non-array hooks", () => {
    const result = validateHookDefinition({ version: "v1", hooks: {} });
    assert.is(result.errors[0]?.path, "hooks");
});
test("validateHookDefinition - requires name, trigger and action", () => {
    const result = validateHookDefinition({ version: "v1", hooks: [{}] });
    assert.equal(result.errors.map((e) => e.message.match(/'(\w+)'/)?.[1]), ["name", "trigger", "action"]);
});
test("validateHookDefinition - rejects PostFileSave and unknown triggers", () => {
    const post = validateHookDefinition({
        version: "v1",
        hooks: [validHook({ trigger: "PostFileSave" })],
    });
    assert.is(post.errors[0]?.code, HookIssueCode.INVALID_TRIGGER);
    assert.ok(post.errors[0]?.message.includes("use 'FileEdited'"));
    const other = validateHookDefinition({ version: "v1", hooks: [validHook({ trigger: 3 })] });
    assert.is(other.errors[0]?.code, HookIssueCode.INVALID_TRIGGER);
});
test("validateHookDefinition - checks timeout is an integer >= 0", () => {
    for (const timeout of [-1, 1.5, "5", Number.NaN]) {
        const result = validateHookDefinition({ version: "v1", hooks: [validHook({ timeout })] });
        assert.is(result.errors[0]?.code, HookIssueCode.INVALID_TIMEOUT, String(timeout));
    }
    assert.ok(validateHookDefinition({ version: "v1", hooks: [validHook({ timeout: 0 })] }).valid);
});
test("validateHookDefinition - checks matcher is a valid regex", () => {
    const result = validateHookDefinition({ version: "v1", hooks: [validHook({ matcher: "(" })] });
    assert.is(result.errors[0]?.code, HookIssueCode.INVALID_MATCHER);
    assert.is(result.errors[0]?.path, "hooks[0].matcher");
});
test("validateHookDefinition - checks boolean and string field types", () => {
    const result = validateHookDefinition({
        version: "v1",
        hooks: [validHook({ enabled: "yes", async: 1, description: 4 })],
    });
    assert.equal(result.errors.map((e) => e.path).sort(), [
        "hooks[0].async",
        "hooks[0].description",
        "hooks[0].enabled",
    ]);
});
test("validateHookDefinition - checks action type and required command/prompt", () => {
    const bad = (action) => validateHookDefinition({ version: "v1", hooks: [validHook({ action })] }).errors[0]?.code;
    assert.is(bad({ type: "script" }), HookIssueCode.INVALID_ACTION_TYPE);
    assert.is(bad({ type: "command" }), HookIssueCode.MISSING_COMMAND);
    assert.is(bad({ type: "command", command: " " }), HookIssueCode.MISSING_COMMAND);
    assert.is(bad({ type: "agent" }), HookIssueCode.MISSING_PROMPT);
    assert.is(bad({ command: "x" }), HookIssueCode.MISSING_FIELD);
    assert.is(bad("command"), HookIssueCode.INVALID_TYPE);
    assert.is(bad({ type: "command", command: 5 }), HookIssueCode.INVALID_TYPE);
});
test("validateHookDefinition - warns on unknown properties and ignored action fields", () => {
    const result = validateHookDefinition({
        version: "v1",
        hooks: [validHook({ extra: 1, action: { type: "command", command: "x", prompt: "p" } })],
    });
    assert.ok(result.valid);
    assert.equal(codes(result.warnings).sort(), [
        HookIssueCode.IGNORED_ACTION_FIELD,
        HookIssueCode.UNKNOWN_PROPERTY,
    ]);
});
test("validateHookDefinition - rejects duplicate names", () => {
    const result = validateHookDefinition({ version: "v1", hooks: [validHook(), validHook()] });
    assert.is(result.errors[0]?.code, HookIssueCode.DUPLICATE_NAME);
    assert.is(result.errors[0]?.path, "hooks[1].name");
});
test("validateHookDefinition - line numbers point at the serialized field", () => {
    const def = {
        version: "v1",
        hooks: [validHook({ name: "A" }), validHook({ name: "B", timeout: -3 })],
    };
    const result = validateHookDefinition(def);
    const line = result.errors[0]?.lineNumber;
    assert.ok(line);
    const text = serializeHookDefinition(def).split("\n");
    assert.ok(text[line - 1]?.includes('"timeout": -3'), text[line - 1]);
});
test("validateHookDefinition - handles unserializable input without throwing", () => {
    const circular = { version: "v1" };
    circular["hooks"] = [circular];
    const result = validateHookDefinition(circular);
    assert.not.ok(result.valid);
    assert.is(result.errors[0]?.lineNumber, undefined);
});
test("serializeHookDefinition - produces parseable JSON that validates", () => {
    const def = generateHookDefinition(makeSkill()).definition;
    assert.ok(def);
    const text = serializeHookDefinition(def);
    assert.ok(text.endsWith("}\n"));
    assert.ok(validateHookDefinition(JSON.parse(text)).valid);
});
// ============================================================================
// Compiler class
// ============================================================================
test("HookCompiler - compile returns the definition", async () => {
    const compiler = new HookCompiler();
    const result = await compiler.compile(makeIr(makeSkill()));
    assert.ok(result.success);
    assert.is(result.output?.hooks.length, 3);
});
test("HookCompiler - compile fails with details for invalid hooks", async () => {
    const skill = makeSkill({ metadata: { hooks: [{ trigger: "Nope" }] } });
    const result = await createHookCompiler().compile(makeIr(skill));
    assert.not.ok(result.success);
    assert.is(result.error?.code, "COMPILATION_ERROR");
    assert.is(result.error?.filePath, skill.sourcePath);
    assert.ok(typeof result.error?.lineNumber === "number");
    const details = result.error?.details;
    assert.ok(details.errors.some((e) => e.path === "hooks[3].trigger"));
});
test("HookCompiler - compile fails when the IR has no skill", async () => {
    const result = await new HookCompiler().compile({});
    assert.not.ok(result.success);
    assert.ok(result.error?.message.includes("ir.skill"));
});
test("HookCompiler - passes options through", async () => {
    const result = await new HookCompiler({ triggers: ["PostToolUse"] }).compile(makeIr(makeSkill()));
    assert.equal(result.output?.hooks.map((h) => h.trigger), ["PostToolUse"]);
});
// ============================================================================
// Properties
// ============================================================================
const skillArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0),
    name: fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0),
    gated: fc.boolean(),
    sourcePath: fc.option(fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0), {
        nil: undefined,
    }),
});
/**
 * Property 9: Generated hook definitions are valid.
 * **Validates: Requirements 5.3**
 */
test("property - generated definitions always validate and round-trip through JSON", () => {
    fc.assert(fc.property(skillArb, ({ id, name, gated, sourcePath }) => {
        const skill = makeSkill({ id, name, gatekeeping: { enabled: gated } });
        if (sourcePath === undefined)
            delete skill.sourcePath;
        else
            skill.sourcePath = sourcePath;
        const result = generateHookDefinition(skill);
        if (!result.success || !result.definition)
            return false;
        const reparsed = JSON.parse(serializeHookDefinition(result.definition));
        const names = result.definition.hooks.map((h) => h.name);
        return (validateHookDefinition(reparsed).valid &&
            new Set(names).size === names.length &&
            result.definition.hooks.every((h) => h.timeout !== undefined && h.timeout >= 0));
    }), { numRuns: 100 });
});
/**
 * Generated matchers match the skill id / source path they were built from.
 * **Validates: Requirements 5.3**
 */
test("property - tool and file matchers match their literal source strings", () => {
    fc.assert(fc.property(skillArb, ({ id, name, sourcePath }) => {
        const skill = makeSkill({ id, name, gatekeeping: { enabled: true } });
        if (sourcePath === undefined)
            delete skill.sourcePath;
        else
            skill.sourcePath = sourcePath;
        const hooks = generateHookDefinition(skill).definition?.hooks ?? [];
        const tool = hooks.find((h) => h.trigger === "PreToolUse");
        const file = hooks.find((h) => h.trigger === "FileEdited");
        const toolOk = tool !== undefined && new RegExp(tool.matcher ?? "").test(`x_${id}_y`);
        const fileOk = sourcePath === undefined
            ? file === undefined
            : file !== undefined && new RegExp(file.matcher ?? "").test(`/abs/${sourcePath}`);
        return toolOk && fileOk;
    }), { numRuns: 100 });
});
/**
 * Validation never throws, for arbitrary JSON.
 * **Validates: Requirements 5.5**
 */
test("property - validateHookDefinition never throws on arbitrary JSON", () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => {
        const result = validateHookDefinition(value);
        return result.valid === (result.errors.length === 0);
    }), { numRuns: 100 });
});
test.run();
//# sourceMappingURL=hook_compiler.test.js.map