import { Diagnostician } from "../base/index.js";
import type { DoctorReport, HealthCheckResult } from "../types/index.js";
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
export declare function createNodeProbe(): HealthProbe;
type Triple = readonly [number, number, number];
/** Parse `1.2.3`, `v1.2.3` or `1.2.3-beta.1` into numbers (prerelease ignored). */
export declare function parseVersion(version: string): Triple | undefined;
/**
 * Check a version against an npm-style range. Supports `^`, `~`, exact,
 * `>=`, `>`, `<=`, `<`, `x`/`*` wildcards, space-separated comparators (AND)
 * and `||` (OR).
 *
 * @returns `true`/`false`, or `undefined` when the range or version cannot be
 *          interpreted (tags, URLs, hyphen ranges, ...).
 */
export declare function satisfiesVersionRange(version: string, range: string): boolean | undefined;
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
    counts: {
        total: number;
        passed: number;
        failed: number;
    };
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
/**
 * Checks Python, Node/TypeScript and installed packages, and summarizes the
 * results with remediation guidance.
 */
export declare class HealthReporter extends Diagnostician {
    protected readonly diagnosticianId = "health-reporter";
    protected readonly diagnosticianName = "HealthReporter";
    private readonly root;
    private readonly probe;
    private readonly timeoutMs;
    private readonly extraChecks;
    private environment;
    private packages;
    constructor(options?: HealthReporterOptions);
    /** Run all checks and return the summarized report. */
    generateReport(): Promise<HealthSummaryReport>;
    protected runChecks(): Promise<HealthCheckResult[]>;
    /** Turn an unexpected exception inside a check into a failing result. */
    private guard;
    /** Find `relative` in `root` or any parent directory. */
    private findUp;
    private readPackageJson;
    private installedVersion;
    private checkPython;
    private checkNode;
    private checkTypeScript;
    private findBinary;
    private checkPackages;
}
/** Build a {@link HealthSummaryReport} from a doctor report. */
export declare function summarizeReport(report: DoctorReport, environment: EnvironmentSummary, packages?: PackageStatus[]): HealthSummaryReport;
/** Render a report as human-readable text. */
export declare function renderText(report: HealthSummaryReport): string;
export {};
//# sourceMappingURL=health_reporter.d.ts.map