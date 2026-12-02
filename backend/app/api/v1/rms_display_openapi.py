"""RMS Waveform Toggle R5 -- the OpenAPI description of an RMS display response.

The eight display endpoints (source and calculated: waveform `GET`, cursor-values, peak-values, annotation-anchor) answer a `value_representation=rms`
request with the same body as always plus one additive member, `display_representation` (per channel; the `*unavailable_reason` members are fields of
it). The member is added to the serialised body of an RMS response only (see `app.api.v1.rms_display_scope`); it is deliberately NOT part of the native
response models, so a native response stays byte for byte what it always was. This module documents it without touching the native models:

* each documented RMS variant is a subclass of the native response model (so every native member is inherited, never re-declared) that adds the
  optional member -- the variants exist for the OpenAPI document only and are never used to serialise a response;
* the `200` response of each of the eight operations becomes `anyOf [<the unchanged native schema>, <the RMS variant>]`;
* the typed refusals an RMS request can receive are added as responses: `403 rms_display_not_released`, `422 rms_too_large` (alongside the standard
  validation error), `503 rms_busy` with its `Retry-After` header, and `500 rms_computation_failed`.

Nothing else in the document changes: the parameters, the request schemas and every native response schema are exactly what the application generated
before (`tests/test_rms_display_openapi.py` proves it against the undecorated document).
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, Field, create_model

from app.schemas.annotation_anchor import AnnotationAnchorOut
from app.schemas.calculated_channel import (
    CalculatedAnnotationAnchorOut,
    CalculatedCursorValuesItemOut,
    CalculatedCursorValuesOut,
    CalculatedPeakBatchOut,
    CalculatedPeakResultOut,
    CalculatedWaveformRangeOut,
)
from app.schemas.cursor_values import ChannelCursorValuesOut, CursorValuesOut
from app.schemas.display_representation import DisplayRepresentationOut
from app.schemas.peak_value import PeakValueBatchOut, PeakValueResultOut
from app.schemas.source import ErrorOut
from app.schemas.waveform import WaveformRangeOut

_COMPONENTS = "#/components/schemas/{model}"

_DISPLAY = (
    DisplayRepresentationOut | None,
    Field(None, description=(
        "Present only when the request asked for `value_representation=rms`. Says what the values of this channel are: `applied` is `rms` or, "
        "for a channel the RMS display may not convert, `native` (the recorded values, never presented as RMS) with the reason. Also carries the "
        "effective nominal frequency used (with its origin and revision), the one-cycle window and the time of the first complete window. "
        "`unavailable_reason` / `a_unavailable_reason` / `b_unavailable_reason` (inside it) are `rms_window_incomplete` when a measured RMS value is null "
        "because the one-cycle window was not yet complete; never otherwise.")),
)


def _variant(base: type[BaseModel], name: str, **fields: Any) -> type[BaseModel]:
    return create_model(name, __base__=base, **fields)


# ---- the documented RMS variants (OpenAPI only) ----
WaveformRangeRmsOut = _variant(WaveformRangeOut, "WaveformRangeRmsOut", display_representation=_DISPLAY)
CalculatedWaveformRangeRmsOut = _variant(CalculatedWaveformRangeOut, "CalculatedWaveformRangeRmsOut", display_representation=_DISPLAY)
AnnotationAnchorRmsOut = _variant(AnnotationAnchorOut, "AnnotationAnchorRmsOut", display_representation=_DISPLAY)
CalculatedAnnotationAnchorRmsOut = _variant(CalculatedAnnotationAnchorOut, "CalculatedAnnotationAnchorRmsOut", display_representation=_DISPLAY)

_CURSOR_FIELDS = dict(display_representation=_DISPLAY)
ChannelCursorValuesRmsOut = _variant(ChannelCursorValuesOut, "ChannelCursorValuesRmsOut", **_CURSOR_FIELDS)
CalculatedCursorValuesItemRmsOut = _variant(CalculatedCursorValuesItemOut, "CalculatedCursorValuesItemRmsOut", **_CURSOR_FIELDS)
CursorValuesRmsOut = _variant(CursorValuesOut, "CursorValuesRmsOut", channels=(list[ChannelCursorValuesRmsOut], ...))
CalculatedCursorValuesRmsOut = _variant(
    CalculatedCursorValuesOut, "CalculatedCursorValuesRmsOut", channels=(list[CalculatedCursorValuesItemRmsOut], ...))

_PEAK_FIELDS = dict(display_representation=_DISPLAY)
PeakValueResultRmsOut = _variant(PeakValueResultOut, "PeakValueResultRmsOut", **_PEAK_FIELDS)
CalculatedPeakResultRmsOut = _variant(CalculatedPeakResultOut, "CalculatedPeakResultRmsOut", **_PEAK_FIELDS)
PeakValueBatchRmsOut = _variant(PeakValueBatchOut, "PeakValueBatchRmsOut", results=(list[PeakValueResultRmsOut], ...))
CalculatedPeakBatchRmsOut = _variant(CalculatedPeakBatchOut, "CalculatedPeakBatchRmsOut", results=(list[CalculatedPeakResultRmsOut], ...))


class RmsDisplayErrorOut(BaseModel):
    """The body of a typed RMS refusal: the same `{"detail": {"code", "message"}}` envelope every other typed error of the API uses."""

    detail: ErrorOut


#: native response model -> its documented RMS variant
RMS_VARIANT_BY_MODEL: dict[type[BaseModel], type[BaseModel]] = {
    WaveformRangeOut: WaveformRangeRmsOut,
    CalculatedWaveformRangeOut: CalculatedWaveformRangeRmsOut,
    AnnotationAnchorOut: AnnotationAnchorRmsOut,
    CalculatedAnnotationAnchorOut: CalculatedAnnotationAnchorRmsOut,
    CursorValuesOut: CursorValuesRmsOut,
    CalculatedCursorValuesOut: CalculatedCursorValuesRmsOut,
    PeakValueBatchOut: PeakValueBatchRmsOut,
    CalculatedPeakBatchOut: CalculatedPeakBatchRmsOut,
}

_REFUSALS: dict[str, dict[str, Any]] = {
    "403": {"description": "`rms_display_not_released`: the RMS display is not released in this environment."},
    "500": {"description": "`rms_computation_failed`: the RMS could not be computed. The request is refused as a whole; nothing is substituted."},
    "503": {
        "description": (
            "`rms_busy`: the resource limits are temporarily exhausted. Retry after the number of seconds in the `Retry-After` header; "
            "no recorded value is substituted."),
        "headers": {"Retry-After": {"description": "Seconds to wait before retrying.", "schema": {"type": "integer"}}},
    },
}
_TOO_LARGE = "`rms_too_large`: a requested channel's RMS is too large for the resource limits; the whole request is refused (never chunked)."


def _ref_name(schema: dict[str, Any] | None) -> str | None:
    ref = (schema or {}).get("$ref")
    return ref.rsplit("/", 1)[-1] if isinstance(ref, str) else None


def _takes_representation(schema: dict[str, Any], operation: dict[str, Any]) -> bool:
    """True when the operation accepts `value_representation` (as a query parameter or as a request-body member)."""
    if any(parameter.get("name") == "value_representation" for parameter in operation.get("parameters", [])):
        return True
    body = operation.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema")
    definition = schema["components"]["schemas"].get(_ref_name(body) or "", {})
    return "value_representation" in definition.get("properties", {})


def _rms_operations(schema: dict[str, Any]) -> list[tuple[str, str, type[BaseModel]]]:
    """The eight display operations: those that take `value_representation` and answer with one of the native response models.

    Selected from the generated document itself (not from the route table), so the description cannot drift from what the document declares.
    """
    variants = {model.__name__: variant for model, variant in RMS_VARIANT_BY_MODEL.items()}
    found = []
    for path, item in schema["paths"].items():
        for method, operation in item.items():
            ok = operation.get("responses", {}).get("200", {}).get("content", {}).get("application/json", {}).get("schema")
            name = _ref_name(ok)
            if name in variants and _takes_representation(schema, operation):
                found.append((path, method, variants[name]))
    return found


def _register(schema: dict[str, Any], model: type[BaseModel]) -> None:
    generated = model.model_json_schema(ref_template=_COMPONENTS, mode="serialization")
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    for name, definition in generated.pop("$defs", {}).items():
        components.setdefault(name, definition)
    components[model.__name__] = generated


def document_rms_display(schema: dict[str, Any]) -> dict[str, Any]:
    """Add the RMS variants and refusals to `schema` (the application's generated OpenAPI document), in place."""
    for path, method, variant in _rms_operations(schema):
        operation = schema["paths"][path][method]
        _register(schema, variant)
        content = operation["responses"]["200"]["content"]["application/json"]
        content["schema"] = {"anyOf": [content["schema"], {"$ref": _COMPONENTS.format(model=variant.__name__)}]}
        operation["responses"]["200"]["description"] = (
            "The native response (default; unchanged) or, for `value_representation=rms`, the same body with the additive RMS members "
            "(`display_representation`).")
        _register(schema, RmsDisplayErrorOut)
        error_schema = {"$ref": _COMPONENTS.format(model=RmsDisplayErrorOut.__name__)}
        for status, entry in _REFUSALS.items():
            operation["responses"][status] = {**entry, "content": {"application/json": {"schema": error_schema}}}
        validation = operation["responses"].get("422")
        if validation is not None:
            validation["description"] = f"Validation error, or {_TOO_LARGE}"
            standard = validation["content"]["application/json"]["schema"]
            validation["content"]["application/json"]["schema"] = {"anyOf": [standard, error_schema]}
    return schema


def install_rms_display_openapi(app: FastAPI) -> None:
    """Make `app.openapi()` return the document including the RMS description. Generation is cached by FastAPI as before."""
    generate = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            app.openapi_schema = document_rms_display(generate())
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]
