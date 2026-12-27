"""In-memory, ephemeral, workspace-scoped Calculated Channel registry
(Phase 5A, DEC-047).

Deliberately a SEPARATE registry object from `WorkspaceRegistry`
(app.services.workspace_registry), not a field bolted onto it -- source
metadata/records and calculated-channel definitions are different kinds
of workspace-owned resources with different lifecycles (a calculated
channel additionally depends on OTHER calculated channels and must be
cascade-cleaned when its own grounding source is removed -- see
app.services.calculated_channel_service.remove_calculated_channels_for_source).
Mirrors `WorkspaceRegistry`'s own exact shape (`add`/`get`/
`list_for_workspace`/`remove`/`remove_workspace`/`count`, same
`(workspace_id, id)` keying, same lock-scoping policy) rather than
inventing a second registry convention -- see that module's own
docstring for the full locking-policy rationale, unchanged here.

Wired into `app.state.calculated_channel_registry` in app.main, and into
`DELETE /api/v1/workspaces/{workspace_id}`'s existing "one lifecycle hook
to plug into" (see app.api.v1.workspaces's own module docstring, which
explicitly anticipated calculated channels as a future workspace-owned
resource) -- so "Start New Workspace" clears calculated channels through
the SAME endpoint it always used, never a second whole-workspace-reset
path.
"""

from __future__ import annotations

import threading

from app.domain.calculated_channel import CalculatedChannel
from app.domain.timestamp_ownership import freeze_owner


class CalculatedChannelRegistry:
    """Thread-safe, in-memory store of CalculatedChannel keyed by
    (workspace_id, calculated_channel_id). See module docstring."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._channels: dict[tuple[str, str], CalculatedChannel] = {}

    def add(self, channel: CalculatedChannel) -> None:
        # The registration boundary of a retained result's sample instants (DEC-015, S9-1): the result's `time` normally IS the reference recording's own
        # array (already read-only; freezing is idempotent), otherwise the result owns it. Only `time` is protected, never `values`.
        freeze_owner(channel.time)
        with self._lock:
            self._channels[(channel.workspace_id, channel.id)] = channel

    def _name_taken(self, workspace_id: str, name: str) -> bool:
        return any(wid == workspace_id and existing.name == name for (wid, _cid), existing in self._channels.items())

    def add_unique(self, channel: CalculatedChannel) -> None:
        """The single authority for a calculated channel's unique name: the check and the write happen under ONE lock acquisition, so two
        overlapping requests for the same name (any creation route, any thread) can never both succeed."""
        self.add_batch_unique([channel])

    def add_batch_unique(self, channels: list[CalculatedChannel]) -> None:
        """All-or-nothing: either every channel is registered or none is (Line-to-Line All Three is never a partial set)."""
        from app.services.errors import DuplicateCalculatedChannelNameError

        with self._lock:
            seen: set[tuple[str, str]] = set()
            for channel in channels:
                key = (channel.workspace_id, channel.name)
                if key in seen or self._name_taken(channel.workspace_id, channel.name):
                    raise DuplicateCalculatedChannelNameError(f"A calculated channel named '{channel.name}' already exists.")
                seen.add(key)
            for channel in channels:
                self._channels[(channel.workspace_id, channel.id)] = channel

    def find_by_attempt(self, workspace_id: str, creation_attempt_id: str) -> list[CalculatedChannel]:
        """The channels one creation attempt produced (empty when none), in creation order."""
        with self._lock:
            found = [c for (wid, _cid), c in self._channels.items() if wid == workspace_id and c.creation_attempt_id == creation_attempt_id]
        return sorted(found, key=lambda c: c.created_at)

    def get(self, workspace_id: str, calculated_channel_id: str) -> CalculatedChannel | None:
        with self._lock:
            return self._channels.get((workspace_id, calculated_channel_id))

    def list_for_workspace(self, workspace_id: str) -> list[CalculatedChannel]:
        with self._lock:
            return [
                channel
                for (wid, _cid), channel in self._channels.items()
                if wid == workspace_id
            ]

    def remove(self, workspace_id: str, calculated_channel_id: str) -> bool:
        with self._lock:
            return self._channels.pop((workspace_id, calculated_channel_id), None) is not None

    def remove_workspace(self, workspace_id: str) -> int:
        """"Start New Workspace" counterpart -- releases every calculated
        channel owned by `workspace_id` (definition + its retained
        full-resolution arrays), dropping this process's only reference to
        them so they become eligible for normal garbage collection. Safe
        and idempotent for a workspace with no calculated channels."""
        with self._lock:
            keys = [key for key in self._channels if key[0] == workspace_id]
            for key in keys:
                del self._channels[key]
            return len(keys)

    def count(self) -> int:
        with self._lock:
            return len(self._channels)
