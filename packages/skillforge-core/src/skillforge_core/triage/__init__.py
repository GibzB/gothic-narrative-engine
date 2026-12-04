"""
Triage module for skill request classification and routing.

This module provides the TriageEngine for classifying incoming skill
requests and routing them to appropriate processors.

Requirements: 9.1, 9.2, 9.3, 9.4, 9.5

Example:
    >>> from skillforge_core.triage import TriageEngine, TriageResult
    >>> engine = TriageEngine()
    >>> result = engine.triage(request)
    >>> print(result.classification.skill_type)
    SkillType.FUNCTION
"""

from skillforge_core.interfaces import SkillClassification, SkillRequest
from skillforge_core.triage.engine import (
    SkillCategory,
    TriageEngine,
    TriageError,
    TriageResult,
)

__all__ = [
    "TriageEngine",
    "TriageResult",
    "TriageError",
    "SkillCategory",
    "SkillClassification",
    "SkillRequest",
]
