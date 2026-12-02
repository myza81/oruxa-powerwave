"""RMS Waveform Toggle R3 -- structural guards for the cache and resource-governor modules.

They pin what R3 is NOT: no new infrastructure (no Redis, disk, database, process or network), no second RMS computation, no
frequency of its own, no frontend, no endpoint that accepts `rms`, no governor that reaches into the cache (lock order), and nobody but
the intended callers reaching the runtime. A later slice that needs any of these changes must change a guard here on purpose.
"""

from __future__ import annotations

import ast
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
APP = BACKEND / "app"
R3 = {
    "governor": APP / "services" / "rms_governor.py",
    "cache": APP / "services" / "rms_series_cache.py",
    "series": APP / "services" / "rms_series_service.py",
}
ELIGIBILITY_SERVICE = APP / "services" / "rms_display_service.py"
ALL_RMS_DISPLAY_SERVICES = [*R3.values(), ELIGIBILITY_SERVICE]


def tree(path: Path) -> ast.AST:
    return ast.parse(path.read_text(encoding="utf-8"))


def imported(path: Path) -> set[str]:
    out = set()
    for node in ast.walk(tree(path)):
        if isinstance(node, ast.ImportFrom):
            out.update(f"{node.module}.{a.name}" for a in node.names)
            out.add(node.module or "")
        elif isinstance(node, ast.Import):
            out.update(a.name for a in node.names)
    return out


def importers_of(module: str) -> set[str]:
    found = set()
    for path in APP.rglob("*.py"):
        names = imported(path)
        if any(n == module or n.startswith(module + ".") for n in names):
            found.add(path.relative_to(APP).as_posix())
    return found


class TestNoNewInfrastructure:
    FORBIDDEN = {"redis", "sqlite3", "shelve", "pickle", "dbm", "diskcache", "joblib", "multiprocessing", "asyncio", "socket", "subprocess",
                 "requests", "httpx", "http", "urllib", "sqlalchemy", "psycopg", "psycopg2", "celery", "tempfile", "mmap", "ctypes"}

    def test_the_runtime_imports_nothing_that_stores_or_communicates(self):
        for key, path in {**R3, "eligibility": ELIGIBILITY_SERVICE}.items():
            roots = {n.split(".")[0] for n in imported(path) if n}
            assert not roots & self.FORBIDDEN, (key, roots & self.FORBIDDEN)

    def test_nothing_opens_a_file_or_writes_anywhere(self):
        for key, path in R3.items():
            calls = {n.func.id for n in ast.walk(tree(path)) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
            attrs = {n.func.attr for n in ast.walk(tree(path)) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)}
            assert "open" not in calls and not attrs & {"write", "write_bytes", "write_text", "dump", "save", "to_pickle", "tofile"}, key

    def test_threading_is_used_only_by_the_governor_the_cache_and_the_series_service(self):
        users = {p.relative_to(APP).as_posix() for p in APP.rglob("*.py") if "threading" in {n.split(".")[0] for n in imported(p) if n}}
        assert {"services/rms_governor.py", "services/rms_series_cache.py", "services/rms_series_service.py"} <= users
        assert "services/rms_display_service.py" not in users and "domain/rms_display_eligibility.py" not in users


class TestOneKernelOneCall:
    def test_the_rms_kernel_is_called_from_exactly_one_place_in_the_display_runtime(self):
        callers = []
        for path in [*ALL_RMS_DISPLAY_SERVICES, APP / "api" / "v1" / "rms_display.py", APP / "domain" / "rms_display_eligibility.py"]:
            for node in ast.walk(tree(path)):
                if isinstance(node, ast.Call) and getattr(node.func, "id", getattr(node.func, "attr", "")) == "evaluate_rms":
                    callers.append(path.name)
        assert callers == ["rms_series_service.py"]

    def test_nobody_in_the_runtime_imports_the_power_or_detector_kernels(self):
        for path in ALL_RMS_DISPLAY_SERVICES:
            names = {n.rsplit(".", 1)[-1] for n in imported(path)}
            assert not names & {"evaluate_power_channel", "evaluate_three_phase_power_channel", "classify_waveform_form"}, path.name


