"""RMS Waveform Toggle R1 -- structural guards for the four new modules.

They pin what R1 is NOT: it never writes, never computes an RMS, never holds a frequency of its own, never reaches the frontend or the
waveform path, and nothing but the router and the wiring imports it. A later slice that needs any of these changes must change a guard here
on purpose, with a reviewed reason.
"""

from __future__ import annotations

import ast
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
APP = BACKEND / "app"
NEW_MODULES = {
    "domain": APP / "domain" / "rms_display_eligibility.py",
    "service": APP / "services" / "rms_display_service.py",
    "schema": APP / "schemas" / "rms_display.py",
    "api": APP / "api" / "v1" / "rms_display.py",
}
FRONTEND_INDEX = BACKEND.parent / "frontend" / "index.html"


def tree(path: Path) -> ast.AST:
    return ast.parse(path.read_text(encoding="utf-8"))


def attribute_names(path: Path) -> set[str]:
    return {n.attr for n in ast.walk(tree(path)) if isinstance(n, ast.Attribute)}


def imported_names(path: Path) -> set[str]:
    out = set()
    for n in ast.walk(tree(path)):
        if isinstance(n, ast.ImportFrom):
            out.update(f"{n.module}.{a.name}" for a in n.names)
        elif isinstance(n, ast.Import):
            out.update(a.name for a in n.names)
    return out


def importers_of(module: str) -> set[str]:
    found = set()
    for path in APP.rglob("*.py"):
        if path.name == "__init__.py":
            continue
        if any(name == module or name.startswith(module + ".") for name in imported_names(path)):
            found.add(path.relative_to(APP).as_posix())
    return found


class TestItNeverWrites:
    #: Methods that change a registry, the accessor's stored value or a store. (`list.append` on a local is not one of them.)
    MUTATORS = {"add", "remove", "set", "set_manual", "reset_to_auto", "clear", "delete", "update", "put", "write", "setdefault", "assign",
                "register"}

    def test_the_service_and_the_domain_call_no_mutating_method_on_anything(self):
        for key in ("service", "domain"):
            used = {n.func.attr for n in ast.walk(tree(NEW_MODULES[key])) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)}
            assert not used & self.MUTATORS, (key, used & self.MUTATORS)

    def test_nothing_is_assigned_to_an_attribute_or_an_item(self):
        for key in ("service", "domain", "api"):
            targets = [t for n in ast.walk(tree(NEW_MODULES[key])) if isinstance(n, (ast.Assign, ast.AugAssign)) for t in
                       (n.targets if isinstance(n, ast.Assign) else [n.target]) if isinstance(t, (ast.Attribute, ast.Subscript))]
            assert targets == [], key

    def test_the_router_exposes_one_post_and_no_other_verb(self):
        verbs = [n.func.attr for n in ast.walk(tree(NEW_MODULES["api"])) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                 and isinstance(n.func.value, ast.Name) and n.func.value.id == "router"]
        assert verbs == ["post"]


class TestItComputesNoRms:
    ENGINES = {"evaluate_rms", "evaluate_power_channel", "evaluate_three_phase_power_channel", "extract_waveform_range", "extract_cursor_values"}

    def test_no_new_module_imports_or_calls_an_engine_or_the_waveform_path(self):
        for key, path in NEW_MODULES.items():
            names = {n.rsplit(".", 1)[-1] for n in imported_names(path)} | attribute_names(path)
            assert not names & self.ENGINES, (key, names & self.ENGINES)
            assert not any(n.startswith("app.services.waveform_service") for n in imported_names(path)), key

    def test_no_numeric_library_is_used_for_arithmetic(self):
        for key in ("domain", "service", "api", "schema"):
            used = attribute_names(NEW_MODULES[key]) & {"sqrt", "cumsum", "mean", "median", "diff", "allclose", "sum", "square", "convolve", "fft"}
            assert not used, (key, used)


