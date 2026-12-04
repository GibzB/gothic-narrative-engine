"""
Comprehensive validator for skill requests with JSON Schema validation.

This module provides the SkillValidator class for validating skill requests
against JSON Schema draft-07 specifications and returning detailed validation
results with field locations.

Validates: Requirements 1.4
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Callable

from skillforge_core.interfaces import DiagnosticError, Severity, ValidationResult


@dataclass
class ValidationError:
    """
    Detailed validation error with field location.

    Attributes:
        field: The field path where the error occurred (e.g., "parameters.name.type")
        message: Human-readable error message
        value: The invalid value (optional)
        constraint: The constraint that was violated (optional)
    """

    field: str
    message: str
    value: Any = None
    constraint: str | None = None

    def __str__(self) -> str:
        """Return a human-readable error representation."""
        if self.constraint:
            return f"{self.field}: {self.message} (constraint: {self.constraint})"
        return f"{self.field}: {self.message}"


# JSON Schema draft-07 type validators
SCHEMA_TYPES = {
    "string",
    "number",
    "integer",
    "boolean",
    "object",
    "array",
    "null",
}

# Required fields for a valid SkillRequest
REQUIRED_FIELDS = ["id", "name", "description", "parameters"]

# Field specifications for validation
FIELD_SPECS = {
    "id": {"type": "string", "min_length": 1, "pattern": r"^[a-zA-Z0-9_-]+$"},
    "name": {"type": "string", "min_length": 1, "max_length": 100, "pattern": r"^[a-zA-Z][a-zA-Z0-9_-]*$"},
    "description": {"type": "string", "min_length": 1, "max_length": 1000},
    "parameters": {"type": "object"},
    "returns": {"type": "object"},
    "language": {"type": "string", "enum": ["python", "typescript"]},
    "metadata": {"type": "object"},
    "source": {"type": "string", "nullable": True},
}


class SchemaValidator:
    """
    JSON Schema draft-07 validator for structured data.

    Validates data against JSON Schema specifications with detailed
    error reporting including field locations.

    Attributes:
        strict: If True, reject unknown fields and require all properties
    """

    def __init__(self, strict: bool = False) -> None:
        """Initialize the schema validator."""
        self.strict = strict

    def validate(self, data: dict[str, Any], schema: dict[str, Any]) -> ValidationResult:
        """
        Validate data against a JSON Schema.

        Args:
            data: The data to validate
            schema: The JSON Schema to validate against

        Returns:
            ValidationResult with detailed errors if validation fails
        """
        errors: list[str] = []
        warnings: list[str] = []

        validation_errors = self._validate_schema(data, schema, root_path="")
        for error in validation_errors:
            errors.append(str(error))

        if errors:
            return ValidationResult.failure(errors, warnings)

        return ValidationResult.success()

    def _validate_schema(
        self,
        data: Any,
        schema: dict[str, Any],
        root_path: str,
    ) -> list[ValidationError]:
        """
        Recursively validate data against a schema.

        Args:
            data: The data to validate
            schema: The schema to validate against
            root_path: Current path in the data structure

        Returns:
            List of ValidationError objects
        """
        errors: list[ValidationError] = []

        # Check type
        if "type" in schema:
            type_errors = self._validate_type(data, schema["type"], root_path)
            errors.extend(type_errors)
            if type_errors:
                return errors  # Type mismatch, skip further validation

        # Handle different types
        if isinstance(data, dict) and schema.get("type") == "object":
            errors.extend(self._validate_object(data, schema, root_path))
        elif isinstance(data, list) and schema.get("type") == "array":
            errors.extend(self._validate_array(data, schema, root_path))
        elif isinstance(data, str) and schema.get("type") == "string":
            errors.extend(self._validate_string(data, schema, root_path))
        elif isinstance(data, (int, float)) and schema.get("type") in ("number", "integer"):
            errors.extend(self._validate_number(data, schema, root_path))

        # Check enum
        if "enum" in schema:
            if data not in schema["enum"]:
                errors.append(
                    ValidationError(
                        field=root_path,
                        message=f"Value must be one of: {schema['enum']}",
                        value=data,
                        constraint="enum",
                    )
                )

        # Check const
        if "const" in schema:
            if data != schema["const"]:
                errors.append(
                    ValidationError(
                        field=root_path,
                        message=f"Value must be: {schema['const']}",
                        value=data,
                        constraint="const",
                    )
                )

        return errors

    def _validate_type(
        self,
        data: Any,
        expected_type: str | list[str],
        path: str,
    ) -> list[ValidationError]:
        """Validate that data matches the expected type."""
        errors: list[ValidationError] = []

        types = [expected_type] if isinstance(expected_type, str) else expected_type

        for t in types:
            if t == "null" and data is None:
                return []
            if t == "string" and isinstance(data, str):
                return []
            if t == "number" and isinstance(data, (int, float)) and not isinstance(data, bool):
                return []
            if t == "integer" and isinstance(data, int) and not isinstance(data, bool):
                return []
            if t == "boolean" and isinstance(data, bool):
                return []
            if t == "object" and isinstance(data, dict):
                return []
            if t == "array" and isinstance(data, list):
                return []

        errors.append(
            ValidationError(
                field=path,
                message=f"Expected type '{expected_type}', got '{type(data).__name__}'",
                value=data,
                constraint="type",
            )
        )
        return errors

    def _validate_object(
        self,
        data: dict[str, Any],
        schema: dict[str, Any],
        path: str,
    ) -> list[ValidationError]:
        """Validate an object against an object schema."""
        errors: list[ValidationError] = []

        # Check required properties
        required = schema.get("required", [])
        for prop in required:
            if prop not in data:
                errors.append(
                    ValidationError(
                        field=f"{path}.{prop}" if path else prop,
                        message=f"Required property '{prop}' is missing",
                        constraint="required",
                    )
                )

        # Validate properties
        properties = schema.get("properties", {})
        for key, value in data.items():
            prop_path = f"{path}.{key}" if path else key

            if key in properties:
                errors.extend(self._validate_schema(value, properties[key], prop_path))
            elif self.strict and "additionalProperties" not in schema:
                errors.append(
                    ValidationError(
                        field=prop_path,
                        message=f"Unknown property '{key}'",
                        constraint="additionalProperties",
                    )
                )

        # Check additionalProperties
        additional_props = schema.get("additionalProperties")
        if additional_props is not None and not isinstance(additional_props, bool):
            for key, value in data.items():
                if key not in properties:
                    prop_path = f"{path}.{key}" if path else key
                    errors.extend(self._validate_schema(value, additional_props, prop_path))

        # Check minProperties
        if "minProperties" in schema and len(data) < schema["minProperties"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"Object must have at least {schema['minProperties']} properties",
                    value=len(data),
                    constraint="minProperties",
                )
            )

        # Check maxProperties
        if "maxProperties" in schema and len(data) > schema["maxProperties"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"Object must have at most {schema['maxProperties']} properties",
                    value=len(data),
                    constraint="maxProperties",
                )
            )

        return errors

    def _validate_array(
        self,
        data: list[Any],
        schema: dict[str, Any],
        path: str,
    ) -> list[ValidationError]:
        """Validate an array against an array schema."""
        errors: list[ValidationError] = []

        # Check items
        if "items" in schema:
            items_schema = schema["items"]
            for i, item in enumerate(data):
                item_path = f"{path}[{i}]"
                errors.extend(self._validate_schema(item, items_schema, item_path))

        # Check minItems
        if "minItems" in schema and len(data) < schema["minItems"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"Array must have at least {schema['minItems']} items",
                    value=len(data),
                    constraint="minItems",
                )
            )

        # Check maxItems
        if "maxItems" in schema and len(data) > schema["maxItems"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"Array must have at most {schema['maxItems']} items",
                    value=len(data),
                    constraint="maxItems",
                )
            )

        # Check uniqueItems
        if schema.get("uniqueItems", False):
            try:
                if len(data) != len(set(repr(item) for item in data)):
                    errors.append(
                        ValidationError(
                            field=path,
                            message="Array items must be unique",
                            constraint="uniqueItems",
                        )
                    )
            except TypeError:
                # Items are not hashable, skip uniqueness check
                pass

        return errors

    def _validate_string(
        self,
        data: str,
        schema: dict[str, Any],
        path: str,
    ) -> list[ValidationError]:
        """Validate a string against a string schema."""
        errors: list[ValidationError] = []

        # Check minLength
        if "minLength" in schema and len(data) < schema["minLength"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"String must be at least {schema['minLength']} characters",
                    value=len(data),
                    constraint="minLength",
                )
            )

        # Check maxLength
        if "maxLength" in schema and len(data) > schema["maxLength"]:
            errors.append(
                ValidationError(
                    field=path,
                    message=f"String must be at most {schema['maxLength']} characters",
                    value=len(data),
                    constraint="maxLength",
                )
            )

        # Check pattern
        if "pattern" in schema:
            try:
                if not re.match(schema["pattern"], data):
                    errors.append(
                        ValidationError(
                            field=path,
                            message=f"String does not match pattern: {schema['pattern']}",
                            value=data,
                            constraint="pattern",
                        )
                    )
            except re.error as e:
                errors.append(
                    ValidationError(
                        field=path,
                        message=f"Invalid regex pattern: {e}",
                        constraint="pattern",
                    )
                )

        # Check format
        if "format" in schema:
            format_errors = self._validate_format(data, schema["format"], path)
            errors.extend(format_errors)

        return errors

    def _validate_number(
        self,
        data: int | float,
        schema: dict[str, Any],
        path: str,
    ) -> list[ValidationError]:
        """Validate a number against a number schema."""
        errors: list[ValidationError] = []

        # Check multipleOf
        if "multipleOf" in schema:
            if data % schema["multipleOf"] != 0:
                errors.append(
                    ValidationError(
                        field=path,
                        message=f"Number must be a multiple of {schema['multipleOf']}",
                        value=data,
                        constraint="multipleOf",
                    )
                )

        # Check minimum
        if "minimum" in schema:
            if schema.get("exclusiveMinimum", False):
                if data <= schema["minimum"]:
                    errors.append(
                        ValidationError(
                            field=path,
                            message=f"Number must be greater than {schema['minimum']}",
                            value=data,
                            constraint="exclusiveMinimum",
                        )
                    )
            else:
                if data < schema["minimum"]:
                    errors.append(
                        ValidationError(
                            field=path,
                            message=f"Number must be at least {schema['minimum']}",
                            value=data,
                            constraint="minimum",
                        )
                    )

        # Check maximum
        if "maximum" in schema:
            if schema.get("exclusiveMaximum", False):
                if data >= schema["maximum"]:
                    errors.append(
                        ValidationError(
                            field=path,
                            message=f"Number must be less than {schema['maximum']}",
                            value=data,
                            constraint="exclusiveMaximum",
                        )
                    )
            else:
                if data > schema["maximum"]:
                    errors.append(
                        ValidationError(
                            field=path,
                            message=f"Number must be at most {schema['maximum']}",
                            value=data,
                            constraint="maximum",
                        )
                    )

        return errors

    def _validate_format(self, value: str, format_type: str, path: str) -> list[ValidationError]:
        """Validate string format."""
        errors: list[ValidationError] = []

        format_validators = {
            "email": lambda v: "@" in v and "." in v.split("@")[-1],
            "uri": lambda v: v.startswith(("http://", "https://", "file://")),
            "date": lambda v: self._is_valid_iso_date(v),
            "date-time": lambda v: self._is_valid_iso_datetime(v),
        }

        if format_type in format_validators:
            if not format_validators[format_type](value):
                errors.append(
                    ValidationError(
                        field=path,
                        message=f"String does not match format: {format_type}",
                        value=value,
                        constraint="format",
                    )
                )

        return errors

    def _is_valid_iso_date(self, value: str) -> bool:
        """Check if value is a valid ISO 8601 date."""
        import datetime

        try:
            datetime.date.fromisoformat(value)
            return True
        except ValueError:
            return False

    def _is_valid_iso_datetime(self, value: str) -> bool:
        """Check if value is a valid ISO 8601 datetime."""
        import datetime

        try:
            datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
            return True
        except ValueError:
            return False


class SkillValidator:
    """
    Comprehensive validator for SkillRequest objects.

    Validates skill requests against JSON Schema draft-07 specifications,
    checking required fields, parameter schemas, and custom validation rules.

    Attributes:
        schema_validator: The underlying JSON Schema validator
        custom_rules: Dictionary of custom validation rules

    Example:
        >>> validator = SkillValidator()
        >>> result = validator.validate(request)
        >>> if not result.is_valid:
        ...     for error in result.errors:
        ...         print(error)
    """

    # JSON Schema for parameter definitions
    PARAMETER_SCHEMA: dict[str, Any] = {
        "type": "object",
        "properties": {
            "type": {
                "type": "string",
                "enum": ["string", "number", "integer", "boolean", "object", "array", "null"],
            },
            "description": {"type": "string"},
            "default": {},
            "enum": {"type": "array"},
            "minimum": {"type": "number"},
            "maximum": {"type": "number"},
            "minLength": {"type": "integer", "minimum": 0},
            "maxLength": {"type": "integer", "minimum": 0},
            "pattern": {"type": "string"},
            "format": {"type": "string"},
            "items": {"type": "object"},
            "properties": {"type": "object"},
            "required": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["type"],
    }

    def __init__(self, strict: bool = False) -> None:
        """
        Initialize the skill validator.

        Args:
            strict: If True, reject unknown fields and enforce stricter validation
        """
        self.schema_validator = SchemaValidator(strict=strict)
        self.custom_rules: dict[str, Callable[[dict[str, Any]], list[str]]] = {}
        self._strict = strict

    def add_custom_rule(self, name: str, rule: callable) -> None:
        """
        Add a custom validation rule.

        Args:
            name: Name of the rule
            rule: Callable that takes the request and returns list of ValidationError
        """
        self.custom_rules[name] = rule

    def validate(self, request: Any) -> ValidationResult:
        """
        Validate a skill request.

        Args:
            request: The request to validate (should be SkillRequest or dict)

        Returns:
            ValidationResult with detailed errors if validation fails

        Validates: Requirements 1.4
        """
        errors: list[str] = []
        warnings: list[str] = []

        # Convert dataclass to dict if needed
        if hasattr(request, "__dataclass_fields__"):
            request_dict = {
                field: getattr(request, field)
                for field in request.__dataclass_fields__
            }
        elif isinstance(request, dict):
            request_dict = request
        else:
            errors.append("Request must be a SkillRequest or dict")
            return ValidationResult.failure(errors, warnings)

        # Validate required fields
        validation_errors = self._validate_required_fields(request_dict)
        for error in validation_errors:
            errors.append(str(error))

        # Validate field types and constraints
        if not errors:  # Only continue if required fields are present
            validation_errors = self._validate_field_constraints(request_dict)
            for error in validation_errors:
                errors.append(str(error))

        # Validate parameter schemas
        if "parameters" in request_dict and request_dict["parameters"]:
            validation_errors = self._validate_parameters(request_dict["parameters"])
            for error in validation_errors:
                errors.append(str(error))

        # Validate returns schema
        if "returns" in request_dict and request_dict["returns"]:
            validation_errors = self._validate_returns(request_dict["returns"])
            for error in validation_errors:
                errors.append(str(error))

        # Run custom validation rules
        for rule_name, rule in self.custom_rules.items():
            try:
                rule_errors = rule(request_dict)
                for error in rule_errors:
                    errors.append(f"[{rule_name}] {error}")
            except Exception as e:
                warnings.append(f"Custom rule '{rule_name}' failed: {e}")

        if errors:
            return ValidationResult.failure(errors, warnings)

        return ValidationResult.success()

    def validate_schema(self, schema: dict[str, Any], value: Any) -> ValidationResult:
        """
        Validate a value against a JSON Schema.

        Args:
            schema: The JSON Schema to validate against
            value: The value to validate

        Returns:
            ValidationResult indicating schema compliance
        """
        return self.schema_validator.validate(value, schema)

    def _validate_required_fields(self, request: dict[str, Any]) -> list[ValidationError]:
        """Check that all required fields are present."""
        errors: list[ValidationError] = []

        for field_name in REQUIRED_FIELDS:
            if field_name not in request:
                errors.append(
                    ValidationError(
                        field=field_name,
                        message=f"Required field '{field_name}' is missing",
                        constraint="required",
                    )
                )
            elif request[field_name] is None:
                errors.append(
                    ValidationError(
                        field=field_name,
                        message=f"Required field '{field_name}' cannot be None",
                        value=None,
                        constraint="required",
                    )
                )

        return errors

    def _validate_field_constraints(self, request: dict[str, Any]) -> list[ValidationError]:
        """Validate field values against their constraints."""
        errors: list[ValidationError] = []

        for field_name, value in request.items():
            if field_name not in FIELD_SPECS:
                if self._strict:
                    errors.append(
                        ValidationError(
                            field=field_name,
                            message=f"Unknown field '{field_name}'",
                            constraint="unknown_field",
                        )
                    )
                continue

            spec = FIELD_SPECS[field_name]
            field_errors = self._validate_field_value(field_name, value, spec)
            errors.extend(field_errors)

        return errors

    def _validate_field_value(
        self,
        field_name: str,
        value: Any,
        spec: dict[str, Any],
    ) -> list[ValidationError]:
        """Validate a single field value against its specification."""
        errors: list[ValidationError] = []

        # Check nullable
        if value is None:
            if spec.get("nullable", False):
                return []
            if "nullable" not in spec:
                return []  # Allow None by default for optional fields
            errors.append(
                ValidationError(
                    field=field_name,
                    message=f"Field '{field_name}' cannot be None",
                    constraint="nullable",
                )
            )
            return errors

        # Check type
        expected_type = spec.get("type")
        if expected_type:
            type_errors = self._check_type(field_name, value, expected_type)
            errors.extend(type_errors)
            if type_errors:
                return errors

        # Check enum
        if "enum" in spec and value not in spec["enum"]:
            errors.append(
                ValidationError(
                    field=field_name,
                    message=f"Value must be one of: {spec['enum']}",
                    value=value,
                    constraint="enum",
                )
            )

        # Check string constraints
        if isinstance(value, str):
            if "min_length" in spec and len(value) < spec["min_length"]:
                errors.append(
                    ValidationError(
                        field=field_name,
                        message=f"String must be at least {spec['min_length']} characters",
                        value=len(value),
                        constraint="minLength",
                    )
                )

            if "max_length" in spec and len(value) > spec["max_length"]:
                errors.append(
                    ValidationError(
                        field=field_name,
                        message=f"String must be at most {spec['max_length']} characters",
                        value=len(value),
                        constraint="maxLength",
                    )
                )

            if "pattern" in spec:
                try:
                    if not re.match(spec["pattern"], value):
                        errors.append(
                            ValidationError(
                                field=field_name,
                                message=f"String does not match pattern: {spec['pattern']}",
                                value=value,
                                constraint="pattern",
                            )
                        )
                except re.error as e:
                    errors.append(
                        ValidationError(
                            field=field_name,
                            message=f"Invalid regex pattern: {e}",
                            constraint="pattern",
                        )
                    )

        return errors

    def _check_type(
        self,
        field_name: str,
        value: Any,
        expected_type: str,
    ) -> list[ValidationError]:
        """Check that a value matches the expected type."""
        type_map = {
            "string": str,
            "number": (int, float),
            "integer": int,
            "boolean": bool,
            "object": dict,
            "array": list,
        }

        if expected_type not in type_map:
            return []  # Unknown type, skip validation

        expected = type_map[expected_type]
        if expected_type == "number":
            if isinstance(value, bool):  # bool is a subclass of int
                return [
                    ValidationError(
                        field=field_name,
                        message=f"Expected type 'number', got 'boolean'",
                        value=value,
                        constraint="type",
                    )
                ]
            if not isinstance(value, (int, float)):
                return [
                    ValidationError(
                        field=field_name,
                        message=f"Expected type 'number', got '{type(value).__name__}'",
                        value=value,
                        constraint="type",
                    )
                ]
        elif expected_type == "integer":
            if isinstance(value, bool):  # bool is a subclass of int
                return [
                    ValidationError(
                        field=field_name,
                        message=f"Expected type 'integer', got 'boolean'",
                        value=value,
                        constraint="type",
                    )
                ]
            if not isinstance(value, int):
                return [
                    ValidationError(
                        field=field_name,
                        message=f"Expected type 'integer', got '{type(value).__name__}'",
                        value=value,
                        constraint="type",
                    )
                ]
        elif not isinstance(value, expected):
            return [
                ValidationError(
                    field=field_name,
                    message=f"Expected type '{expected_type}', got '{type(value).__name__}'",
                    value=value,
                    constraint="type",
                )
            ]

        return []

    def _validate_parameters(self, parameters: dict[str, Any]) -> list[ValidationError]:
        """
        Validate parameter definitions against JSON Schema draft-07.

        Args:
            parameters: Dictionary of parameter definitions

        Returns:
            List of validation errors
        """
        errors: list[ValidationError] = []

        if not isinstance(parameters, dict):
            errors.append(
                ValidationError(
                    field="parameters",
                    message="Parameters must be an object",
                    value=type(parameters).__name__,
                    constraint="type",
                )
            )
            return errors

        for param_name, param_def in parameters.items():
            param_path = f"parameters.{param_name}"

            if not isinstance(param_def, dict):
                errors.append(
                    ValidationError(
                        field=param_path,
                        message="Parameter definition must be an object",
                        value=type(param_def).__name__,
                        constraint="type",
                    )
                )
                continue

            # Validate against parameter schema
            schema_errors = self.schema_validator._validate_schema(
                param_def, self.PARAMETER_SCHEMA, param_path
            )
            errors.extend(schema_errors)

            # Additional validation for specific parameter types
            if "type" in param_def:
                type_errors = self._validate_parameter_type(param_def, param_path)
                errors.extend(type_errors)

        return errors

    def _validate_parameter_type(
        self,
        param_def: dict[str, Any],
        param_path: str,
    ) -> list[ValidationError]:
        """Validate type-specific constraints on a parameter."""
        errors: list[ValidationError] = []
        param_type = param_def.get("type")

        # Validate string constraints
        if param_type == "string":
            if "minLength" in param_def and not isinstance(param_def["minLength"], int):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.minLength",
                        message="minLength must be an integer",
                        value=param_def["minLength"],
                        constraint="type",
                    )
                )
            if "maxLength" in param_def and not isinstance(param_def["maxLength"], int):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.maxLength",
                        message="maxLength must be an integer",
                        value=param_def["maxLength"],
                        constraint="type",
                    )
                )
            if "pattern" in param_def:
                try:
                    re.compile(param_def["pattern"])
                except re.error as e:
                    errors.append(
                        ValidationError(
                            field=f"{param_path}.pattern",
                            message=f"Invalid regex pattern: {e}",
                            constraint="pattern",
                        )
                    )

        # Validate number constraints
        if param_type in ("number", "integer"):
            if "minimum" in param_def and not isinstance(param_def["minimum"], (int, float)):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.minimum",
                        message="minimum must be a number",
                        value=param_def["minimum"],
                        constraint="type",
                    )
                )
            if "maximum" in param_def and not isinstance(param_def["maximum"], (int, float)):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.maximum",
                        message="maximum must be a number",
                        value=param_def["maximum"],
                        constraint="type",
                    )
                )
            if "minimum" in param_def and "maximum" in param_def:
                if param_def["minimum"] > param_def["maximum"]:
                    errors.append(
                        ValidationError(
                            field=param_path,
                            message="minimum cannot be greater than maximum",
                            constraint="range",
                        )
                    )

        # Validate array constraints
        if param_type == "array":
            if "items" in param_def and not isinstance(param_def["items"], dict):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.items",
                        message="items must be a schema object",
                        value=type(param_def["items"]).__name__,
                        constraint="type",
                    )
                )

        # Validate object constraints
        if param_type == "object":
            if "properties" in param_def and not isinstance(param_def["properties"], dict):
                errors.append(
                    ValidationError(
                        field=f"{param_path}.properties",
                        message="properties must be an object",
                        value=type(param_def["properties"]).__name__,
                        constraint="type",
                    )
                )
            if "required" in param_def:
                if not isinstance(param_def["required"], list):
                    errors.append(
                        ValidationError(
                            field=f"{param_path}.required",
                            message="required must be an array",
                            value=type(param_def["required"]).__name__,
                            constraint="type",
                        )
                    )
                elif not all(isinstance(item, str) for item in param_def["required"]):
                    errors.append(
                        ValidationError(
                            field=f"{param_path}.required",
                            message="required array items must be strings",
                            constraint="type",
                        )
                    )

        return errors

    def _validate_returns(self, returns: dict[str, Any]) -> list[ValidationError]:
        """
        Validate the returns schema.

        Args:
            returns: The returns schema definition

        Returns:
            List of validation errors
        """
        errors: list[ValidationError] = []

        if not isinstance(returns, dict):
            errors.append(
                ValidationError(
                    field="returns",
                    message="Returns must be an object",
                    value=type(returns).__name__,
                    constraint="type",
                )
            )
            return errors

        # Validate type field
        if "type" in returns:
            if returns["type"] not in SCHEMA_TYPES:
                errors.append(
                    ValidationError(
                        field="returns.type",
                        message=f"Invalid type: {returns['type']}. Must be one of: {SCHEMA_TYPES}",
                        value=returns["type"],
                        constraint="enum",
                    )
                )

        return errors


def validate_skill_request(request: Any) -> ValidationResult:
    """
    Convenience function to validate a skill request.

    Args:
        request: The request to validate

    Returns:
        ValidationResult with detailed errors if validation fails
    """
    validator = SkillValidator()
    return validator.validate(request)
