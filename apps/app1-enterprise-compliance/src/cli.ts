import { parseArgs } from 'node:util';

export interface CLIOptions {
  format: 'json' | 'text' | undefined;
  severity: string | undefined;
  help: boolean | undefined;
  version: boolean | undefined;
}

export type ParseResult = {
  options: CLIOptions;
  positional: string[];
};

export function parseCLI(args: string[]): ParseResult {
  const { values, positionals } = parseArgs({
    args,
    options: {
      format: { type: 'string', short: 'f' },
      severity: { type: 'string', short: 's' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' }
    },
    allowPositionals: true,
    strict: true,
    tokens: true
  });

  return {
    options: { 
      format: values.format as 'json' | 'text' | undefined, 
      severity: values.severity as string | undefined, 
      help: values.help as boolean | undefined, 
      version: values.version as boolean | undefined 
    },
    positional: positionals
  };
}

export function showHelp() {
  console.log(`
Compliance Auditor CLI

Usage: compliance-audit <command> [options]

Commands:
  audit <path>     Audit IaC templates at path
  validate-skill   Validate a skill specification
  doctor           Run ecosystem health checks
  gate             Test PreToolUse security gate

Options:
  -f, --format json|text  Output format (default: text)
  -s, --severity <level>  Minimum severity to report
  -h, --help              Show this help
  -v, --version           Show version

Examples:
  compliance-audit audit ./infrastructure
  compliance-audit validate-skill ./skills/cloud.skill.md
  compliance-audit doctor --format json
`);
}

export function showVersion() {
  console.log('0.1.0');
}
