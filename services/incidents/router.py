"""HTTP surface for the incident manager. No business rules live here.

Route order matters in one place: `/summary` is declared before `/{incident_id}`
because an incident id is an arbitrary string, so the parameterised route would
otherwise swallow the literal path and try to look up an incident called
"summary".

Failures leave this module as exceptions - `IncidentNotFound` from here,
`ValidationFailed` from the service layer - and `services.core.http_errors`
decides what they become on the wire.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from pydantic import TypeAdapter
from trackflow_shared.incidents_analysis import IncidentAnalysis

from services.auth.dependencies import require_staff
from services.core.errors import IncidentNotFound
from services.incidents import analysis, service
from services.incidents.models import (
    IncidentBranch,
    IncidentCategory,
    IncidentCreate,
    IncidentCreatedResponse,
    IncidentInDB,
    IncidentOrigin,
    IncidentResponse,
    IncidentStatus,
    IncidentStatusUpdate,
    IncidentSummary,
)
from services.incidents.read_cache import incident_read_cache

# Staff only (admin/manager), reads included: the incident log is internal, and a
# status change is a write. No token is 401, a customer account 403. The MCP
# server calls these routes with its own staff service account, so its OAuth
# scopes cannot be sidestepped by calling the API directly (OWASP audit SEC-02).
router = APIRouter(
    prefix="/api/incidents", tags=["incidents"], dependencies=[Depends(require_staff)]
)
_INCIDENT_RESPONSE_LIST = TypeAdapter(list[IncidentResponse])


def to_response(incident: IncidentInDB) -> IncidentResponse:
    """The stored row as the API shows it: the helpdesk id becomes `reference`."""
    return IncidentResponse(
        **incident.model_dump(exclude={"source_incident_id"}),
        reference=incident.source_incident_id,
    )


@router.post(
    "", response_model=IncidentCreatedResponse, status_code=status.HTTP_201_CREATED
)
def create_incident(payload: IncidentCreate) -> IncidentCreatedResponse:
    """Register a new incident.

    A missing or out-of-range field never reaches this function: the payload
    fails to validate and the handler in `services.main` answers 400 naming the
    field.
    """
    incident = service.create_incident(payload)
    return IncidentCreatedResponse(
        id=incident.id,
        title=incident.title,
        status=incident.status,
        branch=incident.branch,
    )


@router.get("", response_model=list[IncidentResponse])
def list_incidents(
    status: IncidentStatus | None = Query(default=None),
    origin: IncidentOrigin | None = Query(default=None),
    branch: IncidentBranch | None = Query(default=None),
    category: IncidentCategory | None = Query(default=None),
    reference: str | None = Query(default=None, max_length=32),
) -> Response:
    """List incidents, optionally filtered. Filters combine with AND.

    `reference` matches the helpdesk reference exactly (`TRF-000123`), so it
    returns at most one incident.
    """
    cache_key = (
        "list",
        None if status is None else status.value,
        None if origin is None else origin.value,
        None if branch is None else branch.value,
        None if category is None else category.value,
        reference,
    )
    cached_payload = incident_read_cache.get(cache_key)
    if cached_payload is not None:
        return Response(content=cached_payload, media_type="application/json")

    cache_generation = incident_read_cache.generation
    incidents = service.list_incidents(
        status=status, origin=origin, branch=branch, category=category, reference=reference
    )
    payload = _INCIDENT_RESPONSE_LIST.dump_json(
        [to_response(incident) for incident in incidents]
    )
    incident_read_cache.set(cache_key, payload, expected_generation=cache_generation)
    return Response(content=payload, media_type="application/json")


@router.get("/summary", response_model=IncidentSummary)
def get_summary() -> Response:
    """Aggregated metrics by status, category, origin and branch."""
    cache_key = ("summary",)
    cached_payload = incident_read_cache.get(cache_key)
    if cached_payload is not None:
        return Response(content=cached_payload, media_type="application/json")

    cache_generation = incident_read_cache.generation
    payload = service.summarize().model_dump_json().encode("utf-8")
    incident_read_cache.set(cache_key, payload, expected_generation=cache_generation)
    return Response(content=payload, media_type="application/json")


ANALYSIS_CHUNK_BYTES = 64 * 1024


def _read_analysis_upload(file: UploadFile) -> tuple[str, bytes]:
    """The upload's display name and bytes, refused by size and type before decoding."""
    filename = analysis.display_name(file.filename)
    try:
        analysis.check_declared_csv(filename, file.content_type)
        data = bytearray()
        while chunk := file.file.read(ANALYSIS_CHUNK_BYTES):
            data += chunk
            if len(data) > analysis.MAX_ANALYSIS_UPLOAD_BYTES:
                limit_mb = analysis.MAX_ANALYSIS_UPLOAD_BYTES // (1024 * 1024)
                raise analysis.AnalysisRefused(413, f"The file is larger than {limit_mb} MB.")
    except analysis.AnalysisRefused as refused:
        raise HTTPException(
            refused.status_code, {"field": "file", "message": refused.message}
        ) from None
    return filename, bytes(data)


def _analyse(data: bytes) -> IncidentAnalysis:
    try:
        return analysis.analyze_upload(data)
    except analysis.AnalysisRefused as refused:
        raise HTTPException(
            refused.status_code, {"field": "file", "message": refused.message}
        ) from None


# Declared before `/{incident_id}` like `/summary`, so the literal path is never read
# as an incident id.
@router.post("/analysis", response_model=analysis.IncidentAnalysisResponse)
def analyze_export(
    file: Annotated[UploadFile, File(description="The helpdesk export, as CSV")],
) -> analysis.IncidentAnalysisResponse:
    """Validate and summarise a helpdesk export, like `python analyze.py` does.

    Nothing is stored. 415 for a file that is not CSV, 413 over 5 MB, 422 for an empty,
    non-UTF-8 or column-less file. No customer email is returned.
    """
    filename, data = _read_analysis_upload(file)
    return analysis.to_response(_analyse(data), filename)


@router.post("/analysis/export", response_class=Response)
def export_analysis(
    file: Annotated[UploadFile, File(description="The helpdesk export, as CSV")],
) -> Response:
    """The same analysis as one CSV row per metric (`metric,dimension,value`)."""
    filename, data = _read_analysis_upload(file)
    body = analysis.export_csv(_analyse(data))
    return Response(
        content=body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{analysis.export_filename(filename)}"'
        },
    )


@router.get("/{incident_id}", response_model=IncidentResponse)
def get_incident(incident_id: str) -> IncidentResponse:
    """One incident in full."""
    incident = service.get_incident(incident_id)
    if incident is None:
        raise IncidentNotFound(incident_id)
    return to_response(incident)


@router.patch("/{incident_id}/status", response_model=IncidentResponse)
def update_incident_status(incident_id: str, payload: IncidentStatusUpdate) -> IncidentResponse:
    """Advance an incident along its lifecycle.

    `open` leads to `in_progress` or `discarded`; `in_progress` leads to
    `resolved` or `discarded`; `resolved` and `discarded` are final. Anything
    else is a 400 that says which moves were available.
    """
    return to_response(service.update_status(incident_id, payload.status))
