"""
Diagnostics module for error reporting and recovery suggestions.

This module provides the DiagnosticEngine for generating detailed
error reports with recovery suggestions.
"""

from dataclasses import dataclass
from typing import Any

from skillforge_core.interfaces import DiagnosticError, Severity

__all__ = ["DiagnosticEngine", "DiagnosticError", "DiagnosticReport"]


@dataclass
class DiagnosticReport:
    """A comprehensive diagnostic report."""

    phase: str
    errors: list[DiagnosticError]
    warnings: list[DiagnosticError]
    suggestions: list[str]
    context: dict[str, Any]


class DiagnosticEngine:
    """
    Generates detailed diagnostic reports for pipeline errors.

    The DiagnosticEngine converts raw errors into structured diagnostic
    information with actionable recovery suggestions.
    """

    # Common error recovery suggestions
    RECOVERY_SUGGESTIONS: dict[str, list[str]] = {
        "validation_error": [
            "Check that all required fields are present",
            "Verify that parameter types are correct",
        ],
        "compilation_error": [
            "Review the skill source for syntax errors",
            "Check that all dependencies are available",
        ],
        "type_error": [
            "Verify type annotations are correct",
            "Check for type mismatches in parameters",
        ],
        "missing_field": [
            "Add the missing required field",
            "Check the skill specification format",
        ],
    }

    def report(
        self,
        phase: str,
        error_type: str,
        message: str,
        details: dict[str, Any] | None = None,
        severity: Severity = Severity.ERROR,
    ) -> DiagnosticError:
        """
        Generate a diagnostic error report.

        Args:
            phase: The phase where the error occurred
            error_type: Classification of the error
            message: Human-readable error message
            details: Additional error details
            severity: Error severity level

        Returns:
            DiagnosticError with recovery suggestions
        """
        suggestions = self.RECOVERY_SUGGESTIONS.get(error_type, [])

        return DiagnosticError(
            phase=phase,
            error_type=error_type,
            message=message,
            details=details or {},
            recovery_suggestions=suggestions,
            severity=severity,
        )

    def report_multiple(
        self,
        phase: str,
        errors: list[tuple[str, str, Severity]],
    ) -> list[DiagnosticError]:
        """
        Generate multiple diagnostic reports.

        Args:
            phase: The phase where errors occurred
            errors: List of (error_type, message, severity) tuples

        Returns:
            List of DiagnosticErrors
        """
        return [
            self.report(phase, error_type, message, severity=severity)
            for error_type, message, severity in errors
        ]

    def add_recovery_suggestion(
        self,
        error_type: str,
        suggestion: str,
    ) -> None:
        """
        Add a custom recovery suggestion for an error type.

        Args:
            error_type: The error type to add suggestion for
            suggestion: The recovery suggestion
        """
        if error_type not in self.RECOVERY_SUGGESTIONS:
            self.RECOVERY_SUGGESTIONS[error_type] = []
        self.RECOVERY_SUGGESTIONS[error_type].append(suggestion)
