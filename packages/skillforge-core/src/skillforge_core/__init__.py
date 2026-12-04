"""
skillforge-core: 4-phase pipeline middleware for skill compilation.

This package provides a robust pipeline for compiling skills from specifications,
with automatic property-based test generation and cross-runtime compilation support.

Pipeline Phases:
    1. Triage - Classify and route incoming skill requests
    2. Synthesis - Compile skills from specifications
    3. Evaluation - Run property-based tests with randomized inputs
    4. Compilation - Generate Python and TypeScript artifacts

Example:
    >>> from skillforge_core import Pipeline, SkillRequest
    >>> request = SkillRequest(
    ...     id="skill-001",
    ...     name="greeter",
    ...     description="A greeting skill",
    ...     parameters={"name": {"type": "string"}},
    ...     returns={"type": "string"}
    ... )
    >>> pipeline = Pipeline()
    >>> result = await pipeline.execute(request)
"""

from skillforge_core.interfaces import (
    SkillRequest,
    CompiledSkill,
    PipelineResult,
    Phase,
    PhaseResult,
    SkillClassification,
    ValidationResult,
    EvaluationResult,
    DiagnosticError,
)

__version__ = "0.1.0"

__all__ = [
    # Core interfaces
    "SkillRequest",
    "CompiledSkill",
    "PipelineResult",
    "Phase",
    "PhaseResult",
    # Supporting types
    "SkillClassification",
    "ValidationResult",
    "EvaluationResult",
    "DiagnosticError",
    # Version
    "__version__",
]
