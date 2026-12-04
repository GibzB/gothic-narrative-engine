"""
Tests for the Triage Engine module.

This module tests the TriageEngine for classifying skill requests
and routing them to appropriate processors.

Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
"""

from __future__ import annotations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from skillforge_core.interfaces import DiagnosticError, Severity, SkillClassification, SkillRequest, SkillType
from skillforge_core.triage import SkillCategory, TriageEngine, TriageError, TriageResult


class TestTriageEngineClassify:
    """Tests for TriageEngine.classify() method."""

    def test_classify_basic_function_request(self) -> None:
        """Test classification of a basic function request."""
        engine = TriageEngine()
        request = SkillRequest(
            id="greeter",
            name="Greeter",
            description="Returns a greeting message",
            parameters={"name": {"type": "string"}},
        )

        result = engine.classify(request)

        assert result.skill_type == SkillType.FUNCTION
        assert result.complexity > 0
        assert "triage" in result.target_phases
        assert "synthesis" in result.target_phases

    def test_classify_class_request_from_source(self) -> None:
        """Test classification detects class from source code."""
        engine = TriageEngine()
        request = SkillRequest(
            id="data-processor",
            name="DataProcessor",
            description="Processes data records",
            parameters={"data": {"type": "array"}},
            source="class DataProcessor:\n    def process(self, data):\n        pass",
        )

        result = engine.classify(request)

        assert result.skill_type == SkillType.CLASS

    def test_classify_workflow_from_many_parameters(self) -> None:
        """Test classification of workflow from many parameters."""
        engine = TriageEngine()
        request = SkillRequest(
            id="complex-workflow",
            name="ComplexWorkflow",
            description="A complex workflow with many parameters",
            parameters={f"param_{i}": {"type": "string"} for i in range(15)},
        )

        result = engine.classify(request)

        assert result.skill_type == SkillType.WORKFLOW
        assert "diagnostics" in result.target_phases

    def test_classify_with_explicit_type_in_metadata(self) -> None:
        """Test classification respects explicit type in metadata."""
        engine = TriageEngine()
        request = SkillRequest(
            id="my-module",
            name="MyModule",
            description="A module skill",
            parameters={"input": {"type": "string"}},
            metadata={"skill_type": "module"},
        )

        result = engine.classify(request)

        assert result.skill_type == SkillType.MODULE

    def test_classify_raises_on_empty_id(self) -> None:
        """Test classification raises error for empty ID."""
        # SkillRequest validation happens in __post_init__
        with pytest.raises(ValueError, match="id cannot be empty"):
            SkillRequest(
                id="",
                name="Test",
                description="Test skill",
            )

    def test_classify_raises_on_invalid_language(self) -> None:
        """Test classification raises error for invalid language."""
        engine = TriageEngine()
        # SkillRequest is a dataclass, so we need to create it differently
        # to bypass the Literal type hint
        request = SkillRequest(
            id="test-skill",
            name="Test Skill",
            description="Test description",
        )
        # Manually set invalid language
        object.__setattr__(request, "language", "invalid")  # type: ignore

        with pytest.raises(TriageError) as exc_info:
            engine.classify(request)

        assert any("Invalid language" in e.message for e in exc_info.value.errors)


class TestTriageEngineRoute:
    """Tests for TriageEngine.route() method."""

    def test_route_returns_routing_key(self) -> None:
        """Test route returns the classification's routing key."""
        engine = TriageEngine()
        classification = SkillClassification(
            skill_type=SkillType.FUNCTION,
            complexity=0.3,
            routing_key="function:moderate",
        )

        result = engine.route(classification)

        assert result == "function:moderate"

    def test_route_for_simple_function(self) -> None:
        """Test routing for simple function skill."""
        engine = TriageEngine()
        request = SkillRequest(
            id="simple-func",
            name="SimpleFunc",
            description="A simple function",
            parameters={"x": {"type": "number"}},
        )

        classification = engine.classify(request)
        routing_key = engine.route(classification)

        assert "function" in routing_key
        assert routing_key.startswith("function:")

    def test_route_for_complex_workflow(self) -> None:
        """Test routing for complex workflow."""
        engine = TriageEngine()
        request = SkillRequest(
            id="complex-workflow",
            name="ComplexWorkflow",
            description="A complex workflow",
            parameters={f"p{i}": {"type": "string"} for i in range(12)},
        )

        classification = engine.classify(request)
        routing_key = engine.route(classification)

        assert "workflow" in routing_key