class TestItHoldsNoFrequencyOfItsOwn:
    def test_no_fifty_or_sixty_or_window_literal_anywhere(self):
        for key, path in NEW_MODULES.items():
            literals = [n.value for n in ast.walk(tree(path)) if isinstance(n, ast.Constant) and isinstance(n.value, (int, float))
                        and not isinstance(n.value, bool)]
            assert not [v for v in literals if v in (50, 60, 0.02)], (key, literals)

    def test_the_imported_value_and_the_import_provenance_are_never_read_directly(self):
        for key, path in NEW_MODULES.items():
            used = attribute_names(path)
            assert not used & {"nominal_frequency", "preparation_provenance"}, (key, used)

    def test_no_function_parameter_defaults_a_frequency(self):
        for key, path in NEW_MODULES.items():
            for fn in (n for n in ast.walk(tree(path)) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))):
                pairs = list(zip(reversed(fn.args.args), reversed(fn.args.defaults))) + [
                    (a, d) for a, d in zip(fn.args.kwonlyargs, fn.args.kw_defaults) if d is not None]
                numeric = [a.arg for a, d in pairs if isinstance(d, ast.Constant) and isinstance(d.value, (int, float))]
                assert not [name for name in numeric if "frequency" in name or name.endswith("_hz")], (key, fn.name)


class TestItIsIsolated:
    def test_only_the_router_the_schema_and_the_wiring_reach_the_new_modules(self):
        # R2: the scope that serves `value_representation=rms` on the eight display endpoints asks the same eligibility service.
        assert importers_of("app.services.rms_display_service") == {"api/v1/rms_display.py", "api/v1/rms_display_scope.py"}
        assert importers_of("app.domain.rms_display_eligibility") == {
            "services/rms_display_service.py", "schemas/rms_display.py", "api/v1/rms_display_scope.py"}      # R2: the scope reads the reason enum
        assert importers_of("app.schemas.rms_display") == {"api/v1/rms_display.py"}
        assert importers_of("app.api.v1.rms_display") == {"main.py"}

    def test_the_domain_module_imports_no_service_api_or_schema(self):
        assert not [n for n in imported_names(NEW_MODULES["domain"]) if n.startswith(("app.services", "app.api", "app.schemas"))]

    def test_the_service_reuses_the_shared_authorities(self):
        names = imported_names(NEW_MODULES["service"])
        assert "app.services.nominal_frequency_access.NominalFrequencyAccess" in names
        assert "app.services.calculated_channel_staleness.first_stale_input" in names
        assert "app.services.calculated_channel_service._collect_leaf_authorities" in names
        assert "app.domain.physical_calibration.evaluate_calibration_eligibility" in names
        assert "app.domain.rms_prerequisites.check_rms_window_prerequisites" in imported_names(NEW_MODULES["domain"])
        assert "app.domain.rms_prerequisites.classify_input_form" in imported_names(NEW_MODULES["domain"])

    # (R4 added the frontend; its boundary is guarded in `test_frontend_rms_waveform_toggle.py`.)

    def test_the_representation_parameter_is_confined_to_the_eight_endpoints_their_scope_and_schemas(self):
        """R2 (D5) added `value_representation`; it must stay out of the services (they only receive a pre-computed series), the eligibility
        router and every other module."""
        users = {p.relative_to(APP).as_posix() for p in APP.rglob("*.py") if "value_representation" in p.read_text(encoding="utf-8")}
        compliance = {"api/v1/compliance.py", "domain/compliance_measurement.py", "schemas/compliance.py", "services/compliance_measurement_service.py"}
        # `value_representation` already names an unrelated field of the Compliance measurement contract (how a compliance input is
        # represented); those four modules are the only pre-existing users and are not touched by the RMS display.
        assert users - compliance == {"api/v1/sources.py", "api/v1/calculated_channels.py", "api/v1/rms_display_scope.py", "schemas/cursor_values.py",
                                      "schemas/annotation_anchor.py", "schemas/peak_value.py", "schemas/calculated_channel.py",
                                      "schemas/display_representation.py",
                                      # R5: the OpenAPI description of the RMS response (documentation only: it never serialises a response)
                                      "api/v1/rms_display_openapi.py"}

    def test_the_r1_modules_hold_no_lock_thread_or_cache_of_their_own(self):
        """R1 introduced none; R3 (owner-approved) added the cache and the governor as SEPARATE modules the eligibility service merely uses
        (`app.services.rms_governor`, `rms_series_cache`, `rms_series_service`; guarded by `test_rms_display_r3_guards.py`)."""
        for key, path in NEW_MODULES.items():
            names = imported_names(path)
            assert not [n for n in names if n.split(".")[0] in ("threading", "asyncio", "concurrent", "multiprocessing")], key
            assert not [n for n in names if n.endswith(("functools.lru_cache", "functools.cache"))], key
