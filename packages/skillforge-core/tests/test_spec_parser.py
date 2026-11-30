"""
Tests for Skill Specification Parser.

Validates Requirements 10.1, 10.5 - Parse skill specification files with
error reporting, extract AST definitions from Markdown skill prompts,
and return line numbers for syntax errors.
"""

from pathlib import Path
from tempfile import NamedTemporaryFile

import pytest

from skillforge.spec_parser import (
    SpecParser,
    SpecParseResult,
    SpecParseError,
    SkillSpec,
    SkillType,
    GenerationType,
    ASTNode,
    parse_skill_spec,
    parse_skill_spec_content,
)


class TestSpecParser:
    """Tests for SpecParser class."""

    def test_parse_valid_spec(self) -> None:
        """Test parsing a valid skill specification."""
        content = """---
id: my-skill
name: My Skill
description: A test skill
skillType: cloud-infrastructure
---
## Overview
This is the skill body.
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert result.spec.id == "my-skill"
        assert result.spec.name == "My Skill"
        assert result.spec.description == "A test skill"
        assert result.spec.skill_type == SkillType.CLOUD_INFRASTRUCTURE
        assert result.spec.generation_strategy == GenerationType.SCHEMA_FIRST

    def test_parse_with_parameters(self) -> None:
        """Test parsing skill with parameter schema."""
        content = """---
id: api-skill
name: API Skill
description: An API client skill
skillType: api-client
parameters:
  type: object
  properties:
    endpoint:
      type: string
    method:
      type: string
      enum: [GET, POST, PUT, DELETE]
  required:
    - endpoint
---
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert result.spec.skill_type == SkillType.API_CLIENT
        assert result.spec.generation_strategy == GenerationType.HYBRID
        assert "properties" in result.spec.parameters
        assert "endpoint" in result.spec.parameters["properties"]

    def test_parse_with_properties(self) -> None:
        """Test parsing skill with PBT properties."""
        content = """---
id: data-skill
name: Data Skill
description: A data processing skill
properties:
  - name: valid_input
    description: Input must be valid
    testable: true
  - name: output_schema
    description: Output matches schema
    testable: true
---
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert len(result.spec.properties) == 2
        assert result.spec.properties[0]["name"] == "valid_input"

    def test_missing_id_with_name_derivation(self) -> None:
        """Test ID derivation from name when id field is missing."""
        content = """---
name: Test Skill
description: A test
---
"""
        result = parse_skill_spec_content(content)

        # ID is derived from name, so spec is valid
        assert result.is_valid
        assert result.spec is not None
        assert result.spec.id == "test-skill"
        # Warning is emitted for the derivation
        assert any(w.code == "MISSING_ID" for w in result.warnings)

    def test_missing_id_without_name_error(self) -> None:
        """Test error when both id and name fields are missing."""
        content = """---
description: A test
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert len(result.errors) >= 1
        assert any(err.code == "MISSING_ID" for err in result.errors)

    def test_invalid_id_format(self) -> None:
        """Test error for invalid ID format."""
        content = """---
id: Invalid_ID!
name: Test
description: Test
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert any(err.code == "INVALID_ID_FORMAT" for err in result.errors)

    def test_missing_name_error(self) -> None:
        """Test error when name field is missing."""
        content = """---
id: test-skill
description: Test
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert any(err.code == "MISSING_NAME" for err in result.errors)

    def test_missing_description_error(self) -> None:
        """Test error when description field is missing."""
        content = """---
id: test-skill
name: Test
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert any(err.code == "MISSING_DESCRIPTION" for err in result.errors)

    def test_derive_id_from_name(self) -> None:
        """Test ID derivation from name when missing."""
        content = """---