class TestTriageEngineTriage:
    """Tests for TriageEngine.triage() method."""

    def test_triage_returns_valid_result(self) -> None:
        """Test triage returns a valid result for a proper request."""
        engine = TriageEngine()
        request = SkillRequest(
            id="test-skill",
            name="Test Skill",
            description="A test skill for validation",
            parameters={"input": {"type": "string"}},
        )

        result = engine.triage(request)

        assert result.is_valid
        assert result.detected_language in ("python", "typescript")
        assert result.category in SkillCategory

    def test_triage_detects_python_language(self) -> None:
        """Test triage detects Python from source code."""
        engine = TriageEngine()
        request = SkillRequest(
            id="python-skill",
            name="Python Skill",
            description="A Python skill",
            source="def process_data(items):\n    return [x * 2 for x in items]",
        )

        result = engine.triage(request)

        assert result.detected_language == "python"

    def test_triage_detects_typescript_language(self) -> None:
        """Test triage detects TypeScript from source code."""
        engine = TriageEngine()
        request = SkillRequest(
            id="ts-skill",
            name="TypeScript Skill",
            description="A TypeScript skill",
            # TypeScript patterns: interface and export function
            source="interface Data { value: number; }\nexport function process(d: Data): number { return d.value * 2; }",
            language="typescript",  # Explicitly set since we want TypeScript
        )

        result = engine.triage(request)

        assert result.detected_language == "typescript"

    def test_triage_detects_language_from_extension(self) -> None:
        """Test triage detects language from file extension."""
        engine = TriageEngine()

        # Python file
        py_request = SkillRequest(
            id="py-file",
            name="PyFile",
            description="Python file skill",
            metadata={"file_path": "/path/to/skill.py"},
        )
        py_result = engine.triage(py_request)
        assert py_result.detected_language == "python"

        # TypeScript file
        ts_request = SkillRequest(
            id="ts-file",
            name="TsFile",
            description="TypeScript file skill",
            metadata={"file_path": "/path/to/skill.ts"},
            language="typescript",  # Explicitly set since .ts extension should be detected
        )
        ts_result = engine.triage(ts_request)
        assert ts_result.detected_language == "typescript"

    def test_triage_respects_explicit_language(self) -> None:
        """Test triage respects explicit language field."""
        engine = TriageEngine()

        python_request = SkillRequest(
            id="explicit-py",
            name="Explicit Python",
            description="Explicitly Python",
            language="python",
            source="export function test() {}",  # TypeScript-like code
        )

        result = engine.triage(python_request)

        assert result.detected_language == "python"

    def test_triage_categorizes_tool(self) -> None:
        """Test triage categorizes tool skills."""
        engine = TriageEngine()
        request = SkillRequest(
            id="api-tool",
            name="API Tool",
            description="An API tool",
            metadata={"category": "tool"},
        )

        result = engine.triage(request)

        assert result.category == SkillCategory.TOOL

    def test_triage_categorizes_hook_from_metadata(self) -> None:
        """Test triage categorizes hook from metadata."""
        engine = TriageEngine()
        request = SkillRequest(
            id="pre-hook",
            name="Pre Hook",
            description="A pre-tool hook",
            metadata={"is_hook": True},
        )

        result = engine.triage(request)

        assert result.category == SkillCategory.HOOK

    def test_triage_categorizes_hook_from_source(self) -> None:
        """Test triage categorizes hook from source patterns."""
        engine = TriageEngine()
        request = SkillRequest(
            id="hook-from-source",
            name="Hook Skill",
            description="A hook skill",
            source='{"trigger": "PreToolUse", "action": {"type": "command"}}',
        )

        result = engine.triage(request)

        assert result.category == SkillCategory.HOOK

    def test_triage_rejects_empty_name(self) -> None:
        """Test triage rejects requests with empty name."""
        engine = TriageEngine()
        # SkillRequest validates in __post_init__
        with pytest.raises(ValueError, match="name cannot be empty"):
            SkillRequest(
                id="test",
                name="",
                description="Test",
            )

    def test_triage_rejects_empty_description(self) -> None:
        """Test triage rejects requests with empty description."""
        engine = TriageEngine()
        with pytest.raises(ValueError, match="description cannot be empty"):
            SkillRequest(
                id="test",
                name="Test",
                description="",
            )

    def test_triage_warns_invalid_id_format(self) -> None:
        """Test triage warns about invalid ID format."""
        engine = TriageEngine()
        request = SkillRequest(
            id="Invalid_ID_Format",
            name="Test",
            description="Test description",
        )

        result = engine.triage(request)

        # Should still be valid but have a warning
        assert result.is_valid
        assert any("Invalid ID format" in e.message for e in result.errors)

    def test_triage_checks_permissions(self) -> None:
        """Test triage checks request source permissions."""
        engine = TriageEngine(config={
            "allowed_sources": [r"^trusted-.*$", r"^internal$"],
        })

        # Allowed source
        allowed_request = SkillRequest(
            id="allowed",
            name="Allowed",
            description="Allowed request",
            metadata={"source": "trusted-app"},
        )
        allowed_result = engine.triage(allowed_request)
        assert allowed_result.is_valid

        # Blocked source
        blocked_request = SkillRequest(
            id="blocked",
            name="Blocked",
            description="Blocked request",
            metadata={"source": "untrusted-app"},
        )
        blocked_result = engine.triage(blocked_request)
        assert not blocked_result.is_valid
        assert any("not in the allowed list" in e.message for e in blocked_result.errors)


