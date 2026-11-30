/**
 * Tests for the health reporter.
 *
 * **Validates: Requirements 12.1, 12.2, 12.3, 12.5, 12.6**
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import * as fc from "fast-check";
import { Diagnostician } from "../base/index.js";
import {
  HealthReporter,
  createNodeProbe,
  renderText,
  satisfiesVersionRange,
} from "./health_reporter.js";
import type { CommandResult, HealthProbe } from "./health_reporter.js";

const ROOT = "/proj/pkg";

interface FakeOptions {
  files?: Record<string, string>;
  /** command name -> result; commands not listed fail. */
  commands?: Record<string, Partial<CommandResult>>;
  node?: string;
  executables?: string[];
}

function fakeProbe(opts: FakeOptions = {}): HealthProbe & { calls: string[] } {
  const files = opts.files ?? {};
  const calls: string[] = [];
  return {
    calls,
    exec: async (command) => {
      calls.push(command);
      const r = opts.commands?.[command];
      if (!r) return { ok: false, stdout: "", stderr: "", error: "ENOENT" };
      return { ok: true, stdout: "", stderr: "", ...r };
    },
    readFile: async (path) => files[path],
    exists: async (path) => path in files || (opts.executables ?? []).includes(path),
    nodeVersion: () => opts.node ?? "v20.18.0",
  };
}

function pkgFiles(
  deps: Record<string, string>,
  installed: Record<string, string>,
  extra: Record<string, string> = {}
): Record<string, string> {
  const files: Record<string, string> = {
    [`${ROOT}/package.json`]: JSON.stringify({ dependencies: deps, engines: { node: ">=20.0.0" } }),
    ...extra,
  };
  for (const [name, version] of Object.entries(installed)) {
    files[`/proj/node_modules/${name}/package.json`] = JSON.stringify({ name, version });
  }
  return files;
}

const find = <T extends { component: string }>(checks: T[], name: string): T =>
  checks.find((c) => c.component === name)!;

// -- range checker ----------------------------------------------------------

test("satisfiesVersionRange handles ^, ~, exact, >= and ||", () => {
  assert.is(satisfiesVersionRange("1.4.0", "^1.2.3"), true);
  assert.is(satisfiesVersionRange("2.0.0", "^1.2.3"), false);
  assert.is(satisfiesVersionRange("1.2.2", "^1.2.3"), false);
  assert.is(satisfiesVersionRange("0.2.9", "^0.2.3"), true);
  assert.is(satisfiesVersionRange("0.3.0", "^0.2.3"), false);
  assert.is(satisfiesVersionRange("0.0.4", "^0.0.3"), false);
  assert.is(satisfiesVersionRange("1.2.9", "~1.2.3"), true);
  assert.is(satisfiesVersionRange("1.3.0", "~1.2.3"), false);
  assert.is(satisfiesVersionRange("1.9.0", "~1"), true);
  assert.is(satisfiesVersionRange("1.2.3", "1.2.3"), true);
  assert.is(satisfiesVersionRange("1.2.4", "1.2.3"), false);
  assert.is(satisfiesVersionRange("1.2.4", "1.2.x"), true);
  assert.is(satisfiesVersionRange("20.18.0", ">=20.0.0"), true);
  assert.is(satisfiesVersionRange("18.0.0", ">=20.0.0"), false);
  assert.is(satisfiesVersionRange("1.5.0", ">=1.0.0 <2.0.0"), true);
  assert.is(satisfiesVersionRange("3.0.0", "^1.0.0 || ^3.0.0"), true);
  assert.is(satisfiesVersionRange("5.6.3-beta.1", "^5.6.0"), true);
  assert.is(satisfiesVersionRange("v22.1.0", ">= 20"), true);
});

test("satisfiesVersionRange returns undefined for ranges it cannot interpret", () => {
  assert.is(satisfiesVersionRange("1.0.0", "latest"), undefined);
  assert.is(satisfiesVersionRange("1.0.0", "github:user/repo"), undefined);
  assert.is(satisfiesVersionRange("not-a-version", "^1.0.0"), undefined);
});

test("property: a version satisfies ^, ~, exact and >= ranges built from itself", () => {
  const n = fc.integer({ min: 0, max: 50 });
  fc.assert(
    fc.property(n, n, n, (a, b, c) => {
      const v = `${a}.${b}.${c}`;
      assert.is(satisfiesVersionRange(v, `^${v}`), true);
      assert.is(satisfiesVersionRange(v, `~${v}`), true);
      assert.is(satisfiesVersionRange(v, v), true);
      assert.is(satisfiesVersionRange(v, `>=${v}`), true);
      assert.is(satisfiesVersionRange(`${a}.${b}.${c + 1}`, v), false);
      assert.is(satisfiesVersionRange(`${a + 1}.0.0`, `^${v}`), false);
    }),
    { numRuns: 100 }
  );
});

// -- reporter ---------------------------------------------------------------

