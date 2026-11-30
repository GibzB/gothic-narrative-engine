/**
 * Tests for the Config Validator.
 *
 * Covers:
 * - JSON syntax errors with line and column
 * - Hook definition structure, including the PostFileSave trigger finding
 * - `.kiro/hooks/` directory structure (missing, empty, unexpected entries)
 * - `.kiro/settings/mcp.json` structure
 * - Never throwing, and the base Validator integration
 *
 * Every test works in a temp directory; no real `.kiro/` directory is touched.
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import fc from "fast-check";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ConfigIssueCode, ConfigValidator } from "./config_validator.js";
const validator = new ConfigValidator();
/** Create a temp workspace holding `files` (relative path to content), run `fn`, then delete it. */
async function withWorkspace(files, fn, dirs = []) {
    const root = await mkdtemp(join(tmpdir(), "skillforge-config-validator-"));
    try {
        for (const dir of dirs) {
            await mkdir(join(root, dir), { recursive: true });
        }
        for (const [relative, content] of Object.entries(files)) {
            const full = join(root, relative);
            await mkdir(dirname(full), { recursive: true });
            await writeFile(full, content, "utf8");
        }
        return await fn(root);
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
}
function goodHook(overrides = {}) {
    return {
        name: "Lint on save",
        trigger: "FileEdited",
        matcher: ".*\\.ts$",
        action: { type: "command", command: "npm run lint" },
        ...overrides,
    };
}
function hookFile(hooks = [goodHook()]) {
    return JSON.stringify({ version: "v1", hooks }, null, 2);
}
function codes(report) {
    return report.issues.map((issue) => issue.code);
}
function find(report, code) {
    const issue = report.issues.find((i) => i.code === code);
    assert.ok(issue, `expected an issue with code ${code}, got: ${codes(report).join(", ") || "none"}`);
    return issue;
}
function lineOf(text, needle) {
    return text.split("\n").findIndex((l) => l.includes(needle)) + 1;
}
// ----------------------------------------------------------------------------
// Valid workspace
// ----------------------------------------------------------------------------
test("a workspace with a valid hook and mcp.json has no issues", async () => {
    const mcp = JSON.stringify({
        mcpServers: { demo: { command: "npx", args: ["-y", "demo"], env: { A: "b" }, disabled: false } },
    });
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile(), ".kiro/settings/mcp.json": mcp }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.equal(report, { valid: true, issues: [] });
    });
});
// ----------------------------------------------------------------------------
// Directory structure
// ----------------------------------------------------------------------------
test("a missing .kiro/hooks directory is a warning, not an error", async () => {
    await withWorkspace({}, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, true);
        assert.is(report.issues.length, 1);
        const issue = find(report, ConfigIssueCode.HOOKS_DIR_MISSING);
        assert.is(issue.severity, "warning");
        assert.is(issue.file, join(root, ".kiro", "hooks"));
        assert.ok(issue.remediation.length > 0);
    });
});
test("an empty .kiro/hooks directory is informational", async () => {
    await withWorkspace({}, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, true);
        assert.equal(codes(report), [ConfigIssueCode.HOOKS_DIR_EMPTY]);
        assert.is(report.issues[0]?.severity, "info");
    }, [".kiro/hooks"]);
});
test("non-json files and subdirectories in hooks/ are warnings; OS files are ignored", async () => {
    await withWorkspace({
        ".kiro/hooks/lint.json": hookFile(),
        ".kiro/hooks/notes.md": "# notes",
        ".kiro/hooks/.DS_Store": "x",
    }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, true);
        assert.equal(codes(report), [
            ConfigIssueCode.HOOKS_UNEXPECTED_DIRECTORY,
            ConfigIssueCode.HOOKS_UNEXPECTED_FILE,
        ]);
        assert.ok(report.issues.every((i) => i.severity === "warning"));
        assert.is(report.issues[1]?.file, join(root, ".kiro", "hooks", "notes.md"));
    }, [".kiro/hooks/nested"]);
});
test("a file named .kiro/hooks is an error", async () => {
    await withWorkspace({ ".kiro/hooks": "not a directory" }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(find(report, ConfigIssueCode.HOOKS_DIR_NOT_DIRECTORY).severity, "error");
    });
});
// ----------------------------------------------------------------------------
// JSON syntax
// ----------------------------------------------------------------------------
test("a JSON syntax error in a hook file reports line and column", async () => {
    const text = '{\n  "version": "v1",\n  "hooks": [\n  ],\n}';
    await withWorkspace({ ".kiro/hooks/bad.json": text }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        const issue = find(report, ConfigIssueCode.JSON_SYNTAX);
        assert.is(issue.severity, "error");
        assert.is(issue.line, 5);
        assert.is(issue.column, 1);
        assert.is(issue.file, join(root, ".kiro", "hooks", "bad.json"));
        assert.ok(issue.remediation.length > 0);
        assert.is(report.issues.length, 1, "structure checks are skipped after a syntax error");
    });
});
test("an empty hook file is a syntax error", async () => {
    await withWorkspace({ ".kiro/hooks/empty.json": "" }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(find(report, ConfigIssueCode.JSON_SYNTAX).line, 1);
    });
});
test("a byte order mark gets a specific remediation", async () => {
    await withWorkspace({ ".kiro/hooks/bom.json": `\uFEFF${hookFile()}` }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.match(find(report, ConfigIssueCode.JSON_SYNTAX).remediation, /byte order mark/);
    });
});
// ----------------------------------------------------------------------------
// Hook structure
// ----------------------------------------------------------------------------
test("trigger PostFileSave is reported with a FileEdited hint and the right line", async () => {
    const text = hookFile([goodHook({ trigger: "PostFileSave" })]);
    await withWorkspace({ ".kiro/hooks/save.json": text }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(report.issues.length, 1);
        const issue = find(report, ConfigIssueCode.HOOK_POST_FILE_SAVE_TRIGGER);
        assert.is(issue.severity, "error");
        assert.is(issue.line, lineOf(text, '"trigger"'));
        assert.match(issue.message, /FileEdited/);
        assert.match(issue.remediation, /FileEdited/);
    });
});
test("hook structure errors point at the line in the original file", async () => {
    const text = hookFile([goodHook({ action: { type: "command" } })]);
    await withWorkspace({ ".kiro/hooks/nocmd.json": text }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        const issue = find(report, "HOOK_MISSING_COMMAND");
        assert.is(issue.line, lineOf(text, '"action"'));
        assert.ok(issue.remediation.length > 0);
    });
});
test("hook warnings do not make the workspace invalid", async () => {
    const text = hookFile([goodHook({ colour: "red" })]);
    await withWorkspace({ ".kiro/hooks/extra.json": text }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, true);
        const issue = find(report, "HOOK_UNKNOWN_PROPERTY");
        assert.is(issue.severity, "warning");
        assert.is(issue.line, lineOf(text, '"colour"'));
    });
});
test("a hook file that is not an object is an error", async () => {
    await withWorkspace({ ".kiro/hooks/arr.json": "[]" }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(find(report, "HOOK_INVALID_TYPE").line, 1);
    });
});
test("each hook file is reported separately", async () => {
    await withWorkspace({ ".kiro/hooks/a.json": hookFile(), ".kiro/hooks/b.json": "{", ".kiro/hooks/c.json": "{}" }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        const files = new Set(report.issues.map((i) => i.file));
        assert.equal(files, new Set([join(root, ".kiro/hooks/b.json"), join(root, ".kiro/hooks/c.json")]));
    });
});
// ----------------------------------------------------------------------------
// mcp.json
// ----------------------------------------------------------------------------
test("mcp.json is optional", async () => {
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile() }, async (root) => {
        assert.equal(await validator.validateWorkspace(root), { valid: true, issues: [] });
    });
});
test("mcp.json with a syntax error reports line and column", async () => {
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile(), ".kiro/settings/mcp.json": '{\n  "mcpServers": {,}\n}' }, async (root) => {
        const report = await validator.validateWorkspace(root);
        const issue = find(report, ConfigIssueCode.JSON_SYNTAX);
        assert.is(issue.file, join(root, ".kiro", "settings", "mcp.json"));
        assert.is(issue.line, 2);
        assert.is(issue.column, 18);
    });
});
test("mcp.json without mcpServers is an error", async () => {
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile(), ".kiro/settings/mcp.json": "{}" }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(find(report, ConfigIssueCode.MCP_MISSING_SERVERS).severity, "error");
    });
});
test("mcp.json server entries are checked field by field", async () => {
    const mcp = JSON.stringify({
        mcpServers: {
            nocommand: { args: [] },
            badargs: { command: "x", args: ["ok", 1] },
            notarray: { command: "x", args: "nope" },
            badenv: { command: "x", env: [] },
            baddisabled: { command: "x", disabled: "yes" },
            emptycommand: { command: "  " },
            notobject: 5,
            remote: { url: "https://example.com/mcp" },
            fine: { command: "x" },
        },
    }, null, 2);
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile(), ".kiro/settings/mcp.json": mcp }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        const byLine = new Map(report.issues.map((i) => [i.message.split(" ")[0], i]));
        assert.is(find(report, ConfigIssueCode.MCP_MISSING_COMMAND).line, lineOf(mcp, '"nocommand"'));
        assert.match(byLine.get("mcpServers.badargs.args[1]")?.message ?? "", /must be a string/);
        assert.is(byLine.get("mcpServers.badargs.args[1]")?.line, lineOf(mcp, '"badargs"') + 4);
        assert.match(byLine.get("mcpServers.notarray.args")?.message ?? "", /array of strings/);
        assert.match(byLine.get("mcpServers.badenv.env")?.message ?? "", /object/);
        assert.match(byLine.get("mcpServers.baddisabled.disabled")?.message ?? "", /true or false/);
        assert.match(byLine.get("mcpServers.emptycommand.command")?.message ?? "", /non-empty/);
        assert.match(byLine.get("mcpServers.notobject")?.message ?? "", /must be an object/);
        const remote = find(report, ConfigIssueCode.MCP_URL_ONLY_SERVER);
        assert.is(remote.severity, "warning");
        assert.is(report.issues.filter((i) => i.severity === "error").length, 7);
        assert.is(report.issues.length, 8);
        assert.not.ok(report.issues.some((i) => i.message.startsWith("mcpServers.fine")));
    });
});
// ----------------------------------------------------------------------------
// Robustness and base class
// ----------------------------------------------------------------------------
test("bad input becomes an issue and never throws", async () => {
    for (const input of ["", "   ", undefined, null, 42, {}]) {
        const report = await validator.validateWorkspace(input);
        assert.is(report.valid, false);
        assert.is(report.issues[0]?.code, ConfigIssueCode.INVALID_ROOT);
    }
});
test("a directory named like a hook file is reported as unexpected, not a crash", async () => {
    await withWorkspace({}, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, true);
        assert.ok(codes(report).includes(ConfigIssueCode.HOOKS_UNEXPECTED_DIRECTORY));
    }, [".kiro/hooks/dir.json"]);
});
test("an mcp.json that is a directory is an I/O error", async () => {
    await withWorkspace({ ".kiro/hooks/lint.json": hookFile() }, async (root) => {
        const report = await validator.validateWorkspace(root);
        assert.is(report.valid, false);
        assert.is(find(report, ConfigIssueCode.IO_ERROR).file, join(root, ".kiro", "settings", "mcp.json"));
    }, [".kiro/settings/mcp.json"]);
});
test("validate() from the base Validator maps issues to errors and warnings", async () => {
    await withWorkspace({ ".kiro/hooks/save.json": hookFile([goodHook({ trigger: "PostFileSave" })]), ".kiro/hooks/x.txt": "" }, async (root) => {
        const result = await validator.validate(root);
        assert.is(result.valid, false);
        assert.is(result.errors?.length, 1);
        assert.is(result.errors?.[0]?.code, ConfigIssueCode.HOOK_POST_FILE_SAVE_TRIGGER);
        assert.is(typeof result.errors?.[0]?.lineNumber, "number");
        assert.is(result.warnings?.length, 1);
        assert.is(result.warnings?.[0]?.code, ConfigIssueCode.HOOKS_UNEXPECTED_FILE);
    });
    assert.is(await validator.isValid("/definitely/not/a/real/workspace-dir"), true);
});
// ----------------------------------------------------------------------------
// Properties
// ----------------------------------------------------------------------------
test("property: any hook file content yields well-formed issues and no throw", async () => {
    await fc.assert(fc.asyncProperty(fc.string({ maxLength: 200 }), async (content) => {
        await withWorkspace({ ".kiro/hooks/any.json": content }, async (root) => {
            const report = await validator.validateWorkspace(root);
            assert.is(report.valid, !report.issues.some((i) => i.severity === "error"));
            for (const issue of report.issues) {
                assert.ok(["error", "warning", "info"].includes(issue.severity));
                assert.ok(issue.code.length > 0 && issue.message.length > 0 && issue.remediation.length > 0);
                if (issue.line !== undefined)
                    assert.ok(issue.line >= 1);
            }
        });
    }), { numRuns: 25 });
});
test("property: syntactically valid JSON never gets a syntax issue", async () => {
    await fc.assert(fc.asyncProperty(fc.json(), async (content) => {
        await withWorkspace({ ".kiro/hooks/any.json": content }, async (root) => {
            const report = await validator.validateWorkspace(root);
            assert.not.ok(codes(report).includes(ConfigIssueCode.JSON_SYNTAX));
        });
    }), { numRuns: 25 });
});
test.run();
//# sourceMappingURL=config_validator.test.js.map