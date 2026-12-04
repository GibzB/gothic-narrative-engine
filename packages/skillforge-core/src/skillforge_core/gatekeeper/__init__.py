"""
Gatekeeper module for security gates and access control.

This module provides the SecurityGate for enforcing security
policies during pipeline execution.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Callable

__all__ = ["SecurityGate", "GateResult", "GateDecision"]


class GateDecision(Enum):
    """Security gate decisions."""

    ALLOW = "allow"
    DENY = "deny"
    CHALLENGE = "challenge"


@dataclass
class GateResult:
    """Result of a security gate check."""

    decision: GateDecision
    reason: str | None = None
    required_actions: list[str] | None = None
    context: dict[str, Any] | None = None

    @classmethod
    def allow(cls) -> GateResult:
        """Create an allow result."""
        return cls(decision=GateDecision.ALLOW)

    @classmethod
    def deny(cls, reason: str) -> GateResult:
        """Create a deny result."""
        return cls(decision=GateDecision.DENY, reason=reason)

    @classmethod
    def challenge(cls, actions: list[str]) -> GateResult:
        """Create a challenge result."""
        return cls(decision=GateDecision.CHALLENGE, required_actions=actions)


class SecurityGate:
    """
    Security gate for pipeline operations.

    Enforces security policies and access control during
    pipeline execution.
    """

    def __init__(self, strict_mode: bool = False) -> None:
        """
        Initialize the security gate.

        Args:
            strict_mode: If True, deny by default
        """
        self.strict_mode = strict_mode
        self._policies: dict[str, Callable[[Any], GateResult]] = {}

    def register_policy(
        self,
        name: str,
        policy_func: Callable[[Any], GateResult],
    ) -> None:
        """
        Register a security policy.

        Args:
            name: Policy name
            policy_func: Function that returns GateResult for input
        """
        self._policies[name] = policy_func

    def check(self, operation: str, input_data: Any) -> GateResult:
        """
        Check an operation against security policies.

        Args:
            operation: The operation being checked
            input_data: The input data for the operation

        Returns:
            GateResult with the security decision
        """
        if operation in self._policies:
            return self._policies[operation](input_data)

        # Default behavior
        if self.strict_mode:
            return GateResult.deny(f"No policy for operation: {operation}")

        return GateResult.allow()

    def check_skill_request(self, request: Any) -> GateResult:
        """
        Validate a skill request against security policies.

        Args:
            request: The skill request to validate

        Returns:
            GateResult with security decision
        """
        # Check for dangerous patterns in source
        if hasattr(request, "source") and request.source:
            dangerous_patterns = [
                "eval(",
                "exec(",
                "import os",
                "subprocess",
                "__import__",
            ]

            for pattern in dangerous_patterns:
                if pattern in request.source:
                    return GateResult.deny(
                        f"Potentially dangerous pattern detected: {pattern}"
                    )

        return GateResult.allow()

    def check_compilation(self, skill: Any) -> GateResult:
        """
        Validate a compiled skill against security policies.

        Args:
            skill: The compiled skill to validate

        Returns:
            GateResult with security decision
        """
        # Check artifacts for sensitive data
        if hasattr(skill, "artifacts"):
            sensitive_patterns = [
                "password",
                "secret",
                "api_key",
                "token",
            ]

            for lang, code in skill.artifacts.items():
                for pattern in sensitive_patterns:
                    if pattern in code.lower():
                        return GateResult.deny(
                            f"Sensitive pattern detected in {lang} artifact: {pattern}"
                        )

        return GateResult.allow()
