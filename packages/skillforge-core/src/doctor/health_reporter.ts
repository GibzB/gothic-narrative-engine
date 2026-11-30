/**
 * Health reporter for the SkillForge ecosystem.
 *
 * Checks the Python environment, the Node/TypeScript environment and the
 * installed npm packages, and produces a summarized report with remediation
 * guidance for every failing check.
 *
 * Environment access goes through a {@link HealthProbe} so tests can run
 * without depending on the real machine.
 *
 * @module skillforge-core/doctor/health_reporter
 * Requirements: 12.1, 12.2, 12.3, 12.5, 12.6
 */
import { execFile } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Diagnostician } from "../base/index.js";
import type { DoctorReport, HealthCheckResult } from "../types/index.js";

// ---------------------------------------------------------------------------
// Probe
// ---------------------------------------------------------------------------

/** Result of running an external command. */
export interface CommandResult {
  /** True when the command ran and exited with status 0. */
  ok: boolean;
  stdout: string;
  stderr: string;
  /** Spawn / timeout / exit error message when `ok` is false. */
  error?: string;
}

/** Access to the outside world used by the health checks. */
export interface HealthProbe {
  /** Run a command without a shell. Must not throw. */
  exec(command: string, args: readonly string[], timeoutMs: number): Promise<CommandResult>;
  /** Read a UTF-8 text file; `undefined` when it cannot be read. */
  readFile(path: string): Promise<string | undefined>;
  /** Whether a file or directory exists. */
  exists(path: string): Promise<boolean>;
  /** Node version string such as `v20.18.0`. */
  nodeVersion(): string;
}

/** Probe backed by the real machine. */
export function createNodeProbe(): HealthProbe {
  return {
    exec: (command, args, timeoutMs) =>
      new Promise<CommandResult>((done) => {
        try {
          execFile(command, [...args], { timeout: timeoutMs, encoding: "utf8" }, (err, stdout, stderr) => {
            if (err) {
              done({ ok: false, stdout: stdout ?? "", stderr: stderr ?? "", error: err.message });
            } else {
              done({ ok: true, stdout, stderr });
            }
          });
        } catch (err) {
          done({ ok: false, stdout: "", stderr: "", error: err instanceof Error ? err.message : String(err) });
        }
      }),
    readFile: async (path) => {
      try {
        return await readFile(path, "utf8");
      } catch {
        return undefined;
      }
    },
    exists: async (path) => {
      try {
        await access(path);
        return true;
      } catch {
        return false;
      }
    },
    nodeVersion: () => process.version,
  };
}

// ---------------------------------------------------------------------------
// Minimal version / range handling (no semver dependency)
// ---------------------------------------------------------------------------

type Triple = readonly [number, number, number];

/** Parse `1.2.3`, `v1.2.3` or `1.2.3-beta.1` into numbers (prerelease ignored). */
export function parseVersion(version: string): Triple | undefined {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)/.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

function cmp(a: Triple, b: Triple): number {
  for (let i = 0; i < 3; i++) {
    const d = a[i]! - b[i]!;
    if (d !== 0) return d;
  }
  return 0;
}

