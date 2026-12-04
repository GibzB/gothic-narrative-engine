# Project Conventions

## Code Style

- Python: PEP 8, type hints, docstrings
- TypeScript: ESLint recommended, explicit types
- Commit messages: Conventional commits format

## Structure

- Each app in its own directory under `apps/`
- Shared code in `packages/skillforge-core/`
- Specs in `.kiro/specs/` per app

## Testing

- Python: pytest with Hypothesis for PBT
- TypeScript: Vitest
- Minimum 80% coverage for core packages

## Documentation

- README.md in each app directory
- Inline code documentation
- API documentation for public interfaces
