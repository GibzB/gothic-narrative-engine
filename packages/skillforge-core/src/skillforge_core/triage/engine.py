"""
Triage Engine for skill request classification and routing.

This module provides the TriageEngine class for classifying incoming skill
requests and routing them to appropriate processors.

Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from enum import Enum
from typing import TYPE_CHECKING, Any

from skillforge_core.interfaces import DiagnosticError, Severity, SkillClassification, SkillRequest, SkillType

if TYPE_CHECKING:
    pass

logger = logging.getLogger(__name__)


class SkillCategory(Enum):
    """Classification categories for skill requests."""

    TOOL = "tool"
    HOOK = "hook"
    SKILL = "skill"
    WORKFLOW = "workflow"


@dataclass
class TriageResult:
    """
    Result of triage classification and routing.

    Attributes:
        classification: The skill classification details
        category: The determined category (tool, hook, skill, workflow)
        detected_language: The detected language from the request
        is_valid: Whether the request passed triage validation
        errors: List of validation errors if any
        warnings: List of validation warnings if any
        routing_key: The routing key for the appropriate processor
    """

    classification: SkillClassification
    category: SkillCategory
    detected_language: str
    is_valid: bool = True
    errors: list[DiagnosticError] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    routing_key: str = "default"


class TriageError(Exception):
    """Exception raised when triage validation fails."""

    def __init__(self, message: str, errors: list[DiagnosticError] | None = None) -> None:
        super().__init__(message)
        self.errors = errors or []


class TriageEngine:
    """
    Classifies and routes skill requests.

    The TriageEngine analyzes incoming skill requests and determines:
    - The type of skill (function, class, module, workflow)
    - The category (tool, hook, skill, workflow)
    - Estimated complexity
    - Which phases should process the request
    - The detected language (python or typescript)

    Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
    """

    # File extension to language mapping
    LANGUAGE_EXTENSIONS = {
        ".py": "python",
        ".ts": "typescript",
        ".tsx": "typescript",
        ".js": "typescript",  # Treat JS as TypeScript for routing
        ".mjs": "typescript",
        ".cjs": "typescript",
    }

    # Language detection patterns in source code
    LANGUAGE_PATTERNS = {
        "python": [
            r"def\s+\w+\s*\(",  # Function definitions
            r"class\s+\w+.*:",  # Class definitions
            r"import\s+\w+",  # Import statements
            r"from\s+\w+\s+import",  # From imports
        ],
        "typescript": [
            r"function\s+\w+\s*\(",  # Function declarations
            r"const\s+\w+\s*=\s*\(",  # Arrow functions
            r"interface\s+\w+\s*\{",  # Interface definitions
            r"import\s+\{[^}]+\}\s+from",  # ES6 imports
            r"export\s+(function|class|const|interface)",  # Exports
        ],
    }

    def __init__(self, config: dict[str, Any] | None = None) -> None:
        """
        Initialize the TriageEngine.

        Args:
            config: Optional configuration dictionary with settings like:
                - allowed_sources: List of allowed source patterns
                - rate_limit_enabled: Whether to enable rate limiting
                - rate_limit_per_minute: Maximum requests per minute
        """
        self.config = config or {}
        self._allowed_sources = self.config.get("allowed_sources", [])
        self._rate_limit_enabled = self.config.get("rate_limit_enabled", False)
        self._rate_limit_per_minute = self.config.get("rate_limit_per_minute", 60)

    def classify(self, request: SkillRequest) -> SkillClassification:
        """
        Classify a skill request.

        This method analyzes the skill request and determines:
        - The skill type (function, class, module, workflow)
        - The estimated complexity
        - The target phases for processing

        Args:
            request: The skill request to classify

        Returns:
            SkillClassification with type, complexity, and routing info

        Raises:
            TriageError: If request validation fails

        Requirements: 9.1, 9.2
        """
        # Validate request format
        validation_errors = self._validate_request(request)
        if validation_errors:
            raise TriageError("Request validation failed", validation_errors)

        # Determine skill type
        skill_type = self._determine_skill_type(request)

        # Estimate complexity
        complexity = self._estimate_complexity(request)

        # Determine target phases based on skill type and complexity
        target_phases = self._determine_target_phases(skill_type, complexity)

        # Generate routing key
        routing_key = self._generate_routing_key(skill_type, complexity)

        return SkillClassification(
            skill_type=skill_type,
            complexity=complexity,
            target_phases=target_phases,
            routing_key=routing_key,
        )

    def route(self, classification: SkillClassification) -> str:
        """
        Determine the routing for a classified skill.

        Args:
            classification: The skill classification

        Returns:
            Routing key for the appropriate processor

        Requirements: 9.3, 9.4
        """
        return classification.routing_key

    def triage(self, request: SkillRequest) -> TriageResult:
        """
        Perform full triage including classification and routing.

        This method performs complete triage:
        1. Validates request format and required fields
        2. Classifies the skill type and complexity
        3. Detects the language
        4. Determines the category
        5. Generates routing information

        Args:
            request: The skill request to triage

        Returns:
            TriageResult with classification, category, and routing info

        Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
        """
        errors: list[DiagnosticError] = []
        warnings: list[str] = []

        # Validate request
        validation_errors = self._validate_request(request)
        errors.extend(validation_errors)

        # Check permissions if allowed sources are configured
        permission_error = self._check_permissions(request)
        if permission_error:
            errors.append(permission_error)
            # Log security event for permission failure
            logger.warning(
                "Permission check failed for request %s from source %s",
                request.id,
                request.metadata.get("source", "unknown"),
            )

        # If validation failed, return early with errors
        if errors:
            return TriageResult(
                classification=SkillClassification(
                    skill_type=SkillType.FUNCTION,
                    complexity=0.0,
                    target_phases=[],
                    routing_key="rejected",
                ),
                category=SkillCategory.SKILL,
                detected_language="unknown",
                is_valid=False,
                errors=errors,
                warnings=warnings,
                routing_key="rejected",
            )

        # Perform classification
        try:
            classification = self.classify(request)
        except TriageError as e:
            return TriageResult(
                classification=SkillClassification(
                    skill_type=SkillType.FUNCTION,
                    complexity=0.0,
                    target_phases=[],
                    routing_key="error",
                ),
                category=SkillCategory.SKILL,
                detected_language="unknown",
                is_valid=False,
                errors=e.errors,
                warnings=warnings,
                routing_key="error",
            )

        # Detect language
        detected_language = self._detect_language(request)

        # Determine category
        category = self._determine_category(request, classification)

        # Generate routing key
        routing_key = self.route(classification)

        return TriageResult(
            classification=classification,
            category=category,
            detected_language=detected_language,
            is_valid=True,
            errors=errors,
            warnings=warnings,
            routing_key=routing_key,
        )

    def _validate_request(self, request: SkillRequest) -> list[DiagnosticError]:
        """
        Validate the request format and required fields.

        Args:
            request: The request to validate

        Returns:
            List of validation errors, empty if valid

        Requirements: 9.1, 9.2
        """
        errors: list[DiagnosticError] = []

        # Check required fields
        if not request.id or not request.id.strip():
            errors.append(
                DiagnosticError(
                    phase="triage",
                    error_type="validation_error",
                    message="Request ID cannot be empty",
                    severity=Severity.ERROR,
                    recovery_suggestions=["Provide a unique identifier for the skill request"],
                )
            )

        if not request.name or not request.name.strip():
            errors.append(
                DiagnosticError(
                    phase="triage",
                    error_type="validation_error",
                    message="Request name cannot be empty",
                    severity=Severity.ERROR,
                    recovery_suggestions=["Provide a human-readable name for the skill"],
                )
            )

        if not request.description or not request.description.strip():
            errors.append(
                DiagnosticError(
                    phase="triage",
                    error_type="validation_error",
                    message="Request description cannot be empty",
                    severity=Severity.ERROR,
                    recovery_suggestions=["Provide a description of what the skill does"],
                )
            )

        # Validate ID format (kebab-case) - this is a warning, not a blocking error
        # We don't add it to the errors list since it shouldn't block the request

        # Validate language if specified
        valid_languages = {"python", "typescript"}
        if request.language not in valid_languages:
            errors.append(
                DiagnosticError(
                    phase="triage",
                    error_type="validation_error",
                    message=f"Invalid language: '{request.language}'. Must be one of: {valid_languages}",
                    severity=Severity.ERROR,
                    recovery_suggestions=[f"Specify one of: {', '.join(valid_languages)}"],
                )
            )

        return errors

    def _check_permissions(self, request: SkillRequest) -> DiagnosticError | None:
        """
        Check if the request source is allowed.

        Args:
            request: The request to check

        Returns:
            DiagnosticError if permission check fails, None otherwise

        Requirements: 9.3, 9.5
        """
        # If no allowed sources configured, allow all
        if not self._allowed_sources:
            return None

        source = request.metadata.get("source", "unknown")

        # Check if source matches any allowed pattern
        for pattern in self._allowed_sources:
            if re.match(pattern, source):
                return None

        return DiagnosticError(
            phase="triage",
            error_type="permission_error",
            message=f"Request source '{source}' is not in the allowed list",
            severity=Severity.ERROR,
            recovery_suggestions=["Contact administrator to add source to allowed list"],
        )

    def _determine_skill_type(self, request: SkillRequest) -> SkillType:
        """
        Determine the type of skill from the request.

        Args:
            request: The skill request

        Returns:
            The determined SkillType
        """
        # Check for explicit type in metadata
        explicit_type = request.metadata.get("skill_type", "").lower()
        if explicit_type == "function":
            return SkillType.FUNCTION
        elif explicit_type == "class":
            return SkillType.CLASS
        elif explicit_type == "module":
            return SkillType.MODULE
        elif explicit_type == "workflow":
            return SkillType.WORKFLOW

        # Analyze source code if available
        if request.source:
            # Check for class definitions
            if re.search(r"class\s+\w+\s*[:(]", request.source):
                return SkillType.CLASS
            # Check for module-level indicators
            if re.search(r"^(import|from|export)\s+", request.source, re.MULTILINE):
                # Multiple exports/imports suggest a module
                if len(re.findall(r"^(export|from)\s+", request.source, re.MULTILINE)) > 2:
                    return SkillType.MODULE

        # Analyze parameters complexity
        param_count = len(request.parameters)
        if param_count > 10:
            return SkillType.WORKFLOW
        elif param_count > 5:
            return SkillType.MODULE
        elif param_count > 2:
            return SkillType.CLASS

        # Default to function
        return SkillType.FUNCTION

    def _estimate_complexity(self, request: SkillRequest) -> float:
        """
        Estimate the complexity of a skill request.

        Complexity is estimated based on:
        - Number of parameters
        - Source code length
        - Nested parameter structures

        Args:
            request: The skill request

        Returns:
            Complexity score between 0.0 and 1.0
        """
        score = 0.0

        # Parameter count contribution (max 0.3)
        param_count = len(request.parameters)
        score += min(0.3, param_count * 0.03)

        # Source code length contribution (max 0.3)
        if request.source:
            source_lines = len(request.source.splitlines())
            score += min(0.3, source_lines * 0.003)

        # Nested parameter complexity (max 0.2)
        nested_depth = self._calculate_nested_depth(request.parameters)
        score += min(0.2, nested_depth * 0.05)

        # Return type complexity (max 0.2)
        if request.returns:
            return_depth = self._calculate_nested_depth(request.returns)
            score += min(0.2, return_depth * 0.05)

        return min(1.0, max(0.1, score))

    def _calculate_nested_depth(self, obj: Any, current_depth: int = 0) -> int:
        """Calculate the maximum nesting depth of a data structure."""
        if not isinstance(obj, dict):
            return current_depth

        if not obj:
            return current_depth

        max_depth = current_depth
        for value in obj.values():
            if isinstance(value, dict):
                depth = self._calculate_nested_depth(value, current_depth + 1)
                max_depth = max(max_depth, depth)
            elif isinstance(value, list):
                for item in value:
                    if isinstance(item, dict):
                        depth = self._calculate_nested_depth(item, current_depth + 1)
                        max_depth = max(max_depth, depth)

        return max_depth

    def _determine_target_phases(self, skill_type: SkillType, complexity: float) -> list[str]:
        """
        Determine which phases should process the request.

        Args:
            skill_type: The skill type
            complexity: The estimated complexity

        Returns:
            List of phase names
        """
        base_phases = ["triage", "synthesis", "evaluation", "compilation"]

        # Add diagnostics for complex skills
        if complexity > 0.5:
            base_phases.insert(3, "diagnostics")

        # Workflows get additional validation
        if skill_type == SkillType.WORKFLOW:
            if "diagnostics" not in base_phases:
                base_phases.insert(2, "diagnostics")

        return base_phases

    def _generate_routing_key(self, skill_type: SkillType, complexity: float) -> str:
        """
        Generate a routing key for the request.

        Args:
            skill_type: The skill type
            complexity: The estimated complexity

        Returns:
            Routing key string
        """
        # Complexity tier
        if complexity < 0.3:
            tier = "simple"
        elif complexity < 0.6:
            tier = "moderate"
        else:
            tier = "complex"

        return f"{skill_type.value}:{tier}"

    def _detect_language(self, request: SkillRequest) -> str:
        """
        Detect the programming language from the request.

        Language detection is performed in order:
        1. Explicit language field in request
        2. File extension in metadata
        3. Pattern matching in source code
        4. Default to Python

        Args:
            request: The skill request

        Returns:
            Detected language string ("python" or "typescript")
        """
        # 1. Check explicit language field
        if request.language in ("python", "typescript"):
            return request.language

        # 2. Check file extension in metadata
        file_path = request.metadata.get("file_path", "")
        if file_path:
            for ext, lang in self.LANGUAGE_EXTENSIONS.items():
                if file_path.endswith(ext):
                    return lang

        # 3. Analyze source code patterns
        if request.source:
            python_matches = 0
            typescript_matches = 0

            for pattern in self.LANGUAGE_PATTERNS["python"]:
                if re.search(pattern, request.source):
                    python_matches += 1

            for pattern in self.LANGUAGE_PATTERNS["typescript"]:
                if re.search(pattern, request.source):
                    typescript_matches += 1

            # TypeScript wins if there are equal or more matches (prioritize TS for mixed)
            if typescript_matches >= python_matches and typescript_matches > 0:
                return "typescript"
            elif python_matches > typescript_matches:
                return "python"

        # 4. Default to Python
        return "python"

    def _determine_category(
        self, request: SkillRequest, classification: SkillClassification
    ) -> SkillCategory:
        """
        Determine the category of the skill request.

        Categories:
        - tool: A Kiro tool definition
        - hook: A Kiro agent hook
        - skill: A general skill
        - workflow: A multi-step workflow

        Args:
            request: The skill request
            classification: The skill classification

        Returns:
            The determined SkillCategory
        """
        # Check for explicit category in metadata
        explicit_category = request.metadata.get("category", "").lower()
        if explicit_category == "tool":
            return SkillCategory.TOOL
        elif explicit_category == "hook":
            return SkillCategory.HOOK
        elif explicit_category == "workflow":
            return SkillCategory.WORKFLOW
        elif explicit_category == "skill":
            return SkillCategory.SKILL

        # Infer from metadata flags
        if request.metadata.get("is_hook", False):
            return SkillCategory.HOOK
        if request.metadata.get("is_tool", False):
            return SkillCategory.TOOL

        # Infer from skill type
        if classification.skill_type == SkillType.WORKFLOW:
            return SkillCategory.WORKFLOW

        # Check source for hook patterns
        if request.source:
            hook_patterns = [
                r"trigger\s*[\":]\s*[\"']?(PreToolUse|PostToolUse|FileEdited)",
                r"trigger['\"]?\s*:\s*['\"]?(PreToolUse|PostToolUse|FileEdited)",
                r'"trigger"\s*:\s*"(PreToolUse|PostToolUse|FileEdited)"',
            ]
            for pattern in hook_patterns:
                if re.search(pattern, request.source, re.IGNORECASE):
                    return SkillCategory.HOOK

            tool_patterns = [
                r"inputSchema\s*:",
                r"tool\s+definition",
                r"mcp\s+tool",
            ]
            for pattern in tool_patterns:
                if re.search(pattern, request.source, re.IGNORECASE):
                    return SkillCategory.TOOL

        # Default to skill
        return SkillCategory.SKILL
