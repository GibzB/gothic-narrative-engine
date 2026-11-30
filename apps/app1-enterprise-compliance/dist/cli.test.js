import { describe, it, expect } from 'vitest';
import { parseCLI, showHelp, showVersion } from './cli.js';
describe('CLI', () => {
    it('parses basic arguments', () => {
        const result = parseCLI(['audit', './path']);
        expect(result.options).toEqual({});
        expect(result.positional).toEqual(['audit', './path']);
    });
    it('parses options', () => {
        const result = parseCLI(['--format', 'json', 'audit', './path']);
        expect(result.options.format).toBe('json');
    });
    it('shows help', () => {
        expect(showHelp).not.toThrow();
    });
    it('shows version', () => {
        expect(showVersion).not.toThrow();
    });
});
