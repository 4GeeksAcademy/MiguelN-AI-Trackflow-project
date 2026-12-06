"""The Incident Report Processor: volume, quality and satisfaction of a helpdesk export.

The brief is `contexts/indicent-file-analysis.md`. Valentina Cruz's team exports a month
of helpdesk incidents as CSV; this module tells her how many rows are usable, which rule
each unusable row breaks, and how the valid rows split by category, status and country,
plus the satisfaction index of the closed ones.

Validation is not repeated here: every row goes through
`incidents_csv.validate_csv_row`, the same rules the incident seed applies, so the
analyser, the seed and the backoffice upload screen always agree on what "valid" means.

Customer emails are personal data. Nothing this module returns, prints or exports
carries an address: an invalid row is identified by its line number and incident id
only, and the issue messages it reports are the validator's, which never echo the
email column.

Stdlib only, like the rest of `trackflow_shared`: the CLI runs without the API's
dependencies.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path

from trackflow_shared.incidents_csv import (
    CSV_CATEGORIES,
    CSV_STATUSES,
    SATISFACTION_SCORE_RANGE,
    VALID_COUNTRIES,
    VALIDATION_RULES,
    validate_csv_row,
)

# The columns the helpdesk export must have; `satisfaction_score` may be empty in a
# row but the column itself must exist.
REQUIRED_COLUMNS: tuple[str, ...] = (
    "incident_id",
    "date",
    "country",
    "customer_type",
    "tracking_number",
    "carrier",
    "category",
    "description",
    "status",
    "customer_email",
    "satisfaction_score",
)

# Report order and console wording, as the brief's expected output lists them.
CATEGORY_ORDER: tuple[str, ...] = (
    "LOST_PARCEL",
    "DELAYED_DELIVERY",
    "WRONG_ADDRESS",
    "RETURN_REQUEST",
    "DAMAGE",
)
STATUS_ORDER: tuple[str, ...] = ("OPEN", "CLOSED", "DISCARDED")
COUNTRY_ORDER: tuple[str, ...] = ("US", "ES")
RULE_ORDER: tuple[str, ...] = (
    "invalid_country",
    "invalid_tracking_number",
    "invalid_carrier",
    "invalid_category",
    "empty_description",
    "invalid_email",
    "closed_without_score",
    "score_out_of_range",
    "invalid_status",
    "invalid_date",
)
RULE_LABELS: dict[str, str] = {
    "invalid_country": "Invalid or missing country",
    "invalid_tracking_number": "Invalid tracking number",
    "invalid_carrier": "Carrier/country mismatch",
    "invalid_category": "Invalid or missing category",
    "empty_description": "Empty description",
    "invalid_email": "Invalid or missing email",
    "closed_without_score": "Closed incident, no score",
    "score_out_of_range": "Score out of range",
    "invalid_status": "Invalid or missing status",
    "invalid_date": "Invalid or missing date",
}
SCORE_LABELS: dict[int, str] = {
    1: "Very dissatisfied",
    2: "Dissatisfied",
    3: "Neutral",
    4: "Satisfied",
    5: "Very satisfied",
}

# An incident id is shown to identify an invalid row; a malformed cell could be any
# text, so it is cut rather than repeated whole.
MAX_REFERENCE_LENGTH = 32

assert set(RULE_ORDER) == set(VALIDATION_RULES), "every validation rule needs a report slot"
assert set(CATEGORY_ORDER) == CSV_CATEGORIES
assert set(STATUS_ORDER) == CSV_STATUSES
assert set(COUNTRY_ORDER) == VALID_COUNTRIES


class AnalysisError(ValueError):
    """The file cannot be analysed at all (not CSV, missing columns, no rows)."""


@dataclass(frozen=True)
class InvalidRow:
    """One unusable row: where it is and which rules it breaks. Never its content."""

    line: int
    incident_id: str
    rules: tuple[str, ...]


@dataclass(frozen=True)
class SatisfactionIndex:
    """Scores of the valid CLOSED incidents."""

    closed_records: int
    scored_records: int
    distribution: dict[int, int]
    average: float | None


@dataclass(frozen=True)
class IncidentAnalysis:
    total_records: int
    valid_records: int
    invalid_records: int
    invalid_by_rule: dict[str, int]
    by_category: dict[str, int]
    by_status: dict[str, int]
    by_country: dict[str, int]
    satisfaction: SatisfactionIndex
    invalid_rows: tuple[InvalidRow, ...] = field(default=())


def _cell(row: Mapping[str, str | None], column: str) -> str:
    return (row.get(column) or "").strip()


def _reference(row: Mapping[str, str | None]) -> str:
    reference = _cell(row, "incident_id")
    if len(reference) > MAX_REFERENCE_LENGTH:
        return reference[: MAX_REFERENCE_LENGTH - 1] + "…"
    return reference


def analyze_rows(
    rows: Iterable[Mapping[str, str | None]], *, first_line: int = 2
) -> IncidentAnalysis:
    """Count, validate and summarise parsed CSV rows.

    `first_line` is the file line of the first data row (2 when a header precedes it),
    so an invalid row can be found in the file by the line number reported.
    """
    total = 0
    invalid_by_rule = dict.fromkeys(RULE_ORDER, 0)
    by_category = dict.fromkeys(CATEGORY_ORDER, 0)
    by_status = dict.fromkeys(STATUS_ORDER, 0)
    by_country = dict.fromkeys(COUNTRY_ORDER, 0)
    low, high = SATISFACTION_SCORE_RANGE
    distribution = dict.fromkeys(range(low, high + 1), 0)
    closed = 0
    invalid_rows: list[InvalidRow] = []

    for offset, row in enumerate(rows):
        total += 1
        issues = validate_csv_row(row)
        if issues:
            rules = tuple(dict.fromkeys(issue.rule for issue in issues))
            for rule in rules:
                invalid_by_rule[rule] += 1
            invalid_rows.append(InvalidRow(first_line + offset, _reference(row), rules))
            continue

        by_category[_cell(row, "category")] += 1
        status = _cell(row, "status")
        by_status[status] += 1
        by_country[_cell(row, "country")] += 1
        if status == "CLOSED":
            closed += 1
            # A valid CLOSED row always carries a score in range: the validator
            # rejects it otherwise.
            distribution[int(_cell(row, "satisfaction_score"))] += 1

    scored = sum(distribution.values())
    average = (
        sum(score * count for score, count in distribution.items()) / scored if scored else None
    )
    return IncidentAnalysis(
        total_records=total,
        valid_records=total - len(invalid_rows),
        invalid_records=len(invalid_rows),
        invalid_by_rule=invalid_by_rule,
        by_category=by_category,
        by_status=by_status,
        by_country=by_country,
        satisfaction=SatisfactionIndex(
            closed_records=closed,
            scored_records=scored,
            distribution=distribution,
            average=average,
        ),
        invalid_rows=tuple(invalid_rows),
    )


def analyze_csv_text(text: str) -> IncidentAnalysis:
    """Analyse a whole CSV document held in memory (the upload screen's path)."""
    reader = csv.DictReader(io.StringIO(text, newline=""))
    header = [column.strip() for column in (reader.fieldnames or [])]
    if not header:
        raise AnalysisError("The file is empty: it has no header row.")
    missing = [column for column in REQUIRED_COLUMNS if column not in header]
    if missing:
        raise AnalysisError("The file is missing these columns: " + ", ".join(missing) + ".")
    reader.fieldnames = header
    try:
        analysis = analyze_rows(reader)
    except csv.Error as error:
        raise AnalysisError(f"The file is not a readable CSV: {error}.") from None
    if analysis.total_records == 0:
        raise AnalysisError("The file has a header but no incident rows.")
    return analysis


def analyze_csv_file(path: Path) -> IncidentAnalysis:
    """Analyse a CSV file on disk. UTF-8, with or without a byte-order mark."""
    return analyze_csv_text(path.read_text(encoding="utf-8-sig"))


def share(count: int, total: int) -> float:
    """A percentage with one decimal, as the report prints it."""
    return round(100 * count / total, 1) if total else 0.0


def metric_rows(analysis: IncidentAnalysis) -> list[tuple[str, str, str]]:
    """One `(metric, dimension, value)` row per metric: the CSV export the brief asks for."""
    valid = analysis.valid_records
    rows: list[tuple[str, str, str]] = [
        ("records_total", "", str(analysis.total_records)),
        ("records_valid", "", str(valid)),
        ("records_invalid", "", str(analysis.invalid_records)),
    ]
    rows += [("invalid_by_rule", rule, str(n)) for rule, n in analysis.invalid_by_rule.items()]
    for metric, counts in (
        ("category", analysis.by_category),
        ("status", analysis.by_status),
        ("country", analysis.by_country),
    ):
        for key, count in counts.items():
            rows.append((f"{metric}_count", key, str(count)))
            rows.append((f"{metric}_share_pct", key, f"{share(count, valid):.1f}"))
    satisfaction = analysis.satisfaction
    rows += [
        ("satisfaction_closed_records", "", str(satisfaction.closed_records)),
        ("satisfaction_scored_records", "", str(satisfaction.scored_records)),
        (
            "satisfaction_average",
            "",
            "" if satisfaction.average is None else f"{satisfaction.average:.2f}",
        ),
    ]
    rows += [
        ("satisfaction_score_count", str(score), str(count))
        for score, count in satisfaction.distribution.items()
    ]
    return rows


def export_csv(analysis: IncidentAnalysis) -> str:
    """The metrics as CSV text, header `metric,dimension,value`."""
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(("metric", "dimension", "value"))
    writer.writerows(metric_rows(analysis))
    return buffer.getvalue()


def _line(label: str, value: object, width: int = 30) -> str:
    return f"{label} {'.' * max(2, width - len(label))} {value}"


def _branch(items: list[str]) -> list[str]:
    return [("  └─ " if i == len(items) - 1 else "  ├─ ") + item for i, item in enumerate(items)]


def format_report(analysis: IncidentAnalysis, source_name: str) -> str:
    """The console report, laid out like the brief's expected output."""
    rule = "=" * 60
    valid = analysis.valid_records
    lines = [
        rule,
        "  TRACKFLOW — INCIDENT REPORT ANALYSIS",
        f"  Source file: {source_name}",
        rule,
        "",
        _line("TOTAL RECORDS IN FILE", analysis.total_records),
        *_branch(
            [
                _line("Valid records", valid, 28),
                _line("Invalid / incomplete", analysis.invalid_records, 28),
            ]
        ),
        "",
        "INVALID RECORDS BREAKDOWN",
    ]
    triggered = [(r, n) for r, n in analysis.invalid_by_rule.items() if n]
    lines += (
        _branch([_line(RULE_LABELS[r], n, 28) for r, n in triggered]) if triggered else ["  (none)"]
    )
    for title, counts in (
        ("BREAKDOWN BY CATEGORY (valid records)", analysis.by_category),
        ("BREAKDOWN BY STATUS (valid records)", analysis.by_status),
        ("BREAKDOWN BY COUNTRY (valid records)", analysis.by_country),
    ):
        lines += ["", title]
        lines += _branch(
            [
                f"{_line(key, count, 28)}  ({share(count, valid):.1f}%)"
                for key, count in counts.items()
            ]
        )
    satisfaction = analysis.satisfaction
    average = "n/a" if satisfaction.average is None else f"{satisfaction.average:.2f} / 5.00"
    lines += [
        "",
        "SATISFACTION INDEX (closed incidents)",
        f"  Scored incidents: {satisfaction.scored_records} of {satisfaction.closed_records}",
        f"  Average score: {average}",
        *_branch(
            [
                _line(f"Score {score} ({SCORE_LABELS[score]})", count, 30)
                for score, count in satisfaction.distribution.items()
            ]
        ),
        "",
        rule,
    ]
    return "\n".join(lines)