test("HealthReporter is a Diagnostician and diagnose() returns a DoctorReport", async () => {
  const reporter = new HealthReporter({ root: ROOT, probe: fakeProbe() });
  assert.ok(reporter instanceof Diagnostician);
  const report = await reporter.diagnose();
  assert.is(typeof report.healthy, "boolean");
  assert.is(typeof report.timestamp, "string");
  assert.equal(
    report.checks.map((c) => c.component),
    ["python-environment", "node-environment", "typescript", "installed-packages"]
  );
});

test("healthy environment produces a healthy report with versions", async () => {
  const probe = fakeProbe({
    files: {
      ...pkgFiles({ "left-pad": "^1.3.0" }, { "left-pad": "1.3.2", typescript: "5.6.3" }),
      "/proj/.python-version": "3.12\n",
      "/proj/.nvmrc": "20.18.0\n",
    },
    commands: { python3: { stdout: "Python 3.12.4\n" } },
  });
  const report = await new HealthReporter({ root: ROOT, probe }).generateReport();
  assert.is(report.healthy, true)
  assert.equal(report.counts, { total: 4, passed: 4, failed: 0 });
  assert.equal(report.issues, []);
  assert.equal(report.environment, { node: "v20.18.0", python: "3.12.4", typescript: "5.6.3" });
  assert.equal(report.packages, [
    { name: "left-pad", range: "^1.3.0", dev: false, status: "ok", installed: "1.3.2" },
  ]);
  const text = renderText(report);
  assert.match(text, "HEALTHY");
  assert.match(text, "left-pad: 1.3.2");
});

test("Python falls back to `python` and reads stderr (Python 2 style output)", async () => {
  const probe = fakeProbe({ commands: { python: { stderr: "Python 3.11.9\n" } } });
  const report = await new HealthReporter({ root: ROOT, probe }).generateReport();
  assert.equal(probe.calls.slice(0, 2), ["python3", "python"]);
  assert.is(report.environment.python, "3.11.9");
  assert.is(find(report.checks, "python-environment").healthy, true);
});

test("missing Python is reported with remediation", async () => {
  const probe = fakeProbe({ files: { "/proj/.python-version": "3.12\n" } });
  const report = await new HealthReporter({ root: ROOT, probe }).generateReport();
  const py = find(report.checks, "python-environment");
  assert.is(py.healthy, false);
  assert.match(py.error!, "not found");
  assert.match(py.remediation!, "3.12");
  assert.is(report.healthy, false);
  assert.is(report.issues.find((i) => i.component === "python-environment")?.remediation, py.remediation);
});

test("Python version mismatch with .python-version is reported", async () => {
  const probe = fakeProbe({
    files: { "/proj/.python-version": "3.12\n" },
    commands: { python3: { stdout: "Python 3.9.18" } },
  });
  const py = find((await new HealthReporter({ root: ROOT, probe }).diagnose()).checks, "python-environment");
  assert.is(py.healthy, false);
  assert.match(py.error!, "3.9.18");
  assert.match(py.remediation!, "pyenv");
});

test("Python 2 fails when there is no .python-version", async () => {
  const probe = fakeProbe({ commands: { python3: { stderr: "Python 2.7.18" } } });
  const py = find((await new HealthReporter({ root: ROOT, probe }).diagnose()).checks, "python-environment");
  assert.is(py.healthy, false);
});

test("Node version is compared with engines.node and .nvmrc", async () => {
  const files = { ...pkgFiles({}, {}), "/proj/.nvmrc": "v20\n" };
  const tooOld = find(
    (await new HealthReporter({ root: ROOT, probe: fakeProbe({ files, node: "v18.19.0" }) }).diagnose()).checks,
    "node-environment"
  );
  assert.is(tooOld.healthy, false);
  assert.match(tooOld.error!, "engines.node");
  assert.match(tooOld.error!, ".nvmrc");
  assert.match(tooOld.remediation!, "nvm");

  const wrongMajor = find(
    (await new HealthReporter({ root: ROOT, probe: fakeProbe({ files, node: "v22.1.0" }) }).diagnose()).checks,
    "node-environment"
  );
  assert.is(wrongMajor.healthy, false);
  assert.match(wrongMajor.error!, ".nvmrc");

  const ok = find(
    (await new HealthReporter({ root: ROOT, probe: fakeProbe({ files, node: "v20.5.0" }) }).diagnose()).checks,
    "node-environment"
  );
  assert.is(ok.healthy, true);
});

test("TypeScript is detected via the tsc binary or the package, and reported when absent", async () => {
  const viaBin = fakeProbe({ files: pkgFiles({}, {}), executables: ["/proj/node_modules/.bin/tsc"] });
  assert.is(find((await new HealthReporter({ root: ROOT, probe: viaBin }).diagnose()).checks, "typescript").healthy, true);

  const viaPkg = fakeProbe({ files: pkgFiles({}, { typescript: "5.6.3" }) });
  assert.is(find((await new HealthReporter({ root: ROOT, probe: viaPkg }).diagnose()).checks, "typescript").healthy, true);

  const none = fakeProbe({ files: pkgFiles({}, {}) });
  const ts = find((await new HealthReporter({ root: ROOT, probe: none }).diagnose()).checks, "typescript");
  assert.is(ts.healthy, false);
  assert.match(ts.remediation!, "npm install");
});