const COMPARATOR =
  /^(\^|~|>=|<=|>|<|=)?v?(\d+|[xX*])?(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

type Predicate = (v: Triple) => boolean;

function parseComparator(token: string): Predicate | undefined {
  const m = COMPARATOR.exec(token);
  if (!m) return undefined;
  const op = m[1] ?? "";
  const num = (s: string | undefined): number | undefined =>
    s === undefined || /^[xX*]$/.test(s) ? undefined : Number(s);
  const major = num(m[2]);
  const minor = num(m[3]);
  let patch = num(m[4]);
  if (major === undefined) return () => true; // `*`, `x`
  if (minor === undefined) patch = undefined;
  const lower: Triple = [major, minor ?? 0, patch ?? 0];
  const nextMajor: Triple = [major + 1, 0, 0];
  const nextMinor: Triple = [major, (minor ?? 0) + 1, 0];
  const between = (lo: Triple, hi: Triple): Predicate => (v) => cmp(v, lo) >= 0 && cmp(v, hi) < 0;
  // Upper bound (exclusive) that covers the partial version, e.g. `1.2` -> `1.3.0`.
  const partialEnd = minor === undefined ? nextMajor : nextMinor;
  switch (op) {
    case "":
    case "=":
      return patch === undefined ? between(lower, partialEnd) : (v) => cmp(v, lower) === 0;
    case "^": {
      let upper: Triple;
      if (major > 0 || minor === undefined) upper = nextMajor;
      else if (minor > 0 || patch === undefined) upper = nextMinor;
      else upper = [0, 0, patch + 1];
      return between(lower, upper);
    }
    case "~":
      return between(lower, partialEnd);
    case ">=":
      return (v) => cmp(v, lower) >= 0;
    case ">":
      return patch === undefined ? (v) => cmp(v, partialEnd) >= 0 : (v) => cmp(v, lower) > 0;
    case "<=":
      return patch === undefined ? (v) => cmp(v, partialEnd) < 0 : (v) => cmp(v, lower) <= 0;
    case "<":
      return (v) => cmp(v, lower) < 0;
    default:
      return undefined;
  }
}

/**
 * Check a version against an npm-style range. Supports `^`, `~`, exact,
 * `>=`, `>`, `<=`, `<`, `x`/`*` wildcards, space-separated comparators (AND)
 * and `||` (OR).
 *
 * @returns `true`/`false`, or `undefined` when the range or version cannot be
 *          interpreted (tags, URLs, hyphen ranges, ...).
 */
export function satisfiesVersionRange(version: string, range: string): boolean | undefined {
  const v = parseVersion(version);
  if (!v) return undefined;
  const normalized = range.trim().replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1");
  if (normalized === "") return true;
  const sets: Predicate[][] = [];
  for (const part of normalized.split("||")) {
    const tokens = part.trim().split(/\s+/).filter((t) => t !== "");
    const predicates: Predicate[] = [];
    for (const token of tokens.length > 0 ? tokens : ["*"]) {
      const p = parseComparator(token);
      if (!p) return undefined;
      predicates.push(p);
    }
    sets.push(predicates);
  }
  return sets.some((set) => set.every((p) => p(v)));
}

// ---------------------------------------------------------------------------
// Report types
// ---------------------------------------------------------------------------

/** State of one declared dependency. */
export interface PackageStatus {
  name: string;
  /** Declared range from package.json. */
  range: string;
  /** Installed version, when found. */
  installed?: string;
  /** `unchecked` means the range could not be interpreted (tag, URL, workspace, ...). */
  status: "ok" | "missing" | "mismatch" | "unchecked";
  dev: boolean;
}

/** One failing check with its guidance. */
export interface HealthIssue {
  component: string;
  error: string;
  remediation?: string;
}

/** Detected environment versions. */
export interface EnvironmentSummary {
  node: string;
  python?: string;
  typescript?: string;
}

/** Doctor report extended with a summary. */
export interface HealthSummaryReport extends DoctorReport {
  counts: { total: number; passed: number; failed: number };
  issues: HealthIssue[];
  environment: EnvironmentSummary;
  packages: PackageStatus[];
}

/** Options for {@link HealthReporter}. */
export interface HealthReporterOptions {
  /** Directory of the package to inspect. Defaults to `process.cwd()`. */
  root?: string;
  /** Environment access. Defaults to the real machine. */
  probe?: HealthProbe;
  /** Timeout for each external command in ms. Defaults to 5000. */
  commandTimeoutMs?: number;
  /** Extra checks to include, e.g. the config validator's results. */
  extraChecks?: () => Promise<HealthCheckResult[]>;
}

// ---------------------------------------------------------------------------
// Reporter
// ---------------------------------------------------------------------------

const PYTHON_VERSION_RE = /Python\s+(\d+)\.(\d+)(?:\.(\d+))?/i;
const DEFAULT_TIMEOUT_MS = 5000;

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: { node?: string };
}

/**
 * Checks Python, Node/TypeScript and installed packages, and summarizes the
 * results with remediation guidance.
 */