name: My Awesome Skill!
description: A skill
---
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert result.spec.id == "my-awesome-skill"
        assert any(w.code == "MISSING_ID" for w in result.warnings)

    def test_skill_type_mapping(self) -> None:
        """Test skill type to generation strategy mapping."""
        mappings = [
            ("cloud-infrastructure", GenerationType.SCHEMA_FIRST),
            ("narrative", GenerationType.BEHAVIOR_DRIVEN),
            ("data-processing", GenerationType.TEMPLATE_BASED),
            ("api-client", GenerationType.HYBRID),
        ]

        for skill_type, expected_strategy in mappings:
            content = f"""---
id: test-skill
name: Test
description: Test
skillType: {skill_type}
---
"""
            result = parse_skill_spec_content(content)
            assert result.spec is not None
            assert result.spec.generation_strategy == expected_strategy

    def test_file_not_found(self) -> None:
        """Test error when file does not exist."""
        parser = SpecParser()
        result = parser.parse_file("/nonexistent/file.md")

        assert not result.is_valid
        assert any(err.code == "FILE_NOT_FOUND" for err in result.errors)

    def test_parse_file_success(self) -> None:
        """Test parsing from file path."""
        with NamedTemporaryFile(mode="w", suffix=".md", delete=False) as f:
            f.write("---\nid: file-skill\nname: File Skill\ndescription: From file\n---\n")
            f.flush()

            result = parse_skill_spec(f.name)

            assert result.is_valid
            assert result.spec is not None
            assert result.spec.id == "file-skill"
            assert result.spec.source_path is not None

    def test_ast_building(self) -> None:
        """Test AST construction from content."""
        content = """---
id: ast-skill
name: AST Skill
description: Test AST
---
## Section 1
Content for section 1.

## Section 2
Content for section 2.
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert result.spec.ast is not None
        assert result.spec.ast.node_type == "root"

        # Check for frontmatter node
        fm_nodes = [c for c in result.spec.ast.children if c.node_type == "frontmatter"]
        assert len(fm_nodes) == 1

        # Check for heading nodes
        heading_nodes = [c for c in result.spec.ast.children if c.node_type.startswith("heading")]
        assert len(heading_nodes) >= 2

    def test_line_number_in_errors(self) -> None:
        """Test that errors include line numbers."""
        content = """---
id: bad ID!
name: Test
description: Test
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        id_errors = [e for e in result.errors if e.code == "INVALID_ID_FORMAT"]
        assert len(id_errors) == 1
        assert id_errors[0].line_number is not None
        assert id_errors[0].line_number == 2  # id field is on line 2

    def test_strict_mode_disabled(self) -> None:
        """Test parser with strict mode disabled."""
        parser = SpecParser(strict_mode=False, require_id=False)
        content = """---
name: Test
---
"""
        result = parser.parse_content(content)

        # With require_id=False, missing id should only be a warning
        assert not result.is_valid  # Still fails due to missing description
        assert not any(e.code == "MISSING_ID" for e in result.errors)

    def test_require_skill_type(self) -> None:
        """Test parser with required skill type."""
        parser = SpecParser(require_skill_type=True)
        content = """---
id: test-skill
name: Test
description: Test
---
"""
        result = parser.parse_content(content)

        assert not result.is_valid
        assert any(e.code == "MISSING_SKILL_TYPE" for e in result.errors)

    def test_invalid_properties_type(self) -> None:
        """Test error when properties is not a list."""
        content = """---
id: test-skill
name: Test
description: Test
properties:
  name: invalid
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert any(e.code == "INVALID_PROPERTIES_TYPE" for e in result.errors)

    def test_property_missing_name(self) -> None:
        """Test error when property is missing name field."""
        content = """---
id: test-skill
name: Test
description: Test
properties:
  - description: Missing name
    testable: true
---
"""
        result = parse_skill_spec_content(content)

        assert not result.is_valid
        assert any(e.code == "MISSING_PROPERTY_NAME" for e in result.errors)

    def test_custom_generation_strategy(self) -> None:
        """Test custom generation strategy overrides default."""
        content = """---