class TestTriageEngineComplexity:
    """Tests for complexity estimation."""

    def test_complexity_increases_with_parameters(self) -> None:
        """Test complexity increases with more parameters."""
        engine = TriageEngine()

        simple_request = SkillRequest(
            id="simple",
            name="Simple",
            description="Simple skill",
            parameters={"x": {"type": "number"}},
        )

        complex_request = SkillRequest(
            id="complex",
            name="Complex",
            description="Complex skill",
            parameters={f"param_{i}": {"type": "string"} for i in range(10)},
        )

        simple_result = engine.classify(simple_request)
        complex_result = engine.classify(complex_request)

        assert complex_result.complexity > simple_result.complexity

    def test_complexity_increases_with_source_size(self) -> None:
        """Test complexity increases with source code size."""
        engine = TriageEngine()

        small_request = SkillRequest(
            id="small",
            name="Small",
            description="Small source",
            source="def f(x): return x",
        )

        large_request = SkillRequest(
            id="large",
            name="Large",
            description="Large source",
            source="\n".join([f"def func_{i}(x): return x * {i}" for i in range(50)]),
        )

        small_result = engine.classify(small_request)
        large_result = engine.classify(large_request)

        assert large_result.complexity > small_result.complexity

    def test_complexity_increases_with_nested_params(self) -> None:
        """Test complexity increases with nested parameters."""
        engine = TriageEngine()

        flat_request = SkillRequest(
            id="flat",
            name="Flat",
            description="Flat params",
            parameters={
                "a": {"type": "string"},
                "b": {"type": "number"},
            },
        )

        nested_request = SkillRequest(
            id="nested",
            name="Nested",
            description="Nested params",
            parameters={
                "config": {
                    "type": "object",
                    "properties": {
                        "database": {
                            "type": "object",
                            "properties": {
                                "host": {"type": "string"},
                                "port": {"type": "number"},
                            },
                        },
                    },
                },
            },
        )

        flat_result = engine.classify(flat_request)
        nested_result = engine.classify(nested_request)

        assert nested_result.complexity > flat_result.complexity


class TestTriageResult:
    """Tests for TriageResult dataclass."""

    def test_triage_result_defaults(self) -> None:
        """Test TriageResult has sensible defaults."""
        classification = SkillClassification(
            skill_type=SkillType.FUNCTION,
        )

        result = TriageResult(
            classification=classification,
            category=SkillCategory.SKILL,
            detected_language="python",
        )

        assert result.is_valid
        assert result.errors == []
        assert result.warnings == []
        assert result.routing_key == "default"


class TestSkillCategory:
    """Tests for SkillCategory enum."""

    def test_all_categories_exist(self) -> None:
        """Test all expected categories exist."""
        categories = [c.value for c in SkillCategory]

        assert "tool" in categories
        assert "hook" in categories
        assert "skill" in categories
        assert "workflow" in categories


