"""RMS Waveform Toggle R2 -- structural guards for the integration of `value_representation=native|rms` into the eight display endpoints.

They pin the boundary: the display path has ONE RMS implementation (the kernel, called from the R3 series service), the services only receive a
pre-computed series, a lease is taken in one place and held by a context manager, the existing response models do not gain a field (so native
responses cannot change), and the frontend and every non-display consumer are untouched.
"""

from __future__ import annotations

import ast
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
APP = BACKEND / "app"
SOURCES_API, CALCULATED_API = APP / "api" / "v1" / "sources.py", APP / "api" / "v1" / "calculated_channels.py"
SCOPE = APP / "api" / "v1" / "rms_display_scope.py"
WAVEFORM_SERVICE, CALCULATED_SERVICE = APP / "services" / "waveform_service.py", APP / "services" / "calculated_channel_service.py"
EIGHT = {
    WAVEFORM_SERVICE: {"extract_waveform_range": "rms_series", "extract_cursor_values": "rms_series_by_name",
                       "resolve_annotation_anchor": "rms_series", "resolve_peak_value": "rms_series"},
    CALCULATED_SERVICE: {"extract_calculated_waveform_range": "rms_series", "extract_calculated_cursor_values": "rms_series_by_id",
                         "resolve_calculated_peak_value": "rms_series", "resolve_calculated_annotation_anchor": "rms_series"},
}


def tree(path: Path) -> ast.AST:
    return ast.parse(path.read_text(encoding="utf-8"))


def calls(path: Path) -> list[str]:
    out = []
    for node in ast.walk(tree(path)):
        if isinstance(node, ast.Call):
            out.append(getattr(node.func, "id", getattr(node.func, "attr", "")))
    return out


class TestOneRmsImplementation:
    def test_within_the_display_path_the_kernel_is_called_only_by_the_series_service(self):
        """The display path: the scope, the two display routers, the eligibility service and router, the display services, the governor, the
        caches and the series service. (Calculated Channel creation and the detectors have their own, pre-existing callers.)"""
        display_path = [SCOPE, SOURCES_API, CALCULATED_API, WAVEFORM_SERVICE, APP / "api" / "v1" / "rms_display.py",
                        APP / "services" / "rms_display_service.py", APP / "services" / "rms_governor.py",
                        APP / "services" / "rms_series_cache.py", APP / "services" / "rms_series_service.py"]
        callers = sorted(p.relative_to(APP).as_posix() for p in display_path if "evaluate_rms" in calls(p))
        assert callers == ["services/rms_series_service.py"]

    def test_the_display_modules_contain_no_rms_arithmetic_of_their_own(self):
        forbidden = {"sqrt", "cumsum", "mean", "median", "square", "convolve", "sum", "evaluate_rms"}
        for path in (SCOPE, SOURCES_API, CALCULATED_API, WAVEFORM_SERVICE):
            assert not set(calls(path)) & forbidden, path.name

    def test_the_services_never_import_the_runtime_the_governor_or_the_scope(self):
        for path in (WAVEFORM_SERVICE, CALCULATED_SERVICE):
            names = {n.module for n in ast.walk(tree(path)) if isinstance(n, ast.ImportFrom) and n.module}
            assert not [n for n in names if n.startswith(("app.services.rms_", "app.api"))], path.name


class TestTheSeamIsOneOptionalArgumentPerFunction:
    def test_each_of_the_eight_display_functions_takes_the_series_as_an_optional_keyword_only_argument_defaulting_to_none(self):
        for path, expected in EIGHT.items():
            functions = {n.name: n for n in ast.walk(tree(path)) if isinstance(n, ast.FunctionDef)}
            for name, argument in expected.items():
                fn = functions[name]
                kwonly = {a.arg: d for a, d in zip(fn.args.kwonlyargs, fn.args.kw_defaults)}
                assert argument in kwonly and isinstance(kwonly[argument], ast.Constant) and kwonly[argument].value is None, (name, argument)

    def test_no_service_function_knows_about_the_representation_parameter(self):
        for path in (WAVEFORM_SERVICE, CALCULATED_SERVICE):
            assert "value_representation" not in path.read_text(encoding="utf-8"), path.name


class TestLeasesAreTakenOnceAndHeldByAContextManager:
    def test_only_the_scope_takes_a_lease_and_it_does_so_through_an_exit_stack(self):
        users = sorted(p.relative_to(APP).as_posix() for p in APP.rglob("*.py") if "lease_series" in calls(p))
        assert users == ["api/v1/rms_display_scope.py"]
        text = SCOPE.read_text(encoding="utf-8")
        assert "stack.enter_context(runtime.series_service.lease_series(" in text and "with ExitStack() as stack" in text

    def test_each_of_the_eight_endpoints_runs_inside_the_scope(self):
        assert calls(SOURCES_API).count("rms_scope") == 4 and calls(CALCULATED_API).count("rms_scope") == 4

    def test_the_scope_changes_no_registry_and_assigns_nothing_but_locals(self):
        mutators = {"add", "remove", "set", "set_manual", "reset_to_auto", "clear", "delete", "update", "put", "write", "setdefault"}
        assert not set(calls(SCOPE)) & mutators
        def base(target):
            while isinstance(target, (ast.Attribute, ast.Subscript)):
                target = target.value
            return target.id if isinstance(target, ast.Name) else ""

        assigned = {base(t) for n in ast.walk(tree(SCOPE)) if isinstance(n, ast.Assign) for t in n.targets if isinstance(t, (ast.Attribute, ast.Subscript))}
        assert not assigned & {"runtime", "source_registry", "calc_registry", "frequency_access", "stack", "result", "held"}, assigned


class TestNativeResponsesCannotChange:
    def test_no_existing_response_model_gained_the_display_field(self):
        for path in (APP / "schemas").glob("*.py"):
            if path.name == "display_representation.py":
                continue
            assert "display_representation" not in path.read_text(encoding="utf-8"), path.name

    def test_the_existing_reduction_field_keeps_its_name_and_meaning(self):
        text = (APP / "schemas" / "waveform.py").read_text(encoding="utf-8")
        assert "representation: str" in text and "value_representation" not in text

    def test_the_request_field_is_additive_with_the_native_default(self):
        for rel in ("cursor_values.py", "annotation_anchor.py", "peak_value.py", "calculated_channel.py"):
            text = (APP / "schemas" / rel).read_text(encoding="utf-8")
            assert text.count('value_representation: Literal["native", "rms"] = "native"') >= 1, rel


class TestScopeOfTheSlice:
    def test_the_frontend_is_untouched(self):
        text = (BACKEND.parent / "frontend" / "index.html").read_text(encoding="utf-8")
        assert "value_representation" not in text and "display_representation" not in text and "rms-display" not in text

    def test_no_other_consumer_reads_the_representation_parameter(self):
        users = {p.relative_to(APP).as_posix() for p in APP.rglob("*.py") if "rms_scope" in p.read_text(encoding="utf-8")}
        assert users == {"api/v1/sources.py", "api/v1/calculated_channels.py", "api/v1/rms_display_scope.py"}