export class HealthReporter extends Diagnostician {
  protected readonly diagnosticianId = "health-reporter";
  protected readonly diagnosticianName = "HealthReporter";

  private readonly root: string;
  private readonly probe: HealthProbe;
  private readonly timeoutMs: number;
  private readonly extraChecks: (() => Promise<HealthCheckResult[]>) | undefined;
  private environment: EnvironmentSummary;
  private packages: PackageStatus[] = [];

  constructor(options: HealthReporterOptions = {}) {
    super();
    this.root = resolve(options.root ?? process.cwd());
    this.probe = options.probe ?? createNodeProbe();
    this.timeoutMs = options.commandTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.extraChecks = options.extraChecks;
    this.environment = { node: this.probe.nodeVersion() };
  }

  /** Run all checks and return the summarized report. */
  public async generateReport(): Promise<HealthSummaryReport> {
    const report = await this.diagnose();
    return summarizeReport(report, this.environment, this.packages);
  }

  protected async runChecks(): Promise<HealthCheckResult[]> {
    this.environment = { node: this.probe.nodeVersion() };
    this.packages = [];
    const checks: HealthCheckResult[] = [];
    checks.push(await this.guard("python-environment", () => this.checkPython()));
    checks.push(await this.guard("node-environment", () => this.checkNode()));
    checks.push(await this.guard("typescript", () => this.checkTypeScript()));
    checks.push(await this.guard("installed-packages", () => this.checkPackages()));
    if (this.extraChecks) {
      try {
        checks.push(...(await this.extraChecks()));
      } catch (err) {
        checks.push({
          component: "extra-checks",
          healthy: false,
          error: `Additional checks failed to run: ${errorMessage(err)}`,
          remediation: "Fix the error above and run the health report again.",
        });
      }
    }
    return checks;
  }

  /** Turn an unexpected exception inside a check into a failing result. */
  private async guard(component: string, run: () => Promise<HealthCheckResult>): Promise<HealthCheckResult> {
    try {
      return await run();
    } catch (err) {
      return {
        component,
        healthy: false,
        error: `Check could not complete: ${errorMessage(err)}`,
        remediation: "Verify file permissions and that the project directory is readable, then retry.",
      };
    }
  }

  // -- file helpers ---------------------------------------------------------

  /** Find `relative` in `root` or any parent directory. */
  private async findUp(relative: string): Promise<{ path: string; content: string } | undefined> {
    let dir = this.root;
    for (;;) {
      const path = join(dir, relative);
      const content = await this.probe.readFile(path);
      if (content !== undefined) return { path, content };
      const parent = dirname(dir);
      if (parent === dir) return undefined;
      dir = parent;
    }
  }

