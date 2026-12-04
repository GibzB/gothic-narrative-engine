"""
Validation module for input validation and schema checking.

This module provides validators for skill requests against JSON Schema
draft-07 specifications with detailed error reporting.

Classes:
    SkillValidator: Comprehensive validator for SkillRequest objects
    SchemaValidator: JSON Schema draft-07 validator
    ValidationError: Detailed validation error with field location

Validates: Requirements 1.4
"""

from skillforge_core.interfaces import DiagnosticError, Severity, ValidationResult
from skillforge_core.validation.validator import (
    SchemaValidator,
    SkillValidator,
    ValidationError,
    validate_skill_request,
)

__all__ = [
    "SkillValidator",
    "SchemaValidator",
    "ValidationResult",
    "ValidationError",
    "DiagnosticError",
    "Severity",
    "validate_skill_request",
]
