import { parseCLI, showHelp, showVersion } from './cli.js';
import { initCoreIntegration, isCoreInitialized } from './core_integration.js';
const { options, positional } = parseCLI(process.argv.slice(2));
if (options.help) {
    showHelp();
    process.exit(0);
}
if (options.version) {
    showVersion();
    process.exit(0);
}
const command = positional[0];
const commandArgs = positional.slice(1);
// Initialize core before any command
await initCoreIntegration();
if (!isCoreInitialized()) {
    console.error('Failed to initialize SkillForge Core');
    process.exit(1);
}
// Placeholder commands - real implementation in later tasks
switch (command) {
    case 'audit':
        console.log(`Audit command: ${commandArgs.join(' ')} (not implemented yet - task 3.2)`);
        process.exit(1);
    case 'validate-skill':
        console.log('Validate skill command (not implemented yet - task 3.2)');
        process.exit(1);
    case 'doctor':
        console.log('Doctor command (not implemented yet - task 12)');
        process.exit(1);
    case 'gate':
        console.log('Gate command (not implemented yet - task 3.5)');
        process.exit(1);
    default:
        showHelp();
        process.exit(1);
}