  private async readPackageJson(): Promise<PackageJson | undefined | "invalid"> {
    const raw = await this.probe.readFile(join(this.root, "package.json"));
    if (raw === undefined) return undefined;
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed !== null && typeof parsed === "object" ? (parsed as PackageJson) : "invalid";
    } catch {
      return "invalid";
    }
  }

  private async installedVersion(name: string): Promise<string | undefined> {
    const found = await this.findUp(join("node_modules", name, "package.json"));
    if (!found) return undefined;
    try {
      const v = (JSON.parse(found.content) as { version?: unknown }).version;
      return typeof v === "string" ? v : undefined;
    } catch {
      return undefined;
    }
  }

  // -- Python (Req 12.1) ----------------------------------------------------

  private async checkPython(): Promise<HealthCheckResult> {
    const component = "python-environment";
    const required = await this.findUp(".python-version");
    const requirement = required ? parseRequirement(required.content) : undefined;

    let detected: { version: string; major: number; minor: number; command: string } | undefined;
    for (const command of ["python3", "python"]) {
      const result = await this.probe.exec(command, ["--version"], this.timeoutMs);
      const m = result.ok ? PYTHON_VERSION_RE.exec(`${result.stdout}\n${result.stderr}`) : null;
      if (m) {
        detected = {
          version: `${m[1]}.${m[2]}${m[3] !== undefined ? `.${m[3]}` : ""}`,
          major: Number(m[1]),
          minor: Number(m[2]),
          command,
        };
        break;
      }
    }

    const wanted = requirement ? requirement.join(".") : "3.x";
    if (!detected) {
      return {
        component,
        healthy: false,
        error: `Python was not found (tried "python3 --version" and "python --version")`,
        remediation: `Install Python ${wanted} and make sure "python3" is on your PATH (for example "pyenv install ${wanted}" or "brew install python@${requirement ? requirement.slice(0, 2).join(".") : "3"}").`,
      };
    }
    this.environment.python = detected.version;

    const matches = requirement
      ? requirement[0] === detected.major && (requirement[1] === undefined || requirement[1] === detected.minor)
      : detected.major >= 3;
    if (!matches) {
      return {
        component,
        healthy: false,
        error: `Python ${detected.version} (from "${detected.command}") does not match the required ${wanted}${required ? ` (${required.path})` : ""}`,
        remediation: `Install Python ${wanted} and make it the active interpreter (for example "pyenv install ${wanted} && pyenv local ${wanted}").`,
      };
    }
    return { component, healthy: true };
  }

  // -- Node (Req 12.2) ------------------------------------------------------

  private async checkNode(): Promise<HealthCheckResult> {
    const component = "node-environment";
    const nodeVersion = this.probe.nodeVersion();
    const problems: string[] = [];
    const fixes: string[] = [];

    const pkg = await this.readPackageJson();
    const engine = pkg && pkg !== "invalid" ? pkg.engines?.node : undefined;
    if (typeof engine === "string") {
      if (satisfiesVersionRange(nodeVersion, engine) === false) {
        problems.push(`Node ${nodeVersion} does not satisfy engines.node "${engine}" in package.json`);
        fixes.push(`Install a Node version matching "${engine}" (for example "nvm install" or "nvm use").`);
      }
    }

    const nvmrc = await this.findUp(".nvmrc");
    const wantedMajor = nvmrc ? /^\s*v?(\d+)/.exec(nvmrc.content)?.[1] : undefined;
    const current = parseVersion(nodeVersion);
    if (nvmrc && wantedMajor !== undefined && current && current[0] !== Number(wantedMajor)) {
      const wanted = nvmrc.content.trim();
      problems.push(`Node ${nodeVersion} does not match the major version in .nvmrc (${wanted})`);
      fixes.push(`Run "nvm install ${wanted} && nvm use ${wanted}".`);
    }

    if (problems.length === 0) return { component, healthy: true };
    return { component, healthy: false, error: problems.join("; "), remediation: fixes.join(" ") };
  }

  private async checkTypeScript(): Promise<HealthCheckResult> {
    const component = "typescript";
    const bin = await this.findBinary(join("node_modules", ".bin", "tsc"));
    const version = await this.installedVersion("typescript");
    if (version !== undefined) this.environment.typescript = version;
    if (bin || version !== undefined) return { component, healthy: true };
    return {
      component,
      healthy: false,
      error: "TypeScript is not installed (no node_modules/.bin/tsc and no typescript package found)",
      remediation: 'Run "npm install" in the project root, or "npm install --save-dev typescript".',
    };
  }

  private async findBinary(relative: string): Promise<boolean> {
    let dir = this.root;
    for (;;) {
      if (await this.probe.exists(join(dir, relative))) return true;
      const parent = dirname(dir);
      if (parent === dir) return false;
      dir = parent;
    }
  }

  // -- Packages (Req 12.3) --------------------------------------------------

  private async checkPackages(): Promise<HealthCheckResult> {
    const component = "installed-packages";
    const pkg = await this.readPackageJson();
    if (pkg === undefined) {
      return {
        component,
        healthy: false,
        error: `No package.json found in ${this.root}`,
        remediation: "Run the health report from the package directory that contains package.json.",
      };
    }
    if (pkg === "invalid") {
      return {
        component,
        healthy: false,
        error: `package.json in ${this.root} is not valid JSON`,
        remediation: "Fix the JSON syntax in package.json.",
      };
    }

    const declared: Array<[string, string, boolean]> = [
      ...Object.entries(pkg.dependencies ?? {}).map(([n, r]): [string, string, boolean] => [n, String(r), false]),
      ...Object.entries(pkg.devDependencies ?? {}).map(([n, r]): [string, string, boolean] => [n, String(r), true]),
    ];
    for (const [name, range, dev] of declared) {
      const installed = await this.installedVersion(name);
      const status: PackageStatus = { name, range, dev, status: "ok" };
      if (installed === undefined) {
        status.status = "missing";
      } else {
        status.installed = installed;
        const ok = satisfiesVersionRange(installed, range);
        status.status = ok === undefined ? "unchecked" : ok ? "ok" : "mismatch";
      }
      this.packages.push(status);
    }

    const missing = this.packages.filter((p) => p.status === "missing");
    const mismatched = this.packages.filter((p) => p.status === "mismatch");
    if (missing.length === 0 && mismatched.length === 0) return { component, healthy: true };

    const problems: string[] = [];
    if (missing.length > 0) problems.push(`Missing: ${missing.map((p) => `${p.name}@${p.range}`).join(", ")}`);
    if (mismatched.length > 0) {
      problems.push(`Version mismatch: ${mismatched.map((p) => `${p.name} ${p.installed} (needs ${p.range})`).join(", ")}`);
    }
    const fixes = ['Run "npm install" in the project root.'];
    if (mismatched.length > 0) {
      fixes.push(`If the mismatch remains, run "npm install ${mismatched.map((p) => `${p.name}@"${p.range}"`).join(" ")}".`);
    }
    return { component, healthy: false, error: problems.join("; "), remediation: fixes.join(" ") };
  }
}

