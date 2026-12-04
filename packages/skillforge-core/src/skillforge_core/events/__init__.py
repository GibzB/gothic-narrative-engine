"""
Events module for event handling and publishing.

This module provides the EventBus for publishing and subscribing
to pipeline events.
"""

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Callable

__all__ = ["EventBus", "EventHandler", "Event", "EventType"]


class EventType(Enum):
    """Types of pipeline events."""

    PIPELINE_START = "pipeline_start"
    PIPELINE_COMPLETE = "pipeline_complete"
    PIPELINE_ERROR = "pipeline_error"
    PHASE_START = "phase_start"
    PHASE_COMPLETE = "phase_complete"
    PHASE_ERROR = "phase_error"
    TEST_START = "test_start"
    TEST_COMPLETE = "test_complete"
    TEST_FAILURE = "test_failure"


@dataclass
class Event:
    """A pipeline event."""

    type: EventType
    timestamp: datetime = field(default_factory=datetime.utcnow)
    data: dict[str, Any] = field(default_factory=dict)
    source: str | None = None

    def to_dict(self) -> dict[str, Any]:
        """Convert event to a dictionary."""
        return {
            "type": self.type.value,
            "timestamp": self.timestamp.isoformat(),
            "data": self.data,
            "source": self.source,
        }


@dataclass
class EventHandler:
    """Handler for pipeline events."""

    event_types: list[EventType]
    callback: Callable[[Event], None]
    name: str = "unnamed"

    def can_handle(self, event_type: EventType) -> bool:
        """Check if this handler handles the given event type."""
        return event_type in self.event_types

    def handle(self, event: Event) -> None:
        """Handle an event."""
        self.callback(event)


class EventBus:
    """
    Event bus for publishing and subscribing to events.

    Provides a simple pub/sub mechanism for pipeline events.
    """

    def __init__(self) -> None:
        """Initialize the event bus."""
        self._handlers: list[EventHandler] = []
        self._event_log: list[Event] = []

    def subscribe(self, handler: EventHandler) -> None:
        """
        Subscribe a handler to events.

        Args:
            handler: The event handler to subscribe
        """
        self._handlers.append(handler)

    def unsubscribe(self, handler: EventHandler) -> None:
        """
        Unsubscribe a handler from events.

        Args:
            handler: The event handler to unsubscribe
        """
        if handler in self._handlers:
            self._handlers.remove(handler)

    def publish(self, event: Event) -> None:
        """
        Publish an event to all subscribers.

        Args:
            event: The event to publish
        """
        self._event_log.append(event)

        for handler in self._handlers:
            if handler.can_handle(event.type):
                handler.handle(event)

    def emit(
        self,
        event_type: EventType,
        data: dict[str, Any] | None = None,
        source: str | None = None,
    ) -> Event:
        """
        Create and publish an event.

        Args:
            event_type: The type of event
            data: Event data
            source: Event source

        Returns:
            The created event
        """
        event = Event(
            type=event_type,
            data=data or {},
            source=source,
        )
        self.publish(event)
        return event

    def get_history(self, event_type: EventType | None = None) -> list[Event]:
        """
        Get event history.

        Args:
            event_type: Optional filter by event type

        Returns:
            List of events
        """
        if event_type:
            return [e for e in self._event_log if e.type == event_type]
        return self._event_log.copy()

    def clear_history(self) -> None:
        """Clear the event history."""
        self._event_log.clear()