class TestStructureAndLockOrder:
    def test_the_governor_never_reaches_the_cache_or_the_service(self):
        names = imported(R3["governor"])
        assert not [n for n in names if n.startswith(("app.services.rms_series", "app.services.rms_display"))]

    def test_the_cache_never_reaches_the_service(self):
        assert not [n for n in imported(R3["cache"]) if n.startswith("app.services.rms_series_service")]

    def test_only_the_intended_modules_reach_the_runtime(self):
        assert importers_of("app.services.rms_governor") == {
            "services/rms_series_cache.py", "services/rms_series_service.py", "services/rms_display_service.py"}
        assert importers_of("app.services.rms_series_cache") == {"services/rms_series_service.py", "services/rms_display_service.py"}
        assert importers_of("app.services.rms_series_service") == {
            "api/v1/rms_display.py", "api/v1/rms_display_scope.py", "api/v1/sources.py", "api/v1/calculated_channels.py", "api/v1/workspaces.py",
            "main.py", "services/rms_display_service.py"}

    def test_the_runtime_is_read_from_the_application_state_only_by_the_api_modules(self):
        users = {p.relative_to(APP).as_posix() for p in APP.rglob("*.py") if "state.rms_display" in p.read_text(encoding="utf-8")}
        assert users == {"main.py", "api/v1/rms_display.py", "api/v1/sources.py", "api/v1/calculated_channels.py", "api/v1/workspaces.py"}

    def test_the_series_service_is_the_only_writer_of_the_series_cache_and_the_only_user_of_single_flight(self):
        text = R3["series"].read_text(encoding="utf-8")
        assert "_flights" in text and "_flights" not in R3["cache"].read_text(encoding="utf-8")
        assert "series_cache.insert" not in ELIGIBILITY_SERVICE.read_text(encoding="utf-8")


class TestNoFrequencyOfItsOwn:
    def test_no_fifty_sixty_or_window_literal_in_the_runtime_modules(self):
        for key, path in R3.items():
            literals = [n.value for n in ast.walk(tree(path)) if isinstance(n, ast.Constant) and isinstance(n.value, (int, float))
                        and not isinstance(n.value, bool)]
            assert not [v for v in literals if v in (50, 60, 0.02)], (key, literals)

    def test_the_series_service_takes_the_frequency_from_its_caller_and_defaults_none(self):
        for fn in (n for n in ast.walk(tree(R3["series"])) if isinstance(n, ast.FunctionDef) and n.name == "lease_series"):
            assert not fn.args.defaults and all(d is None for d in fn.args.kw_defaults), "lease_series must not default any argument"
            assert "frequency_hz" in [a.arg for a in fn.args.args]
        assert "nominal_frequency" not in {n.attr for n in ast.walk(tree(R3["series"])) if isinstance(n, ast.Attribute)}

    def test_the_imported_value_and_provenance_are_never_read_by_the_runtime(self):
        for key, path in R3.items():
            assert not {n.attr for n in ast.walk(tree(path)) if isinstance(n, ast.Attribute)} & {"nominal_frequency", "preparation_provenance"}, key


class TestScopeOfTheSlice:
    def test_the_frontend_is_untouched_and_the_services_take_no_representation_parameter(self):
        """R3 added no endpoint parameter. (R2 added `value_representation` to the eight endpoints; its boundary is guarded in
        `test_rms_display_r2_guards.py`: the services receive only a pre-computed series.)"""
        text = (BACKEND.parent / "frontend" / "index.html").read_text(encoding="utf-8")
        assert "rms-display" not in text and "rmsDisplay" not in text and "value_representation" not in text
        for rel in ("services/waveform_service.py", "services/calculated_channel_service.py", "api/v1/rms_display.py"):
            assert "value_representation" not in (APP / rel).read_text(encoding="utf-8"), rel