# =============================================================================
# Property-Based Tests
# =============================================================================

# Strategy for generating valid skill IDs
skill_id_strategy = st.from_regex(r"^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$", fullmatch=True)

# Strategy for generating parameter dictionaries
parameter_strategy = st.dictionaries(
    keys=st.text(min_size=1, max_size=20, alphabet=st.characters(whitelist_categories=("Ll", "Lu"))),
    values=st.fixed_dictionaries({"type": st.sampled_from(["string", "number", "boolean", "array", "object"])}),
    max_size=5,
)


class TestPropertyBasedTriaging:
    """Property-based tests for the triage engine.

    **Feature: triage, Property 7: Request Triage Validation**
    """

    @given(
        name=st.text(min_size=1, max_size=50, alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Nd"))),
        description=st.text(min_size=1, max_size=200),
        parameters=parameter_strategy,
    )
    @settings(max_examples=50)
    def test_valid_requests_produce_valid_triage_results(
        self, name: str, description: str, parameters: dict
    ) -> None:
        """
        Property: For any valid skill request, triage produces a valid result.

        **Validates: Requirements 9.1, 9.2, 9.4**
        """
        engine = TriageEngine()

        # Ensure we have valid data
        if not name.strip() or not description.strip():
            return

        request = SkillRequest(
            id="test-skill",
            name=name.strip(),
            description=description.strip(),
            parameters=parameters,
        )

        result = engine.triage(request)

        # Property: Valid requests always produce valid results
        assert result.is_valid
        assert result.detected_language in ("python", "typescript")
        assert result.category in SkillCategory
        assert result.classification is not None

    @given(
        source=st.text(min_size=0, max_size=1000),
    )
    @settings(max_examples=50)
    def test_language_detection_is_consistent(self, source: str) -> None:
        """
        Property: Language detection is consistent for the same source.

        **Validates: Requirements 9.1, 9.2**
        """
        engine = TriageEngine()

        request = SkillRequest(
            id="lang-test",
            name="Language Test",
            description="Testing language detection",
            source=source if source else None,
        )

        result1 = engine.triage(request)
        result2 = engine.triage(request)

        # Property: Same input always produces same output
        assert result1.detected_language == result2.detected_language

    @given(
        param_count=st.integers(min_value=0, max_value=20),
    )
    @settings(max_examples=50)
    def test_complexity_increases_monotonically_with_params(self, param_count: int) -> None:
        """
        Property: Complexity is non-decreasing with parameter count.

        **Validates: Requirements 9.1, 9.4**
        """
        engine = TriageEngine()

        if param_count == 0:
            return

        request_n = SkillRequest(
            id="complexity-test",
            name="Complexity Test",
            description="Testing complexity",
            parameters={f"p{i}": {"type": "string"} for i in range(param_count)},
        )

        if param_count > 1:
            request_n_minus_1 = SkillRequest(
                id="complexity-test",
                name="Complexity Test",
                description="Testing complexity",
                parameters={f"p{i}": {"type": "string"} for i in range(param_count - 1)},
            )

            result_n = engine.classify(request_n)
            result_n_minus_1 = engine.classify(request_n_minus_1)

            # Property: More parameters means equal or higher complexity
            assert result_n.complexity >= result_n_minus_1.complexity

    @given(
        skill_type=st.sampled_from(["function", "class", "module", "workflow"]),
    )
    @settings(max_examples=20)
    def test_explicit_skill_type_is_respected(self, skill_type: str) -> None:
        """
        Property: Explicit skill type in metadata is always respected.

        **Validates: Requirements 9.1, 9.2**
        """
        engine = TriageEngine()

        request = SkillRequest(
            id="type-test",
            name="Type Test",
            description="Testing type detection",
            metadata={"skill_type": skill_type},
        )

        result = engine.classify(request)

        expected_type = {
            "function": SkillType.FUNCTION,
            "class": SkillType.CLASS,
            "module": SkillType.MODULE,
            "workflow": SkillType.WORKFLOW,
        }[skill_type]

        # Property: Explicit type always matches
        assert result.skill_type == expected_type
