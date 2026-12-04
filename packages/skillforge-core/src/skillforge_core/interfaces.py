"""
Core interfaces and data structures for the skillforge-core pipeline.

This module defines the fundamental types used throughout the pipeline:
- SkillRequest: Incoming skill compilation request
- CompiledSkill: Compiled skill with artifacts
- PipelineResult: Final pipeline output
- Phase: Abstract base class for pipeline phases
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Literal


class SkillType(Enum):
    """Classification of skill types."""

    FUNCTION = "function"
    CLASS = "class"
    MODULE = "module"
    WORKFLOW = "workflow"


class Severity(Enum):
    """Severity levels for diagnostics and errors."""

    INFO = "info"
    WARNING = "warning"
    ERROR = "error"
    CRITICAL = "critical"


@dataclass
class SkillRequest:
    """
    Incoming skill compilation request.

    A SkillRequest represents the input to the pipeline, containing all
    the information needed to compile a skill into executable artifacts.

    Attributes:
        id: Unique identifier for this skill request
        name: Human-readable name of the skill
        description: Description of what the skill does
        parameters: JSON Schema-like parameter definitions
        returns: JSON Schema-like return type definition
        language: Target language for compilation (python or typescript)
        metadata: Additional metadata for the skill
        source: Optional source code or specification

    Example:
        >>> request = SkillRequest(
        ...     id="greeter-001",
        ...     name="greeter",
        ...     description="Returns a greeting message",
        ...     parameters={"name": {"type": "string", "description": "Name to greet"}},
        ...     returns={"type": "string"},
        ... )
    """

    id: str
    name: str
    description: str
    parameters: dict[str, Any] = field(default_factory=dict)
    returns: dict[str, Any] = field(default_factory=dict)
    language: Literal["python", "typescript"] = "python"
    metadata: dict[str, Any] = field(default_factory=dict)
    source: str | None = None

    def __post_init__(self) -> None:
        """Validate the skill request after initialization."""
        if not self.id:
            raise ValueError("SkillRequest.id cannot be empty")
        if not self.name:
            raise ValueError("SkillRequest.name cannot be empty")


@dataclass
class SkillClassification:
    """
    Result of triage phase classification.

    Contains the determined skill type and routing information.

    Attributes:
        skill_type: The classified type of the skill
        complexity: Estimated complexity score (0-1)
        target_phases: List of phases this skill should go through
        routing_key: Key for routing to appropriate processor
    """

    skill_type: SkillType
    complexity: float = 0.5
    target_phases: list[str] = field(default_factory=lambda: ["triage", "synthesis", "evaluation", "compilation"])
    routing_key: str = "default"


@dataclass
class ValidationResult:
    """
    Result of the validation phase.

    Attributes:
        is_valid: Whether the input passed validation
        errors: List of validation error messages
        warnings: List of validation warning messages
    """

    is_valid: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @classmethod
    def success(cls) -> ValidationResult:
        """Create a successful validation result."""
        return cls(is_valid=True)

    @classmethod
    def failure(cls, errors: list[str], warnings: list[str] | None = None) -> ValidationResult:
        """Create a failed validation result."""
        return cls(is_valid=False, errors=errors, warnings=warnings or [])


@dataclass
class DiagnosticError:
    """
    Detailed error information from pipeline phases.

    Attributes:
        phase: The phase where the error occurred
        error_type: Classification of the error
        message: Human-readable error message
        details: Additional error details
        recovery_suggestions: Suggested actions to resolve the error
        severity: Error severity level
    """

    phase: str
    error_type: str
    message: str
    details: dict[str, Any] = field(default_factory=dict)
    recovery_suggestions: list[str] = field(default_factory=list)
    severity: Severity = Severity.ERROR

    def __str__(self) -> str:
        """Return a human-readable error representation."""
        return f"[{self.phase}] {self.error_type}: {self.message}"


@dataclass
class EvaluationResult:
    """
    Result of the evaluation phase.

    Contains property-based test results and statistics.

    Attributes:
        passed: Whether all tests passed
        total_tests: Total number of tests run
        passed_tests: Number of passing tests
        failed_tests: Number of failing tests
        counterexamples: List of counterexamples from failing tests
        coverage: Estimated coverage percentage
        execution_time_ms: Total execution time in milliseconds
    """

    passed: bool
    total_tests: int = 0
    passed_tests: int = 0
    failed_tests: int = 0
    counterexamples: list[dict[str, Any]] = field(default_factory=list)
    coverage: float = 0.0
    execution_time_ms: float = 0.0


@dataclass
class CompiledSkill:
    """
    Compiled skill with generated artifacts.

    Represents a skill that has been processed through the compilation phases.

    Attributes:
        source: The original skill request
        artifacts: Generated code artifacts keyed by language
        metadata: Compilation metadata
        properties: List of property test definitions
        classification: The skill classification from triage
        evaluation: Evaluation results if available
    """

    source: SkillRequest
    artifacts: dict[str, str] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)
    properties: list[dict[str, Any]] = field(default_factory=list)
    classification: SkillClassification | None = None
    evaluation: EvaluationResult | None = None

    def get_artifact(self, language: str) -> str | None:
        """Get the artifact for a specific language."""
        return self.artifacts.get(language)

    def has_artifact(self, language: str) -> bool:
        """Check if an artifact exists for a specific language."""
        return language in self.artifacts


@dataclass
class PhaseResult:
    """
    Result from executing a single pipeline phase.

    Attributes:
        phase_name: Name of the phase that executed
        success: Whether the phase completed successfully
        output: Output data from the phase
        errors: Any errors that occurred
        duration_ms: Execution duration in milliseconds
    """

    phase_name: str
    success: bool
    output: Any = None
    errors: list[DiagnosticError] = field(default_factory=list)
    duration_ms: float = 0.0


@dataclass
class PipelineResult:
    """
    Final output of the pipeline execution.

    Contains the compiled skill, artifacts, and any errors encountered.

    Attributes:
        success: Whether the pipeline completed successfully
        skill: The compiled skill if successful
        artifacts: Generated code artifacts keyed by language
        errors: List of errors if pipeline failed
        phase_results: Results from each phase
        execution_time_ms: Total pipeline execution time in milliseconds
    """

    success: bool
    skill: CompiledSkill | None = None
    artifacts: dict[str, str] = field(default_factory=dict)
    errors: list[DiagnosticError] = field(default_factory=list)
    phase_results: list[PhaseResult] = field(default_factory=list)
    execution_time_ms: float = 0.0

    @classmethod
    def from_skill(cls, skill: CompiledSkill, phase_results: list[PhaseResult], execution_time_ms: float = 0.0) -> PipelineResult:
        """Create a successful pipeline result from a compiled skill."""
        return cls(
            success=True,
            skill=skill,
            artifacts=skill.artifacts,
            phase_results=phase_results,
            execution_time_ms=execution_time_ms,
        )

    @classmethod
    def from_errors(cls, errors: list[DiagnosticError], phase_results: list[PhaseResult]) -> PipelineResult:
        """Create a failed pipeline result from errors."""
        return cls(success=False, errors=errors, phase_results=phase_results)


class Phase(ABC):
    """
    Abstract base class for pipeline phases.

    All pipeline phases must inherit from this class and implement
    the execute method.

    Attributes:
        name: The name of this phase
    """

    name: str = "base"

    @abstractmethod
    async def execute(self, input_data: Any) -> PhaseResult:
        """
        Execute this phase.

        Args:
            input_data: Input data for this phase

        Returns:
            PhaseResult containing the output and any errors
        """
        ...

    def can_handle(self, input_data: Any) -> bool:
        """
        Check if this phase can handle the given input.

        Override this method to add input validation.

        Args:
            input_data: Input to validate

        Returns:
            True if this phase can handle the input
        """
        return input_data is not None
