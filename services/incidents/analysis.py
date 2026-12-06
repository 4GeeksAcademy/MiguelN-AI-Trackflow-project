"""Helpdesk export analysis for the backoffice (the Incident Report Processor, as a screen).

The analysis is `trackflow_shared.incidents_analysis`, the same code behind
`python analyze.py`, so the upload screen and the console report agree on every figure.
This module decodes the upload, runs it, and shapes the answer for the API. Nothing is
stored: the file lives only for the request.

The upload holds customer emails. None of them is returned or logged: an invalid row is
identified by its line number and incident id, and the log line carries counts only.
"""

from __future__ import annotations

import logging
from pathlib import PurePath

from pydantic import BaseModel
from trackflow_shared.incidents_analysis import (
    RULE_LABELS,
    SCORE_LABELS,
    AnalysisError,
    IncidentAnalysis,
    analyze_csv_text,
    export_csv,
    share,
)

logger = logging.getLogger("api.incidents.analysis")

MAX_ANALYSIS_UPLOAD_BYTES = 5 * 1024 * 1024
CSV_CONTENT_TYPES = frozenset(
    {"text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"}
)


class AnalysisRefused(Exception):
    """The upload cannot be analysed; `status_code` and `message` say why."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class RuleCount(BaseModel):
    rule: str
    label: str
    count: int


class ShareCount(BaseModel):
    key: str
    count: int
    share_pct: float


class ScoreCount(BaseModel):
    score: int
    label: str
    count: int


class SatisfactionSummary(BaseModel):
    closed_records: int
    scored_records: int
    average: float | None
    distribution: list[ScoreCount]


class InvalidRowSummary(BaseModel):
    line: int
    incident_id: str
    rules: list[str]


class IncidentAnalysisResponse(BaseModel):
    filename: str
    total_records: int
    valid_records: int
    invalid_records: int
    invalid_by_rule: list[RuleCount]
    by_category: list[ShareCount]
    by_status: list[ShareCount]
    by_country: list[ShareCount]
    satisfaction: SatisfactionSummary
    invalid_rows: list[InvalidRowSummary]


def display_name(filename: str | None) -> str:
    """The upload's base name, cut to a sane length; never a client-supplied path."""
    name = PurePath((filename or "").replace("\\", "/")).name.strip()
    return (name or "upload.csv")[:120]


def check_declared_csv(filename: str, content_type: str | None) -> None:
    declared = (
        filename.lower().endswith(".csv") or (content_type or "").lower() in CSV_CONTENT_TYPES
    )
    if not declared:
        raise AnalysisRefused(415, "Upload the helpdesk export as a .csv file.")


def analyze_upload(data: bytes) -> IncidentAnalysis:
    """Decode and analyse an uploaded export. Raises `AnalysisRefused` with the reason."""
    if not data.strip():
        raise AnalysisRefused(422, "The uploaded file is empty.")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise AnalysisRefused(
            422, "The file is not UTF-8 text. Export it as CSV (UTF-8)."
        ) from None
    try:
        analysis = analyze_csv_text(text)
    except AnalysisError as error:
        raise AnalysisRefused(422, str(error)) from None
    logger.info(
        "incident export analysed: %d rows, %d valid, %d invalid",
        analysis.total_records,
        analysis.valid_records,
        analysis.invalid_records,
    )
    return analysis


def to_response(analysis: IncidentAnalysis, filename: str) -> IncidentAnalysisResponse:
    valid = analysis.valid_records

    def shares(counts: dict[str, int]) -> list[ShareCount]:
        return [
            ShareCount(key=key, count=count, share_pct=share(count, valid))
            for key, count in counts.items()
        ]

    satisfaction = analysis.satisfaction
    return IncidentAnalysisResponse(
        filename=filename,
        total_records=analysis.total_records,
        valid_records=valid,
        invalid_records=analysis.invalid_records,
        invalid_by_rule=[
            RuleCount(rule=rule, label=RULE_LABELS[rule], count=count)
            for rule, count in analysis.invalid_by_rule.items()
        ],
        by_category=shares(analysis.by_category),
        by_status=shares(analysis.by_status),
        by_country=shares(analysis.by_country),
        satisfaction=SatisfactionSummary(
            closed_records=satisfaction.closed_records,
            scored_records=satisfaction.scored_records,
            average=None if satisfaction.average is None else round(satisfaction.average, 2),
            distribution=[
                ScoreCount(score=score, label=SCORE_LABELS[score], count=count)
                for score, count in satisfaction.distribution.items()
            ],
        ),
        invalid_rows=[
            InvalidRowSummary(line=row.line, incident_id=row.incident_id, rules=list(row.rules))
            for row in analysis.invalid_rows
        ],
    )


def export_filename(filename: str) -> str:
    stem = PurePath(filename).stem or "incidents"
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in stem)[:80]
    return f"{safe}_metrics.csv"


__all__ = [
    "MAX_ANALYSIS_UPLOAD_BYTES",
    "AnalysisRefused",
    "IncidentAnalysisResponse",
    "analyze_upload",
    "check_declared_csv",
    "display_name",
    "export_csv",
    "export_filename",
    "to_response",
]
