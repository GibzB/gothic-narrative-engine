"""
Synthesis module for skill compilation.

This module provides the Synthesizer class for compiling skills
from specifications and extracting property definitions.
"""

from dataclasses import dataclass
from typing import Any

from skillforge_core.interfaces import CompiledSkill, SkillRequest

__all__ = ["Synthesizer", "CompiledSkill"]


@dataclass
class SynthesisConfig:
    """Configuration for the synthesizer."""

    extract_properties: bool = True
    infer_types: bool = True
    optimize: bool = False


class Synthesizer:
    """
    Compiles skills from specifications.

    The Synthesizer takes validated skill requests and produces
    CompiledSkill objects with extracted properties and metadata.
    """

    def __init__(self, config: SynthesisConfig | None = None):
        """
        Initialize the synthesizer.

        Args:
            config: Optional synthesis configuration
        """
        self.config = config or SynthesisConfig()

    def synthesize(self, request: SkillRequest) -> CompiledSkill:
        """
        Synthesize a skill from a request.

        Args:
            request: The skill request to synthesize

        Returns:
            CompiledSkill with properties and metadata
        """
        # Extract properties from parameters
        properties = self._extract_properties(request)

        # Generate initial metadata
        metadata = self._generate_metadata(request)

        return CompiledSkill(
            source=request,
            properties=properties,
            metadata=metadata,
        )

    def compile(self, request: SkillRequest) -> CompiledSkill:
        """
        Alias for synthesize() for API consistency.

        Args:
            request: The skill request to compile

        Returns:
            CompiledSkill
        """
        return self.synthesize(request)

    def _extract_properties(self, request: SkillRequest) -> list[dict[str, Any]]:
        """Extract property test definitions from a skill request."""
        properties = []

        # Generate input/output property from parameters/returns
        if request.parameters and request.returns:
            properties.append({
                "name": "input_output_consistency",
                "description": f"Valid inputs produce valid {request.name} outputs",
                "input_schema": request.parameters,
                "output_schema": request.returns,
            })

        return properties

    def _generate_metadata(self, request: SkillRequest) -> dict[str, Any]:
        """Generate metadata for the compiled skill."""
        return {
            "skill_name": request.name,
            "parameter_count": len(request.parameters),
            "has_return_type": bool(request.returns),
            "language": request.language,
        }
