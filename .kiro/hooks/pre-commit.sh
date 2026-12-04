#!/bin/bash
# Pre-commit hook for Kiro-SkillForge

echo "Running pre-commit checks..."

# Check Python formatting
if command -v black &> /dev/null; then
    black --check packages/ apps/app1-enterprise-compliance/ 2>/dev/null || true
fi

# Check for TODOs that should be resolved
grep -r "TODO:" --include="*.py" --include="*.ts" --include="*.tsx" packages/ apps/ 2>/dev/null | head -5 || true

echo "Pre-commit checks complete."
