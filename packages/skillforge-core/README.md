# skillforge-core

A 4-phase pipeline middleware for skill compilation with built-in property-based testing.

## Overview

skillforge-core implements a robust pipeline for compiling skills from specifications, with automatic property-based test generation and cross-runtime compilation support.

## Pipeline Phases

1. **Triage** - Classify and route incoming skill requests
2. **Synthesis** - Compile skills from specifications
3. **Evaluation** - Run property-based tests with randomized inputs
4. **Compilation** - Generate Python and TypeScript artifacts

## Installation

```bash
pip install skillforge-core
```

## Quick Start

```python
from skillforge_core import Pipeline, SkillRequest

# Create a skill request
request = SkillRequest(
    id="my-skill-001",
    name="greeter",
    description="A simple greeting skill",
    parameters={"name": {"type": "string"}},
    returns={"type": "string"}
)

# Execute the pipeline
pipeline = Pipeline()
result = await pipeline.execute(request)

if result.success:
    print("Compiled artifacts:", result.artifacts)
else:
    print("Compilation failed:", result.errors)
```

## Architecture

```
skillforge_core/
├── interfaces.py      # Core data structures
├── triage/            # Request classification
├── validation/        # Input validation
├── synthesis/         # Skill compilation
├── evaluation/        # Property-based testing
├── diagnostics/       # Error reporting
├── compiler/          # Cross-runtime compilation
├── events/            # Event system
├── gatekeeper/        # Security gates
├── governance/        # Policy enforcement
└── doctor/            # Health checks
```

## Development

```bash
# Install dev dependencies
pip install -e ".[dev]"

# Run tests
pytest

# Run tests with coverage
pytest --cov=skillforge_core

# Type checking
mypy src/skillforge_core
```

## License

MIT
