"""
Doctor module for health checks and diagnostics.

This module provides the HealthChecker for monitoring pipeline
health and diagnosing issues.
"""

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Callable

__all__ = ["HealthChecker", "HealthStatus", "HealthCheckResult"]


class HealthStatus(Enum):
    """Health status levels."""

    HEALTHY = "healthy"
    DEGRADED = "degraded"
    UNHEALTHY = "unhealthy"
    UNKNOWN = "unknown"


@dataclass
class HealthCheckResult:
    """Result of a health check."""

    name: str
    status: HealthStatus
    message: str
    timestamp: datetime = field(default_factory=datetime.utcnow)
    details: dict[str, Any] = field(default_factory=dict)
    duration_ms: float = 0.0


@dataclass
class SystemHealth:
    """Overall system health."""

    status: HealthStatus
    checks: list[HealthCheckResult]
    timestamp: datetime = field(default_factory=datetime.utcnow)

    @property
    def is_healthy(self) -> bool:
        """Check if all health checks pass."""
        return self.status == HealthStatus.HEALTHY


class HealthChecker:
    """
    Health check and diagnostic system.

    Monitors the health of pipeline components and provides
    diagnostic information.
    """

    def __init__(self) -> None:
        """Initialize the health checker."""
        self._checks: dict[str, Callable[[], HealthCheckResult]] = {}
        self._last_results: list[HealthCheckResult] = []

    def register_check(
        self,
        name: str,
        check_func: Callable[[], HealthCheckResult],
    ) -> None:
        """
        Register a health check.

        Args:
            name: Check name
            check_func: Function that returns HealthCheckResult
        """
        self._checks[name] = check_func

    def unregister_check(self, name: str) -> bool:
        """
        Unregister a health check.

        Args:
            name: Check name to remove

        Returns:
            True if check was removed
        """
        if name in self._checks:
            del self._checks[name]
            return True
        return False

    def run_check(self, name: str) -> HealthCheckResult | None:
        """
        Run a single health check.

        Args:
            name: Check name to run

        Returns:
            HealthCheckResult or None if check not found
        """
        if name not in self._checks:
            return None

        check_func = self._checks[name]
        start_time = datetime.utcnow()

        try:
            result = check_func()
            result.duration_ms = (datetime.utcnow() - start_time).total_seconds() * 1000
            return result
        except Exception as e:
            return HealthCheckResult(
                name=name,
                status=HealthStatus.UNHEALTHY,
                message=f"Health check failed: {e}",
                duration_ms=(datetime.utcnow() - start_time).total_seconds() * 1000,
            )

    def run_all_checks(self) -> SystemHealth:
        """
        Run all registered health checks.

        Returns:
            SystemHealth with overall status and all check results
        """
        results = []

        for name in self._checks:
            result = self.run_check(name)
            if result:
                results.append(result)

        self._last_results = results

        # Determine overall status
        status = self._determine_overall_status(results)

        return SystemHealth(status=status, checks=results)

    def check_pipeline_health(self) -> HealthCheckResult:
        """
        Check pipeline component health.

        Returns:
            HealthCheckResult for pipeline status
        """
        # Check if core modules are importable
        try:
            from skillforge_core import triage, synthesis, evaluation, compiler

            return HealthCheckResult(
                name="pipeline",
                status=HealthStatus.HEALTHY,
                message="All pipeline components available",
            )
        except ImportError as e:
            return HealthCheckResult(
                name="pipeline",
                status=HealthStatus.UNHEALTHY,
                message=f"Pipeline component missing: {e}",
            )

    def check_dependencies(self) -> HealthCheckResult:
        """
        Check if required dependencies are available.

        Returns:
            HealthCheckResult for dependency status
        """
        missing = []

        try:
            import pydantic
        except ImportError:
            missing.append("pydantic")

        try:
            import hypothesis
        except ImportError:
            missing.append("hypothesis")

        if missing:
            return HealthCheckResult(
                name="dependencies",
                status=HealthStatus.UNHEALTHY,
                message=f"Missing dependencies: {', '.join(missing)}",
            )

        return HealthCheckResult(
            name="dependencies",
            status=HealthStatus.HEALTHY,
            message="All dependencies available",
        )

    def get_last_results(self) -> list[HealthCheckResult]:
        """
        Get the last health check results.

        Returns:
            List of last results
        """
        return self._last_results.copy()

    def _determine_overall_status(self, results: list[HealthCheckResult]) -> HealthStatus:
        """Determine overall health status from check results."""
        if not results:
            return HealthStatus.UNKNOWN

        statuses = [r.status for r in results]

        if HealthStatus.UNHEALTHY in statuses:
            return HealthStatus.UNHEALTHY
        if HealthStatus.DEGRADED in statuses:
            return HealthStatus.DEGRADED
        if HealthStatus.UNKNOWN in statuses:
            return HealthStatus.DEGRADED

        return HealthStatus.HEALTHY
