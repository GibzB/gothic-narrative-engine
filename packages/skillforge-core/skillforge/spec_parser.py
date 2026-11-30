"""
Skill Specification Parser for SKILL.md files.

Parses Markdown skill specification files and extracts structured data including
skill metadata (id, name, description, parameters), skill type, and generation
strategy. Provides detailed error messages with line numbers for malformed specs.

Validates: Requirements 10.1, 10.5
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any

import yaml

from skillforge.frontmatter import parse_frontmatter, FrontmatterResult


class SkillType(Enum):
    """Supported skill types for generation strategy selection."""

    CLOUD_INFRASTRUCTURE = "cloud-infrastructure"
    NARRATIVE = "narrative"
    DATA_PROCESSING = "data-processing"
    API_CLIENT = "api-client"
    UNKNOWN = "unknown"

    @classmethod
    def from_string(cls, value: str) -> "SkillType":
        """Convert string to SkillType enum."""
        try:
            return cls(value.lower())
        except ValueError:
            return cls.UNKNOWN


class GenerationType(Enum):
    """Generation strategy types."""

    SCHEMA_FIRST = "schema-first"
    BEHAVIOR_DRIVEN = "behavior-driven"
    TEMPLATE_BASED = "template-based"
    HYBRID = "hybrid"
    UNKNOWN = "unknown"

    @classmethod
    def from_string(cls, value: str) -> "GenerationType":
        """Convert string to GenerationType enum."""
        try:
            return cls(value.lower().replace("_", "-"))
        except ValueError:
            return cls.UNKNOWN


@dataclass
class SpecParseError:
    """A single parse error with line number information."""

    code: str
    message: str
    line_number: int | None = None
    location: str = "root"
    severity: str = "error"

    def __str__(self) -> str:
        location_str = f"line {self.line_number}" if self.line_number else self.location
        return f"[{self.severity.upper()}] {location_str}: {self.message} ({self.code})"


@dataclass
class ASTNode:
    """Abstract Syntax Tree node for skill specification."""

    node_type: str
    content: str
    line_start: int
    line_end: int
    children: list["ASTNode"] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class SkillSpec:
    """Parsed skill specification."""

    id: str | None = None
    name: str | None = None
    description: str | None = None
    version: str | None = None
    skill_type: SkillType = SkillType.UNKNOWN
    generation_strategy: GenerationType = GenerationType.UNKNOWN
    parameters: dict[str, Any] = field(default_factory=dict)
    triggers: list[str] = field(default_factory=list)
    properties: list[dict[str, Any]] = field(default_factory=list)
    evaluations: list[dict[str, Any]] = field(default_factory=list)
    gatekeeping: dict[str, Any] = field(default_factory=dict)
    cross_runtime: dict[str, Any] = field(default_factory=dict)
    body: str = ""
    raw_metadata: dict[str, Any] = field(default_factory=dict)
    ast: ASTNode | None = None
    source_path: Path | None = None


@dataclass
class SpecParseResult:
    """Result of parsing a skill specification file."""

    is_valid: bool = True
    spec: SkillSpec | None = None
    errors: list[SpecParseError] = field(default_factory=list)
    warnings: list[SpecParseError] = field(default_factory=list)

    @property
    def error_count(self) -> int:
        return len(self.errors)

    @property
    def warning_count(self) -> int:
        return len(self.warnings)


# ID pattern validation (kebab-case)
ID_PATTERN = re.compile(r"^[a-z0-9-]+$")

# Skill type to generation strategy mapping
DEFAULT_GENERATION_STRATEGIES: dict[SkillType, GenerationType] = {
    SkillType.CLOUD_INFRASTRUCTURE: GenerationType.SCHEMA_FIRST,
    SkillType.NARRATIVE: GenerationType.BEHAVIOR_DRIVEN,
    SkillType.DATA_PROCESSING: GenerationType.TEMPLATE_BASED,
    SkillType.API_CLIENT: GenerationType.HYBRID,
    SkillType.UNKNOWN: GenerationType.UNKNOWN,
}


class SpecParser:
    """
    Parser for skill specification files.

    Parses Markdown skill specification files, extracts structured metadata,
    builds an AST representation, and provides detailed error messages with
    line numbers for malformed specifications.

    Example:
        >>> parser = SpecParser()
        >>> result = parser.parse_file(Path("skills/my-skill/SKILL.md"))
        >>> if result.is_valid:
        ...     print(result.spec.name)
        'my-skill'
    """

    def __init__(
        self,
        *,
        strict_mode: bool = True,
        require_id: bool = True,
        require_skill_type: bool = False,
    ) -> None:
        """
        Initialize the spec parser.

        Args:
            strict_mode: Enable strict validation (default: True)
            require_id: Require skill ID in specification (default: True)
            require_skill_type: Require skillType field (default: False)
        """
        self.strict_mode = strict_mode
        self.require_id = require_id
        self.require_skill_type = require_skill_type

    def parse_file(self, file_path: Path | str) -> SpecParseResult:
        """
        Parse a skill specification file.

        Args:
            file_path: Path to SKILL.md or similar file

        Returns:
            SpecParseResult with parsed specification and any errors
        """
        path = Path(file_path)

        if not path.exists():
            return SpecParseResult(
                is_valid=False,
                errors=[
                    SpecParseError(
                        code="FILE_NOT_FOUND",
                        message=f"File not found: {file_path}",
                        location=str(path),
                    )
                ],
            )

        try:
            content = path.read_text(encoding="utf-8")
        except OSError as e:
            return SpecParseResult(
                is_valid=False,
                errors=[
                    SpecParseError(
                        code="READ_ERROR",
                        message=f"Error reading file: {e}",
                        location=str(path),
                    )
                ],
            )

        result = self.parse_content(content)
        if result.spec:
            result.spec.source_path = path
        return result

    def parse_content(self, content: str) -> SpecParseResult:
        """
        Parse skill specification content directly.

        Args:
            content: Raw skill file content

        Returns:
            SpecParseResult with parsed specification and any errors
        """
        result = SpecParseResult()

        # Parse frontmatter
        fm_result = parse_frontmatter(content, validate_word_count=False)
        if not fm_result.is_valid:
            for err in fm_result.errors:
                line_num = self._find_error_line(content, err)
                result.errors.append(
                    SpecParseError(
                        code="FRONTMATTER_ERROR",
                        message=err,
                        line_number=line_num,
                        location="frontmatter",
                    )
                )
            result.is_valid = False
            return result

        # Build AST from content
        ast = self._build_ast(content, fm_result)

        # Extract structured spec
        spec = self._extract_spec(fm_result, ast, result)

        # Validate spec
        self._validate_spec(spec, result, content)

        result.spec = spec
        return result

    def _build_ast(self, content: str, fm_result: FrontmatterResult) -> ASTNode:
        """
        Build an Abstract Syntax Tree from the skill specification.

        Args:
            content: Raw file content
            fm_result: Parsed frontmatter result

        Returns:
            Root ASTNode representing the specification
        """
        lines = content.split("\n")

        # Root node spans entire file
        root = ASTNode(
            node_type="root",
            content=content,
            line_start=1,
            line_end=len(lines),
        )

        # Frontmatter node
        if fm_result.raw_frontmatter:
            fm_start = 1  # Frontmatter starts at line 1 (after ---)
            fm_end = fm_start + fm_result.raw_frontmatter.count("\n") + 1
            fm_node = ASTNode(
                node_type="frontmatter",
                content=fm_result.raw_frontmatter,
                line_start=fm_start,
                line_end=fm_end,
                metadata=fm_result.metadata,
            )
            root.children.append(fm_node)

        # Body sections (parse markdown headers)
        if fm_result.body:
            body_lines = fm_result.body.split("\n")
            body_start = len(lines) - len(body_lines) + 1

            # Find sections by headers
            current_section: ASTNode | None = None
            section_start = body_start
            section_content: list[str] = []

            for i, line in enumerate(body_lines):
                header_match = re.match(r"^(#{1,6})\s+(.+)$", line)
                if header_match:
                    # Save previous section
                    if current_section and section_content:
                        current_section.content = "\n".join(section_content)
                        current_section.line_end = body_start + i - 1
                        root.children.append(current_section)

                    # Start new section
                    level = len(header_match.group(1))
                    title = header_match.group(2).strip()
                    current_section = ASTNode(
                        node_type=f"heading-{level}",
                        content="",
                        line_start=body_start + i,
                        line_end=body_start + i,
                        metadata={"level": level, "title": title},
                    )
                    section_content = [line]
                elif current_section:
                    section_content.append(line)
                else:
                    # Content before first header
                    if not section_content:
                        section_start = body_start + i
                    section_content.append(line)

            # Don't forget last section
            if current_section and section_content:
                current_section.content = "\n".join(section_content)
                current_section.line_end = body_start + len(body_lines)
                root.children.append(current_section)
            elif section_content:
                # Body without headers
                body_node = ASTNode(
                    node_type="body",
                    content="\n".join(section_content),
                    line_start=section_start,
                    line_end=body_start + len(body_lines),
                )
                root.children.append(body_node)

        return root

    def _extract_spec(
        self,
        fm_result: FrontmatterResult,
        ast: ASTNode,
        result: SpecParseResult,
    ) -> SkillSpec:
        """
        Extract structured SkillSpec from parsed frontmatter.

        Args:
            fm_result: Parsed frontmatter result
            ast: Abstract Syntax Tree
            result: Parse result for error collection

        Returns:
            SkillSpec with extracted data
        """
        metadata = fm_result.metadata

        # Extract skill type
        skill_type_str = metadata.get("skillType", "")
        skill_type = SkillType.from_string(skill_type_str) if skill_type_str else SkillType.UNKNOWN

        # Determine generation strategy
        gen_strategy_str = metadata.get("generationStrategy", "")
        if gen_strategy_str:
            generation_strategy = GenerationType.from_string(gen_strategy_str)
        else:
            # Use default based on skill type
            generation_strategy = DEFAULT_GENERATION_STRATEGIES.get(
                skill_type, GenerationType.UNKNOWN
            )

        return SkillSpec(
            id=metadata.get("id"),
            name=fm_result.name,
            description=fm_result.description,
            version=fm_result.version,
            skill_type=skill_type,
            generation_strategy=generation_strategy,
            parameters=fm_result.parameters,
            triggers=fm_result.triggers,
            properties=metadata.get("properties", []),
            evaluations=metadata.get("evaluations", []),
            gatekeeping=metadata.get("gatekeeping", {}),
            cross_runtime=metadata.get("crossRuntime", {}),
            body=fm_result.body,
            raw_metadata=metadata,
            ast=ast,
        )

    def _validate_spec(
        self,
        spec: SkillSpec,
        result: SpecParseResult,
        content: str,
    ) -> None:
        """
        Validate the extracted skill specification.

        Args:
            spec: Parsed skill specification
            result: Parse result to update with errors
            content: Raw content for line number lookup
        """
        # Check required ID
        if self.require_id and not spec.id:
            # Try to derive ID from name
            if spec.name:
                derived_id = spec.name.lower().replace(" ", "-").replace("_", "-")
                derived_id = re.sub(r"[^a-z0-9-]", "", derived_id)
                result.warnings.append(
                    SpecParseError(
                        code="MISSING_ID",
                        message=f"Missing 'id' field, derived from name: {derived_id}",
                        location="frontmatter",
                        severity="warning",
                    )
                )
                spec.id = derived_id
            else:
                line_num = self._find_field_line(content, "id")
                result.errors.append(
                    SpecParseError(
                        code="MISSING_ID",
                        message="Missing required 'id' field in frontmatter",
                        line_number=line_num,
                        location="frontmatter",
                    )
                )
                result.is_valid = False

        # Validate ID format
        if spec.id and not ID_PATTERN.match(spec.id):
            line_num = self._find_field_line(content, "id")
            result.errors.append(
                SpecParseError(
                    code="INVALID_ID_FORMAT",
                    message=f"ID '{spec.id}' must be kebab-case (lowercase letters, numbers, hyphens only)",
                    line_number=line_num,
                    location="frontmatter.id",
                )
            )
            result.is_valid = False

        # Check required name
        if not spec.name:
            line_num = self._find_field_line(content, "name")
            result.errors.append(
                SpecParseError(
                    code="MISSING_NAME",
                    message="Missing required 'name' field in frontmatter",
                    line_number=line_num,
                    location="frontmatter",
                )
            )
            result.is_valid = False

        # Check required description
        if not spec.description:
            line_num = self._find_field_line(content, "description")
            result.errors.append(
                SpecParseError(
                    code="MISSING_DESCRIPTION",
                    message="Missing required 'description' field in frontmatter",
                    line_number=line_num,
                    location="frontmatter",
                )
            )
            result.is_valid = False

        # Check skill type if required
        if self.require_skill_type and spec.skill_type == SkillType.UNKNOWN:
            line_num = self._find_field_line(content, "skillType")
            result.errors.append(
                SpecParseError(
                    code="MISSING_SKILL_TYPE",
                    message="Missing or invalid 'skillType' field",
                    line_number=line_num,
                    location="frontmatter.skillType",
                )
            )
            result.is_valid = False

        # Validate parameters if present
        if spec.parameters:
            self._validate_parameters(spec, result, content)

        # Validate properties if present
        if spec.properties:
            self._validate_properties(spec, result, content)

    def _validate_parameters(
        self,
        spec: SkillSpec,
        result: SpecParseResult,
        content: str,
    ) -> None:
        """Validate parameter schema structure."""
        params = spec.parameters

        if not isinstance(params, dict):
            line_num = self._find_field_line(content, "parameters")
            result.errors.append(
                SpecParseError(
                    code="INVALID_PARAMETERS_TYPE",
                    message="Parameters must be a JSON Schema object",
                    line_number=line_num,
                    location="frontmatter.parameters",
                )
            )
            result.is_valid = False
            return

        # Check for type declaration
        has_type = "type" in params
        has_one_of = "oneOf" in params
        has_any_of = "anyOf" in params
        has_all_of = "allOf" in params
        has_ref = "$ref" in params

        if not any([has_type, has_one_of, has_any_of, has_all_of, has_ref]):
            line_num = self._find_field_line(content, "parameters")
            result.warnings.append(
                SpecParseError(
                    code="MISSING_PARAMETER_TYPE",
                    message="Parameters schema should declare a type or composition",
                    line_number=line_num,
                    location="frontmatter.parameters",
                    severity="warning",
                )
            )

    def _validate_properties(
        self,
        spec: SkillSpec,
        result: SpecParseResult,
        content: str,
    ) -> None:
        """Validate property definitions for PBT."""
        properties = spec.properties

        if not isinstance(properties, list):
            line_num = self._find_field_line(content, "properties")
            result.errors.append(
                SpecParseError(
                    code="INVALID_PROPERTIES_TYPE",
                    message="Properties must be a list",
                    line_number=line_num,
                    location="frontmatter.properties",
                )
            )
            result.is_valid = False
            return

        for i, prop in enumerate(properties):
            if not isinstance(prop, dict):
                result.errors.append(
                    SpecParseError(
                        code="INVALID_PROPERTY_TYPE",
                        message=f"Property {i} must be an object",
                        line_number=self._find_field_line(content, "properties"),
                        location=f"frontmatter.properties[{i}]",
                    )
                )
                result.is_valid = False
                continue

            if "name" not in prop:
                result.errors.append(
                    SpecParseError(
                        code="MISSING_PROPERTY_NAME",
                        message=f"Property {i} missing 'name' field",
                        line_number=self._find_field_line(content, "properties"),
                        location=f"frontmatter.properties[{i}]",
                    )
                )
                result.is_valid = False

    def _find_error_line(self, content: str, error_message: str) -> int | None:
        """Find the line number for an error message."""
        # Try to find YAML error indicators
        lines = content.split("\n")
        for i, line in enumerate(lines, 1):
            if "error" in line.lower() or "---" in line:
                if i < len(lines):
                    return i
        return None

    def _find_field_line(self, content: str, field_name: str) -> int | None:
        """Find the line number where a field is defined."""
        lines = content.split("\n")
        in_frontmatter = False

        for i, line in enumerate(lines, 1):
            if line.strip() == "---":
                in_frontmatter = not in_frontmatter
                continue

            if in_frontmatter:
                # Check for field definition (handles both `field:` and `field: value`)
                if re.match(rf"^{field_name}\s*:", line):
                    return i

        return None


def parse_skill_spec(file_path: Path | str) -> SpecParseResult:
    """
    Convenience function to parse a skill specification file.

    Args:
        file_path: Path to SKILL.md or similar file

    Returns:
        SpecParseResult with parsed specification

    Example:
        >>> result = parse_skill_spec("skills/my-skill/SKILL.md")
        >>> result.is_valid
        True
    """
    parser = SpecParser()
    return parser.parse_file(file_path)


def parse_skill_spec_content(content: str) -> SpecParseResult:
    """
    Convenience function to parse skill specification content.

    Args:
        content: Raw skill file content

    Returns:
        SpecParseResult with parsed specification
    """
    parser = SpecParser()
    return parser.parse_content(content)