id: test-skill
name: Test
description: Test
skillType: cloud-infrastructure
generationStrategy: behavior-driven
---
"""
        result = parse_skill_spec_content(content)

        assert result.is_valid
        assert result.spec is not None
        assert result.spec.generation_strategy == GenerationType.BEHAVIOR_DRIVEN


class TestSpecParseResult:
    """Tests for SpecParseResult dataclass."""

    def test_error_count(self) -> None:
        """Test error count property."""
        result = SpecParseResult(
            is_valid=False,
            errors=[
                SpecParseError(code="TEST1", message="Error 1"),
                SpecParseError(code="TEST2", message="Error 2"),
            ],
        )
        assert result.error_count == 2

    def test_warning_count(self) -> None:
        """Test warning count property."""
        result = SpecParseResult(
            warnings=[
                SpecParseError(code="WARN1", message="Warning 1", severity="warning"),
            ],
        )
        assert result.warning_count == 1


class TestSkillType:
    """Tests for SkillType enum."""

    def test_from_string_valid(self) -> None:
        """Test conversion from valid string."""
        assert SkillType.from_string("cloud-infrastructure") == SkillType.CLOUD_INFRASTRUCTURE
        assert SkillType.from_string("narrative") == SkillType.NARRATIVE
        assert SkillType.from_string("data-processing") == SkillType.DATA_PROCESSING
        assert SkillType.from_string("api-client") == SkillType.API_CLIENT

    def test_from_string_invalid(self) -> None:
        """Test conversion from invalid string."""
        assert SkillType.from_string("invalid-type") == SkillType.UNKNOWN
        assert SkillType.from_string("") == SkillType.UNKNOWN

    def test_from_string_case_insensitive(self) -> None:
        """Test case-insensitive conversion."""
        assert SkillType.from_string("CLOUD-INFRASTRUCTURE") == SkillType.CLOUD_INFRASTRUCTURE
        assert SkillType.from_string("Narrative") == SkillType.NARRATIVE


class TestGenerationType:
    """Tests for GenerationType enum."""

    def test_from_string_valid(self) -> None:
        """Test conversion from valid string."""
        assert GenerationType.from_string("schema-first") == GenerationType.SCHEMA_FIRST
        assert GenerationType.from_string("behavior-driven") == GenerationType.BEHAVIOR_DRIVEN
        assert GenerationType.from_string("template-based") == GenerationType.TEMPLATE_BASED
        assert GenerationType.from_string("hybrid") == GenerationType.HYBRID

    def test_from_string_invalid(self) -> None:
        """Test conversion from invalid string."""
        assert GenerationType.from_string("invalid") == GenerationType.UNKNOWN


class TestASTNode:
    """Tests for ASTNode dataclass."""

    def test_node_creation(self) -> None:
        """Test creating an AST node."""
        node = ASTNode(
            node_type="test",
            content="test content",
            line_start=1,
            line_end=5,
        )

        assert node.node_type == "test"
        assert node.content == "test content"
        assert node.line_start == 1
        assert node.line_end == 5
        assert node.children == []
        assert node.metadata == {}

    def test_nested_nodes(self) -> None:
        """Test nested AST nodes."""
        child = ASTNode(node_type="child", content="child", line_start=2, line_end=3)
        parent = ASTNode(
            node_type="parent",
            content="parent",
            line_start=1,
            line_end=4,
            children=[child],
        )

        assert len(parent.children) == 1
        assert parent.children[0].node_type == "child"


class TestSpecParserProperties:
    """Property-based tests for spec parser."""

    def test_valid_id_roundtrip(self) -> None:
        """Valid kebab-case IDs should parse successfully."""
        valid_ids = ["my-skill", "test-123", "a-b-c", "skill"]
        for id_val in valid_ids:
            content = f"---\nid: {id_val}\nname: Test\ndescription: Test\n---\n"
            result = parse_skill_spec_content(content)
            assert result.is_valid, f"ID '{id_val}' should be valid"
            assert result.spec is not None
            assert result.spec.id == id_val

    def test_invalid_id_rejection(self) -> None:
        """Invalid IDs should be rejected with error."""
        invalid_ids = ["MySkill", "my_skill", "my skill", "my-skill!"]
        for id_val in invalid_ids:
            content = f"---\nid: {id_val}\nname: Test\ndescription: Test\n---\n"
            result = parse_skill_spec_content(content)
            assert not result.is_valid, f"ID '{id_val}' should be invalid"
            assert any(e.code == "INVALID_ID_FORMAT" for e in result.errors)

    def test_all_skill_types_supported(self) -> None:
        """All defined skill types should be parseable."""
        for skill_type in SkillType:
            if skill_type == SkillType.UNKNOWN:
                continue
            content = f"---\nid: test\nname: Test\ndescription: Test\nskillType: {skill_type.value}\n---\n"
            result = parse_skill_spec_content(content)
            assert result.is_valid
            assert result.spec is not None
            assert result.spec.skill_type == skill_type