// ---------------------------------------------------------------------------
// Summary + rendering
// ---------------------------------------------------------------------------

/** Build a {@link HealthSummaryReport} from a doctor report. */
export function summarizeReport(
  report: DoctorReport,
  environment: EnvironmentSummary,
  packages: PackageStatus[] = []
): HealthSummaryReport {
  const failed = report.checks.filter((c) => !c.healthy);
  const issues: HealthIssue[] = failed.map((c) => {
    const issue: HealthIssue = { component: c.component, error: c.error ?? "Check failed" };
    if (c.remediation !== undefined) issue.remediation = c.remediation;
    return issue;
  });
  return {
    ...report,
    counts: { total: report.checks.length, passed: report.checks.length - failed.length, failed: failed.length },
    issues,
    environment: { ...environment },
    packages: packages.map((p) => ({ ...p })),
  };
}

/** Render a report as human-readable text. */
export function renderText(report: HealthSummaryReport): string {
  const lines: string[] = [];
  lines.push(`Ecosystem health: ${report.healthy ? "HEALTHY" : "UNHEALTHY"} (${report.timestamp})`);
  lines.push(`Checks: ${report.counts.total} total, ${report.counts.passed} passed, ${report.counts.failed} failed`);
  const env = report.environment;
  lines.push(
    `Environment: node ${env.node}, python ${env.python ?? "not found"}, typescript ${env.typescript ?? "not found"}`
  );
  if (report.packages.length > 0) {
    lines.push("", "Packages:");
    for (const p of report.packages) {
      lines.push(`  ${p.name}${p.dev ? " (dev)" : ""}: ${p.installed ?? "missing"} (wanted ${p.range}) [${p.status}]`);
    }
  }
  lines.push("", "Checks:");
  for (const c of report.checks) lines.push(`  [${c.healthy ? "PASS" : "FAIL"}] ${c.component}`);
  if (report.issues.length > 0) {
    lines.push("", "Issues:");
    for (const issue of report.issues) {
      lines.push(`  - ${issue.component}: ${issue.error}`);
      if (issue.remediation) lines.push(`    Fix: ${issue.remediation}`);
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** First usable line of a `.python-version` file as `[major, minor?, patch?]`. */
function parseRequirement(content: string): number[] | undefined {
  const line = content.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "" && !l.startsWith("#"));
  const m = line ? /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(line) : null;
  if (!m) return undefined;
  return [m[1], m[2], m[3]].filter((s): s is string => s !== undefined).map(Number);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
