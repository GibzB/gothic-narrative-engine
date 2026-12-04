"""
Governance module for policy enforcement.

This module provides the PolicyEngine for enforcing governance
policies on skill compilation and execution.
"""

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable

__all__ = ["PolicyEngine", "PolicyResult", "Policy", "PolicyType"]


class PolicyType(Enum):
    """Types of governance policies."""

    SECURITY = "security"
    COMPLIANCE = "compliance"
    RESOURCE = "resource"
    QUALITY = "quality"


@dataclass
class Policy:
    """A governance policy definition."""

    name: str
    type: PolicyType
    description: str
    enforcement: Callable[[Any], bool]
    severity: str = "warning"
    enabled: bool = True


@dataclass
class PolicyResult:
    """Result of policy evaluation."""

    policy_name: str
    compliant: bool
    violations: list[str] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


class PolicyEngine:
    """
    Policy enforcement engine.

    Evaluates and enforces governance policies on pipeline
    operations and compiled skills.
    """

    def __init__(self) -> None:
        """Initialize the policy engine."""
        self._policies: dict[str, Policy] = {}
        self._results: list[PolicyResult] = []

    def register_policy(self, policy: Policy) -> None:
        """
        Register a governance policy.

        Args:
            policy: The policy to register
        """
        self._policies[policy.name] = policy

    def unregister_policy(self, name: str) -> bool:
        """
        Unregister a policy.

        Args:
            name: The policy name to unregister

        Returns:
            True if policy was removed
        """
        if name in self._policies:
            del self._policies[name]
            return True
        return False

    def evaluate(self, target: Any, policy_types: list[PolicyType] | None = None) -> list[PolicyResult]:
        """
        Evaluate target against policies.

        Args:
            target: The object to evaluate
            policy_types: Optional filter by policy types

        Returns:
            List of policy evaluation results
        """
        results = []

        for name, policy in self._policies.items():
            if not policy.enabled:
                continue

            if policy_types and policy.type not in policy_types:
                continue

            try:
                is_compliant = policy.enforcement(target)
                violations = [] if is_compliant else [f"Violated policy: {name}"]

                result = PolicyResult(
                    policy_name=name,
                    compliant=is_compliant,
                    violations=violations,
                )
            except Exception as e:
                result = PolicyResult(
                    policy_name=name,
                    compliant=False,
                    violations=[f"Policy evaluation error: {e}"],
                )

            results.append(result)
            self._results.append(result)

        return results

    def evaluate_skill_request(self, request: Any) -> PolicyResult:
        """
        Evaluate a skill request against governance policies.

        Args:
            request: The skill request to evaluate

        Returns:
            PolicyResult with compliance status
        """
        # Evaluate against security policies
        security_results = self.evaluate(request, [PolicyType.SECURITY])

        violations = []
        for result in security_results:
            violations.extend(result.violations)

        return PolicyResult(
            policy_name="skill_request_governance",
            compliant=len(violations) == 0,
            violations=violations,
        )

    def get_results(self) -> list[PolicyResult]:
        """
        Get all policy evaluation results.

        Returns:
            List of all results
        """
        return self._results.copy()

    def clear_results(self) -> None:
        """Clear policy evaluation results."""
        self._results.clear()

    def enable_policy(self, name: str) -> bool:
        """
        Enable a policy.

        Args:
            name: The policy name

        Returns:
            True if policy was found and enabled
        """
        if name in self._policies:
            self._policies[name].enabled = True
            return True
        return False

    def disable_policy(self, name: str) -> bool:
        """
        Disable a policy.

        Args:
            name: The policy name

        Returns:
            True if policy was found and disabled
        """
        if name in self._policies:
            self._policies[name].enabled = False
            return True
        return False
