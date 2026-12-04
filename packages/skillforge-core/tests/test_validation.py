"""
Tests for the validation module.

This module contains unit tests and property-based tests for:
- SkillValidator: Comprehensive skill request validation
- SchemaValidator: JSON Schema draft-07 validation
- ValidationError: Detailed error reporting

Validates: Requirements 1.4
"""

from __future__ import annotations

import pytest
from hypothesis import given, strategies as st, settings, assume

from skillforge_core.interfaces import SkillRequest, ValidationResult
from skillforge_core.validation import (
    SchemaValidator,
    SkillValidator,
    ValidationError,
    validate_skill_request,
)


# =============================================================================
# Unit Tests for ValidationError
# =============================================================================


class TestValidationError:
    """Tests for ValidationError dataclass."""

    def test_str_representation_basic(self) -> None:
        """Test string representation without constraint."""
        error = ValidationError(field="name", message="Field is required")
        assert str(error) == "name: Field is required"

    def test_str_representation_with_constraint(self) -> None:
        """Test string representation with constraint."""
        error = ValidationError(
            field="name",
            message="Field is required",
            constraint="required",
        )
        assert str(error) == "name: Field is required (constraint: required)"

    def test_str_representation_with_value(self) -> None:
        """Test that value is stored but not in string."""
        error = ValidationError(
            field="count",
            message="Must be positive",
            value=-5,
            constraint="minimum",
        )
        assert error.value == -5
        assert "count" in str(error)
        assert "minimum" in str(error)


# =============================================================================
# Unit Tests for SchemaValidator
# =============================================================================


