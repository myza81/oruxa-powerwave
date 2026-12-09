"""S5c in-process backend harness: the REAL application (create_app, the real routes, the real cache and service) with synthetic recordings registered
directly into the workspace registry through the existing test bridge (`table_s5_oracle.production_bridge.make_active`), driven through the ASGI test
client. Environment E1: no network, no socket, no upload parsing -- what is measured is the synchronised-table path itself, JSON encoding included.

Nothing here modifies the application. The caches are inspected through `app.state.table_sync.stats()` (the cache's own counters).
"""

from __future__ import annotations

import gc
import tempfile
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from app.config import Settings, TableSyncLimits
from app.main import create_app
from table_s5_oracle.production_bridge import make_active

from . import fixtures as F

WS_DEFAULT = "ws-bench"
CH = "CH{:02d}"


def settings_for(storage: Path, **limits) -> Settings:
    return Settings(environment="development", storage_type="local", storage_path=str(storage), cors_origins=("http://localhost:8101",), database_url=None,
                    max_event_upload_size_mb=100, git_sha="local", version="local", table_sync=TableSyncLimits(**limits) if limits else TableSyncLimits())


class Harness:
    def __init__(self, **limits) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="s5c-bench-")
        self.limits = limits
        self.client_cm = TestClient(create_app(settings_for(Path(self._tmp.name), **limits)))
        self.client = self.client_cm.__enter__()
        self.app = self.client.app

    def close(self) -> None:
        self.client_cm.__exit__(None, None, None)
        self._tmp.cleanup()

    # ---- seeding -------------------------------------------------------------------------------------------------------------------
    def register(self, fixture: F.Fixture, *, workspace: str = WS_DEFAULT, channels: int | None = None, prefix: str = "") -> dict[str, list[str]]:
        """Registers every member as a recording; -> {source_id: [channel names]}. Source ids are `prefix + member id`."""
        out: dict[str, list[str]] = {}
        for member in fixture.members:
            n_channels = member.channels if channels is None else channels
            idx = np.arange(member.rows, dtype=np.int64)
            names = [CH.format(i) for i in range(n_channels)]
            analog = {name: F.value(member.member_id, i, idx) for i, name in enumerate(names)}
            sid = prefix + member.member_id
            self.app.state.workspace_registry.add(make_active(sid, member.keys + np.int64(F.BASE_KEY), workspace_id=workspace, analog=analog))
            out[sid] = names
        return out

    def remove_source(self, workspace: str, source_id: str) -> None:
        self.app.state.workspace_registry.remove(workspace, source_id)

    # ---- requests ------------------------------------------------------------------------------------------------------------------
    def url(self, group: str, op: str, workspace: str = WS_DEFAULT) -> str:
        return f"/api/v1/workspaces/{workspace}/table-groups/{group}/{op}"

    def groups(self, workspace: str = WS_DEFAULT) -> list[dict]:
        return self.client.get(f"/api/v1/workspaces/{workspace}/synchronization/time-groups").json()

    def group_of(self, source_id: str, workspace: str = WS_DEFAULT) -> str | None:
        for g in self.groups(workspace):
            if source_id in g["source_ids"]:
                return g.get("group_id") or g.get("id") or g["source_ids"][0]
        return None

    @staticmethod
    def participants(columns: dict[str, list[str]]) -> list[dict]:
        return [{"source_id": sid, "channels": [{"kind": "analog", "name": n} for n in names]} for sid, names in columns.items()]

    def eligibility(self, group: str, columns: dict[str, list[str]], *, workspace: str = WS_DEFAULT, build_index: bool = True, headers=None):
        body = {"participants": self.participants(columns)}
        if not build_index:
            body["build_index"] = False
        return self.client.post(self.url(group, "eligibility", workspace), json=body, headers=headers or {})

    def window(self, group: str, columns: dict[str, list[str]], *, offset: int = 0, limit: int = 500, workspace: str = WS_DEFAULT, native: bool = True):
        refs = [{"source_id": sid, "kind": "analog", "name": n} for sid, names in columns.items() for n in names]
        body = {"participant_ids": list(columns), "columns": refs[:256], "offset": offset, "limit": limit, "include_native_indices": native}
        return self.client.post(self.url(group, "window", workspace), json=body)

    def range(self, group: str, columns: dict[str, list[str]], start: dict, end: dict, *, workspace: str = WS_DEFAULT):
        return self.client.post(self.url(group, "range", workspace), json={"participant_ids": list(columns), "start": start, "end": end})

    def nearest(self, group: str, columns: dict[str, list[str]], target: dict, *, workspace: str = WS_DEFAULT):
        return self.client.post(self.url(group, "nearest", workspace), json={"participant_ids": list(columns), "target": target})

    # ---- observation ---------------------------------------------------------------------------------------------------------------
    def stats(self) -> dict:
        return dict(self.app.state.table_sync.stats())

    def evict_workspace(self, workspace: str = WS_DEFAULT) -> int:
        return self.app.state.table_sync.evict_workspace(workspace)


def collect() -> None:
    gc.collect()
    gc.collect()
