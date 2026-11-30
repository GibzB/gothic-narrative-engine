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
export declare function parseCLI(args: string[]): ParseResult;
export declare function showHelp(): void;
export declare function showVersion(): void;