test("missing and mismatched packages are reported with remediation", async () => {
  const probe = fakeProbe({
    files: {
      [`${ROOT}/package.json`]: JSON.stringify({
        dependencies: { alpha: "^2.0.0", beta: "~1.2.0", gamma: "latest" },
        devDependencies: { delta: ">=3.0.0" },
      }),
      "/proj/node_modules/alpha/package.json": JSON.stringify({ version: "1.9.0" }),
      "/proj/node_modules/beta/package.json": JSON.stringify({ version: "1.2.7" }),
      "/proj/node_modules/gamma/package.json": JSON.stringify({ version: "9.0.0" }),
    },
  });
  const report = await new HealthReporter({ root: ROOT, probe }).generateReport();
  const pkgs = find(report.checks, "installed-packages");
  assert.is(pkgs.healthy, false);
  assert.match(pkgs.error!, "alpha 1.9.0 (needs ^2.0.0)");
  assert.match(pkgs.error!, "delta@>=3.0.0");
  assert.not.match(pkgs.error!, "beta");
  assert.not.match(pkgs.error!, "gamma");
  assert.match(pkgs.remediation!, "npm install");
  assert.equal(
    report.packages.map((p) => [p.name, p.status]),
    [["alpha", "mismatch"], ["beta", "ok"], ["gamma", "unchecked"], ["delta", "missing"]]
  );
  assert.is(report.packages[3]!.dev, true);
  const text = renderText(report);
  assert.match(text, "UNHEALTHY");
  assert.match(text, "Fix:");
});

test("missing or invalid package.json is reported", async () => {
  const none = await new HealthReporter({ root: ROOT, probe: fakeProbe() }).diagnose();
  assert.match(find(none.checks, "installed-packages").error!, "No package.json");
  const bad = await new HealthReporter({
    root: ROOT,
    probe: fakeProbe({ files: { [`${ROOT}/package.json`]: "{nope" } }),
  }).diagnose();
  assert.match(find(bad.checks, "installed-packages").error!, "not valid JSON");
});

test("extra checks are appended and failures in them are reported", async () => {
  const withExtra = await new HealthReporter({
    root: ROOT,
    probe: fakeProbe(),
    extraChecks: async () => [
      { component: "config", healthy: false, error: "bad config", remediation: "fix config" },
    ],
  }).generateReport();
  assert.is(withExtra.checks.length, 5);
  const issue = withExtra.issues.find((i) => i.component === "config");
  assert.equal(issue, { component: "config", error: "bad config", remediation: "fix config" });

  const throwing = await new HealthReporter({
    root: ROOT,
    probe: fakeProbe(),
    extraChecks: async () => {
      throw new Error("boom");
    },
  }).diagnose();
  const extra = find(throwing.checks, "extra-checks");
  assert.is(extra.healthy, false);
  assert.match(extra.error!, "boom");
});

test("an unexpected exception inside a check becomes a failing check with remediation", async () => {
  const probe = fakeProbe();
  probe.readFile = async () => {
    throw new Error("EACCES");
  };
  const report = await new HealthReporter({ root: ROOT, probe }).diagnose();
  const py = find(report.checks, "python-environment");
  assert.is(py.healthy, false);
  assert.match(py.error!, "EACCES");
  assert.ok(py.remediation);
});

test("property: counts and issues are consistent with the checks", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.record({ healthy: fc.boolean(), name: fc.string({ minLength: 1, maxLength: 8 }) }), { maxLength: 6 }),
      async (extras) => {
        const report = await new HealthReporter({
          root: ROOT,
          probe: fakeProbe(),
          extraChecks: async () => extras.map((e) => ({ component: e.name, healthy: e.healthy, error: "e" })),
        }).generateReport();
        const failed = report.checks.filter((c) => !c.healthy).length;
        assert.is(report.counts.total, report.checks.length);
        assert.is(report.counts.failed, failed);
        assert.is(report.counts.passed, report.checks.length - failed);
        assert.is(report.issues.length, failed);
        assert.is(report.healthy, failed === 0);
      }
    ),
    { numRuns: 25 }
  );
});

// -- integration against the real environment --------------------------------

test("real environment: report is well formed (Python may be absent)", async () => {
  const report = await new HealthReporter({ root: process.cwd(), probe: createNodeProbe() }).generateReport();
  assert.equal(
    report.checks.slice(0, 4).map((c) => c.component),
    ["python-environment", "node-environment", "typescript", "installed-packages"]
  );
  assert.is(report.environment.node, process.version);
  for (const check of report.checks) {
    if (!check.healthy) assert.ok(check.remediation, `${check.component} needs remediation`);
  }
  assert.is(report.counts.total, report.checks.length);
  assert.match(renderText(report), "Ecosystem health:");
});

test.run();
