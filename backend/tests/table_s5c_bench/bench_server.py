"""S5c test-only bench server: the REAL application (the same `create_app` factory, routes and limits as production) served by uvicorn on a local port, with a
SYNTHETIC fixture pre-registered in a named workspace through the existing test bridge. It exists only so that a browser can drive fixtures far larger than a
COMTRADE upload through the real HTTP and UI path (environment E2). Nothing in the application is changed; the Table limits come from the same
`TABLE_SYNC_*` environment variables as in production.

    python -m table_s5c_bench.bench_server --port 8301 --fixture F1 --workspace ws-s5c --channels 4 [--cors http://127.0.0.1:8201]

Run from `backend/tests` with PYTHONPATH=.. . A fixture name is one of F0, F1, F2, F3, F4, F5, W1a, W1b, W2, W3.
"""

from __future__ import annotations

import argparse
import os
from contextlib import asynccontextmanager
from pathlib import Path
import tempfile

import uvicorn

from app.config import Settings, load_table_sync_limits
from app.main import create_app
from table_s5_oracle.production_bridge import make_active

import numpy as np

from . import fixtures as F
from .bench_backend import build_cases

FIXTURES = {"F0": lambda ch: F.f0(), "F1": lambda ch: F.pinned_fixture(1, ch), "F2": lambda ch: F.pinned_fixture(2, ch), "F3": lambda ch: F.pinned_fixture(4, ch),
            "F4": lambda ch: F.pinned_fixture(11, ch), "F5": lambda ch: F.pinned_fixture(22, ch)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--fixture", required=True)
    parser.add_argument("--workspace", default="ws-s5c")
    parser.add_argument("--channels", type=int, default=4)
    parser.add_argument("--cors", default="http://127.0.0.1:8201,http://localhost:8201")
    args = parser.parse_args()
    if args.fixture in FIXTURES:
        fixture = FIXTURES[args.fixture](args.channels)
    else:
        fixture = build_cases()[args.fixture][0]
    storage = Path(tempfile.mkdtemp(prefix="s5c-server-"))
    settings = Settings(environment="development", storage_type="local", storage_path=str(storage), cors_origins=tuple(args.cors.split(",")), database_url=None,
                        max_event_upload_size_mb=100, git_sha="local", version="local", table_sync=load_table_sync_limits(os.environ))
    app = create_app(settings)
    original = app.router.lifespan_context

    def seed(application) -> None:
        for member in fixture.members:
            n_channels = member.channels if (args.fixture in ("F0",) or args.fixture in build_cases()) else args.channels
            idx = np.arange(member.rows, dtype=np.int64)
            names = [f"CH{i:02d}" for i in range(n_channels)]
            analog = {name: F.value(member.member_id, i, idx) for i, name in enumerate(names)}
            application.state.workspace_registry.add(make_active(member.member_id, member.keys + np.int64(F.BASE_KEY), workspace_id=args.workspace, analog=analog))

    @asynccontextmanager
    async def seeded(application):
        async with original(application):
            seed(application)                              # after the application's own startup, so app.state exists
            yield

    app.router.lifespan_context = seeded
    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning", timeout_keep_alive=75)


if __name__ == "__main__":
    main()
