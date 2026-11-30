# @kiro/skillforge-core

Core package for Kiro-SkillForge - an autonomous AI skill compiler and governance platform implementing a 4-phase pipeline (Synthesis, Property-Based Testing, Diagnostics, MCP Compilation).

## Installation

```bash
npm install @kiro/skillforge-core
```

## Overview

Kiro-SkillForge Core provides the foundational building blocks for the skill compilation pipeline:

- **Core Types**: TypeScript interfaces for skill definitions, evidence records, hooks, and pipeline execution
- **Base Classes**: Abstract classes for phase executors, validators, compilers, and diagnosticians
- **Utilities**: Structured logging and error handling utilities

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    skillforge-core                          │
├─────────────────────────────────────────────────────────────┤
│  src/types/       - Core TypeScript interfaces              │
│  src/base/        - Abstract base classes                   │
│  src/utils/       - Logger and error handling utilities     │
│  src/triage/      - Format validator, permission checker    │
│  src/validation/  - Syntax, schema, semantic validators     │
│  src/synthesis/   - Markdown parser, schema/artifact gen    │
│  src/evaluation/  - Property-based test runner              │
└─────────────────────────────────────────────────────────────┘
```

## Usage

### Core Types

```typescript
import { SkillDefinition, EvidenceRecord, HookDefinition } from '@kiro/skillforge-core';

const skill: SkillDefinition = {
  id: 'my-skill',
  name: 'My Skill',
  description: 'A sample skill definition',
  version: '1.0.0',
  skillType: 'api-client',
  parameters: [
    {
      name: 'input',
      type: 'string',
      required: true,
      description: 'Input parameter'
    }
  ]
};
```

### Base Classes

```typescript
import { PhaseExecutor, PipelineContext, PhaseResult } from '@kiro/skillforge-core';

class MyPhase extends PhaseExecutor {
  protected readonly phaseId = 'my-phase';
  protected readonly phaseName = 'My Phase';

  protected async run(context: PipelineContext): Promise<unknown> {
    // Phase implementation
    return { result: 'success' };
  }
}
```

### Logger

```typescript
import { Logger, LogLevel } from '@kiro/skillforge-core';

// Set global log level
Logger.setGlobalLevel(LogLevel.DEBUG);

// Create a logger
const logger = new Logger('MyComponent');
logger.info('Operation started');
logger.error('Operation failed', new Error('Something went wrong'));
```

### Error Handling

```typescript
import { SkillForgeError, ErrorCode, createValidationError } from '@kiro/skillforge-core';

// Create custom errors
throw new SkillForgeError(ErrorCode.VALIDATION_ERROR, 'Invalid input', {
  details: { field: 'name' },
  remediation: ['Provide a valid name']
});

// Use helper functions
throw createValidationError('Field is required', 'name');
```

## API Reference

### Types

- `SkillDefinition` - Complete skill definition
- `EvidenceRecord` - Test execution evidence
- `HookDefinition` - Kiro Agent Hook definition
- `PipelineContext` - Pipeline execution context
- `PhaseResult` - Result of a phase execution
- `IntermediateRepresentation` - IR for compilation

### Base Classes

- `PhaseExecutor` - Base for pipeline phases
- `Validator<T>` - Base for validators
- `Compiler<T>` - Base for compilers
- `Diagnostician` - Base for diagnostics
- `EvidenceRecorder` - Base for evidence recording

### Utilities

- `Logger` - Structured logging
- `SkillForgeError` - Custom error class
- `ErrorCode` - Error code enumeration
- `LogLevel` - Log level enumeration

## License

MIT