class TestSchemaValidator:
    """Tests for JSON Schema draft-07 validation."""

    def test_validate_simple_string(self) -> None:
        """Test validation of a simple string schema."""
        schema = {"type": "string"}
        validator = SchemaValidator()
        result = validator.validate({"value": "hello"}, {"type": "object", "properties": {"value": schema}})
        assert result.is_valid

    def test_validate_string_min_length(self) -> None:
        """Test string minLength constraint."""
        schema = {"type": "string", "minLength": 3}
        validator = SchemaValidator()
        result = validator.validate({"value": "ab"}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("minLength" in e for e in result.errors)

    def test_validate_string_max_length(self) -> None:
        """Test string maxLength constraint."""
        schema = {"type": "string", "maxLength": 5}
        validator = SchemaValidator()
        result = validator.validate({"value": "too long"}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("maxLength" in e for e in result.errors)

    def test_validate_string_pattern(self) -> None:
        """Test string pattern constraint."""
        schema = {"type": "string", "pattern": r"^[a-z]+$"}
        validator = SchemaValidator()
        result = validator.validate({"value": "hello123"}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("pattern" in e for e in result.errors)

    def test_validate_number_minimum(self) -> None:
        """Test number minimum constraint."""
        schema = {"type": "number", "minimum": 0}
        validator = SchemaValidator()
        result = validator.validate({"value": -5}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("minimum" in e for e in result.errors)

    def test_validate_number_maximum(self) -> None:
        """Test number maximum constraint."""
        schema = {"type": "number", "maximum": 100}
        validator = SchemaValidator()
        result = validator.validate({"value": 150}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("maximum" in e for e in result.errors)

    def test_validate_enum(self) -> None:
        """Test enum constraint."""
        schema = {"type": "string", "enum": ["python", "typescript"]}
        validator = SchemaValidator()
        result = validator.validate({"value": "ruby"}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("enum" in e for e in result.errors)

    def test_validate_required_properties(self) -> None:
        """Test required property constraint."""
        schema = {
            "type": "object",
            "properties": {"name": {"type": "string"}},
            "required": ["name"],
        }
        validator = SchemaValidator()
        result = validator.validate({}, schema)
        assert not result.is_valid
        assert any("required" in e for e in result.errors)

    def test_validate_array_items(self) -> None:
        """Test array items validation."""
        schema = {
            "type": "array",
            "items": {"type": "string"},
        }
        validator = SchemaValidator()
        result = validator.validate({"items": ["a", 1, "b"]}, {"type": "object", "properties": {"items": schema}})
        assert not result.is_valid

    def test_validate_array_min_items(self) -> None:
        """Test array minItems constraint."""
        schema = {"type": "array", "minItems": 2}
        validator = SchemaValidator()
        result = validator.validate({"value": []}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("minItems" in e for e in result.errors)

    def test_validate_array_max_items(self) -> None:
        """Test array maxItems constraint."""
        schema = {"type": "array", "maxItems": 2}
        validator = SchemaValidator()
        result = validator.validate({"value": [1, 2, 3]}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("maxItems" in e for e in result.errors)

    def test_validate_nested_object(self) -> None:
        """Test nested object validation."""
        schema = {
            "type": "object",
            "properties": {
                "user": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "age": {"type": "integer", "minimum": 0},
                    },
                    "required": ["name"],
                }
            },
        }
        validator = SchemaValidator()
        result = validator.validate({"user": {"age": -5}}, schema)
        assert not result.is_valid

    def test_validate_type_mismatch(self) -> None:
        """Test type mismatch error."""
        schema = {"type": "string"}
        validator = SchemaValidator()
        result = validator.validate({"value": 123}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        assert any("type" in e for e in result.errors)

    def test_validate_multiple_types(self) -> None:
        """Test union type validation."""
        schema = {"type": ["string", "null"]}
        validator = SchemaValidator()
        result1 = validator.validate({"value": "hello"}, {"type": "object", "properties": {"value": schema}})
        result2 = validator.validate({"value": None}, {"type": "object", "properties": {"value": schema}})
        assert result1.is_valid
        assert result2.is_valid

    def test_validate_integer_type(self) -> None:
        """Test integer type validation."""
        schema = {"type": "integer"}
        validator = SchemaValidator()
        # Float should fail
        result = validator.validate({"value": 3.14}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid
        # Integer should pass
        result = validator.validate({"value": 42}, {"type": "object", "properties": {"value": schema}})
        assert result.is_valid

    def test_validate_boolean_not_integer(self) -> None:
        """Test that boolean is not accepted as integer."""
        schema = {"type": "integer"}
        validator = SchemaValidator()
        result = validator.validate({"value": True}, {"type": "object", "properties": {"value": schema}})
        assert not result.is_valid

    def test_validate_strict_mode_unknown_field(self) -> None:
        """Test strict mode rejects unknown fields."""
        schema = {
            "type": "object",
            "properties": {"name": {"type": "string"}},
        }
        validator = SchemaValidator(strict=True)
        result = validator.validate({"name": "test", "unknown": "field"}, schema)
        assert not result.is_valid
        assert any("unknown" in e.lower() for e in result.errors)


# =============================================================================
# Unit Tests for SkillValidator
# =============================================================================


class TestSkillValidator:
    """Tests for SkillValidator class."""

    def test_validate_valid_request(self) -> None:
        """Test validation of a valid skill request."""
        request = SkillRequest(
            id="skill-001",
            name="greeter",
            description="A greeting skill",
            parameters={"name": {"type": "string", "description": "Name to greet"}},
        )
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_missing_id(self) -> None:
        """Test validation fails when id is missing."""
        request = {
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("id" in e for e in result.errors)

    def test_validate_missing_name(self) -> None:
        """Test validation fails when name is missing."""
        request = {
            "id": "skill-001",
            "description": "A greeting skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("name" in e for e in result.errors)

    def test_validate_missing_description(self) -> None:
        """Test validation fails when description is missing."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("description" in e for e in result.errors)

    def test_validate_missing_parameters(self) -> None:
        """Test validation fails when parameters is missing."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("parameters" in e for e in result.errors)

    def test_validate_invalid_id_pattern(self) -> None:
        """Test validation fails for invalid id pattern."""
        request = {
            "id": "invalid id!",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("id" in e for e in result.errors)

    def test_validate_invalid_name_pattern(self) -> None:
        """Test validation fails for invalid name pattern."""
        request = {
            "id": "skill-001",
            "name": "123invalid",
            "description": "A greeting skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("name" in e for e in result.errors)

    def test_validate_empty_description(self) -> None:
        """Test validation fails for empty description."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("description" in e for e in result.errors)

    def test_validate_invalid_language(self) -> None:
        """Test validation fails for invalid language."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
            "language": "ruby",
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("language" in e for e in result.errors)

    def test_validate_parameter_missing_type(self) -> None:
        """Test validation fails when parameter type is missing."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {
                "name": {"description": "Name to greet"}
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("type" in e for e in result.errors)

    def test_validate_parameter_invalid_type(self) -> None:
        """Test validation fails for invalid parameter type."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {
                "name": {"type": "invalid_type"}
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid

    def test_validate_parameter_string_constraints(self) -> None:
        """Test validation of string parameter constraints."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {
                "name": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 100,
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_parameter_number_constraints(self) -> None:
        """Test validation of number parameter constraints."""
        request = {
            "id": "skill-001",
            "name": "counter",
            "description": "Count something",
            "parameters": {
                "count": {
                    "type": "integer",
                    "minimum": 0,
                    "maximum": 100,
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_parameter_invalid_regex_pattern(self) -> None:
        """Test validation fails for invalid regex pattern."""
        request = {
            "id": "skill-001",
            "name": "validator",
            "description": "Validate input",
            "parameters": {
                "email": {
                    "type": "string",
                    "pattern": "[invalid(regex",
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert any("pattern" in e for e in result.errors)

    def test_validate_parameter_array_with_items(self) -> None:
        """Test validation of array parameter with items."""
        request = {
            "id": "skill-001",
            "name": "processor",
            "description": "Process items",
            "parameters": {
                "items": {
                    "type": "array",
                    "items": {"type": "string"},
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_parameter_object_with_properties(self) -> None:
        """Test validation of object parameter with properties."""
        request = {
            "id": "skill-001",
            "name": "processor",
            "description": "Process user",
            "parameters": {
                "user": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "age": {"type": "integer"},
                    },
                    "required": ["name"],
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_returns_schema(self) -> None:
        """Test validation of returns schema."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
            "returns": {"type": "string"},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_returns_invalid_type(self) -> None:
        """Test validation fails for invalid returns type."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
            "returns": {"type": "invalid"},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid

    def test_validate_non_object_request(self) -> None:
        """Test validation fails for non-object request."""
        validator = SkillValidator()
        result = validator.validate("not an object")
        assert not result.is_valid
        assert any("SkillRequest" in e or "dict" in e for e in result.errors)

    def test_validate_strict_mode(self) -> None:
        """Test strict mode rejects unknown fields."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
            "unknown_field": "value",
        }
        validator = SkillValidator(strict=True)
        result = validator.validate(request)
        assert not result.is_valid

    def test_custom_validation_rule(self) -> None:
        """Test adding custom validation rules."""
        def no_test_prefix(request: dict) -> list[str]:
            errors = []
            if request.get("name", "").startswith("test_"):
                errors.append("Skill names cannot start with 'test_'")
            return errors

        validator = SkillValidator()
        validator.add_custom_rule("no_test_prefix", no_test_prefix)

        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "A test skill",
            "parameters": {},
        }
        result = validator.validate(request)
        assert not result.is_valid
        assert any("test_" in e for e in result.errors)

    def test_validate_skill_request_dataclass(self) -> None:
        """Test validation of SkillRequest dataclass."""
        request = SkillRequest(
            id="skill-001",
            name="greeter",
            description="A greeting skill",
            parameters={"name": {"type": "string"}},
        )
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_validate_dict_request(self) -> None:
        """Test validation of dict request."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A greeting skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_convenience_function(self) -> None:
        """Test the convenience validate_skill_request function."""
        request = SkillRequest(
            id="skill-001",
            name="greeter",
            description="A greeting skill",
            parameters={},
        )
        result = validate_skill_request(request)
        assert result.is_valid


# =============================================================================
# Property-Based Tests
# =============================================================================


class TestPropertyBasedValidation:
    """Property-based tests for validation."""

    @given(
        id_str=st.text(
            alphabet=st.characters(whitelist_categories=(), whitelist_characters='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'),
            min_size=1, max_size=50
        ),
        name_str=st.builds(
            lambda first, rest: first + rest,
            st.text(alphabet=st.characters(whitelist_categories=(), whitelist_characters='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'), min_size=1, max_size=1),
            st.text(
                alphabet=st.characters(whitelist_categories=(), whitelist_characters='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'),
                min_size=0, max_size=49
            )
        ),
        description_str=st.text(min_size=1, max_size=500),
    )
    @settings(max_examples=50)
    def test_valid_alphanumeric_ids_names(
        self,
        id_str: str,
        name_str: str,
        description_str: str,
    ) -> None:
        """
        Property: Valid alphanumeric IDs and names always pass validation.

        Validates: Requirements 1.4 - Valid requests should pass validation.
        """
        # Skip if description is empty after stripping
        assume(description_str.strip())

        request = {
            "id": id_str,
            "name": name_str,
            "description": description_str,
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid request failed: {result.errors}"

    @given(
        param_type=st.sampled_from(["string", "number", "integer", "boolean", "array", "object"]),
    )
    @settings(max_examples=20)
    def test_all_valid_parameter_types_accepted(self, param_type: str) -> None:
        """
        Property: All valid JSON Schema types are accepted for parameters.

        Validates: Requirements 1.4 - Valid parameter types should be accepted.
        """
        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "Test skill",
            "parameters": {
                "param": {"type": param_type}
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid parameter type {param_type} rejected: {result.errors}"

    @given(
        language=st.sampled_from(["python", "typescript"]),
    )
    @settings(max_examples=10)
    def test_valid_languages_accepted(self, language: str) -> None:
        """
        Property: Only 'python' and 'typescript' are accepted as languages.

        Validates: Requirements 1.4 - Language field validation.
        """
        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "Test skill",
            "parameters": {},
            "language": language,
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid language {language} rejected: {result.errors}"

    @given(
        min_len=st.integers(min_value=0, max_value=100),
        max_len=st.integers(min_value=0, max_value=100),
    )
    @settings(max_examples=20)
    def test_string_constraints_validated(self, min_len: int, max_len: int) -> None:
        """
        Property: String constraints are validated correctly.

        Validates: Requirements 1.4 - Parameter constraint validation.
        """
        assume(min_len <= max_len)  # Skip invalid combinations

        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "Test skill",
            "parameters": {
                "text": {
                    "type": "string",
                    "minLength": min_len,
                    "maxLength": max_len,
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid string constraints rejected: {result.errors}"

    @given(
        minimum=st.floats(min_value=-1000, max_value=1000),
        maximum=st.floats(min_value=-1000, max_value=1000),
    )
    @settings(max_examples=20)
    def test_number_constraints_validated(self, minimum: float, maximum: float) -> None:
        """
        Property: Number constraints are validated correctly.

        Validates: Requirements 1.4 - Parameter constraint validation.
        """
        assume(minimum <= maximum)  # Skip invalid combinations

        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "Test skill",
            "parameters": {
                "value": {
                    "type": "number",
                    "minimum": minimum,
                    "maximum": maximum,
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid number constraints rejected: {result.errors}"

    @given(
        required_fields=st.lists(st.text(min_size=1, max_size=20), min_size=0, max_size=5),
    )
    @settings(max_examples=20)
    def test_object_required_fields_validated(self, required_fields: list[str]) -> None:
        """
        Property: Object required fields specification is validated.

        Validates: Requirements 1.4 - Object parameter validation.
        """
        request = {
            "id": "skill-001",
            "name": "test_skill",
            "description": "Test skill",
            "parameters": {
                "obj": {
                    "type": "object",
                    "required": required_fields,
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid, f"Valid object required fields rejected: {result.errors}"


# =============================================================================
# Edge Case Tests
# =============================================================================


class TestEdgeCases:
    """Tests for edge cases and boundary conditions."""

    def test_empty_parameters_allowed(self) -> None:
        """Test that empty parameters object is allowed."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "No parameters skill",
            "parameters": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_null_source_allowed(self) -> None:
        """Test that null source is allowed."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A skill",
            "parameters": {},
            "source": None,
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_empty_metadata_allowed(self) -> None:
        """Test that empty metadata object is allowed."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A skill",
            "parameters": {},
            "metadata": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_empty_returns_allowed(self) -> None:
        """Test that empty returns object is allowed."""
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A skill",
            "parameters": {},
            "returns": {},
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_multiple_validation_errors(self) -> None:
        """Test that multiple errors are collected."""
        request = {
            "id": "",  # Invalid: empty
            "name": "",  # Invalid: empty
            "description": "",  # Invalid: empty
            "parameters": "not an object",  # Invalid: not an object
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid
        assert len(result.errors) >= 3  # Should have multiple errors

    def test_deeply_nested_parameters(self) -> None:
        """Test validation of deeply nested parameter schemas."""
        request = {
            "id": "skill-001",
            "name": "nested",
            "description": "Deeply nested parameters",
            "parameters": {
                "config": {
                    "type": "object",
                    "properties": {
                        "database": {
                            "type": "object",
                            "properties": {
                                "connection": {
                                    "type": "object",
                                    "properties": {
                                        "host": {"type": "string"},
                                        "port": {"type": "integer", "minimum": 1, "maximum": 65535},
                                    },
                                },
                            },
                        },
                    },
                },
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_skillrequest_with_invalid_parameters_type(self) -> None:
        """Test SkillRequest with parameters that have invalid type field."""
        # Create request via dict to bypass __post_init__ validation
        request = {
            "id": "skill-001",
            "name": "greeter",
            "description": "A skill",
            "parameters": {
                "input": {
                    "type": "string",
                    "minLength": "five",  # Invalid: should be integer
                }
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert not result.is_valid

    def test_validation_result_success_factory(self) -> None:
        """Test ValidationResult.success factory method."""
        result = ValidationResult.success()
        assert result.is_valid
        assert result.errors == []
        assert result.warnings == []

    def test_validation_result_failure_factory(self) -> None:
        """Test ValidationResult.failure factory method."""
        result = ValidationResult.failure(
            errors=["Field is required"],
            warnings=["Deprecated field used"]
        )
        assert not result.is_valid
        assert "Field is required" in result.errors
        assert "Deprecated field used" in result.warnings


# =============================================================================
# Integration Tests
# =============================================================================


class TestValidationIntegration:
    """Integration tests for validation module."""

    def test_full_skill_request_validation(self) -> None:
        """Test complete validation of a realistic skill request."""
        request = {
            "id": "data-processor-001",
            "name": "process_data",
            "description": "Process input data and return transformed results",
            "parameters": {
                "input": {
                    "type": "object",
                    "description": "Input data to process",
                    "properties": {
                        "items": {
                            "type": "array",
                            "items": {"type": "string"},
                            "description": "List of items to process",
                        },
                        "options": {
                            "type": "object",
                            "properties": {
                                "uppercase": {"type": "boolean"},
                                "prefix": {"type": "string"},
                            },
                        },
                    },
                    "required": ["items"],
                },
                "count": {
                    "type": "integer",
                    "description": "Number of items to return",
                    "minimum": 1,
                    "maximum": 100,
                    "default": 10,
                },
            },
            "returns": {
                "type": "object",
                "properties": {
                    "items": {"type": "array"},
                    "count": {"type": "integer"},
                },
            },
            "language": "python",
            "metadata": {
                "version": "1.0.0",
                "author": "test",
            },
        }
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_typescript_language_validation(self) -> None:
        """Test validation of TypeScript skill request."""
        request = SkillRequest(
            id="ts-skill-001",
            name="typescript_skill",
            description="A TypeScript skill",
            parameters={},
            language="typescript",
        )
        validator = SkillValidator()
        result = validator.validate(request)
        assert result.is_valid

    def test_schema_validator_direct_use(self) -> None:
        """Test direct use of SchemaValidator."""
        schema = {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "count": {"type": "integer", "minimum": 0},
            },
            "required": ["name"],
        }
        validator = SkillValidator()

        # Valid data
        result = validator.validate_schema(schema, {"name": "test", "count": 5})
        assert result.is_valid

        # Invalid data
        result = validator.validate_schema(schema, {"count": -5})
        assert not result.is_valid
