"""The Incident Report Processor (contexts/indicent-file-analysis.md).

Every figure the brief says the script "must produce exactly" is pinned here against
the supplied export, `data/raw/incidents-trackflow.csv`, plus the rule that no customer
email ever reaches an output: the console report, the CSV export, or the invalid-row list.
"""

import csv
import io
import re
from pathlib import Path

import pytest
from trackflow_shared.incidents_analysis import (
    AnalysisError,
    analyze_csv_file,
    analyze_csv_text,
    export_csv,
    format_report,
    metric_rows,
)

from scripts import analyze_incidents

ROOT = Path(__file__).resolve().parents[2]
EXPORT = ROOT / "data" / "raw" / "incidents-trackflow.csv"
EMAIL = re.compile(r"[^\s,@]+@[^\s,@]+\.[a-z]{2,}", re.IGNORECASE)


@pytest.fixture(scope="module")
def analysis():
    return analyze_csv_file(EXPORT)


@pytest.fixture(scope="module")
def customer_emails() -> set[str]:
    with EXPORT.open(encoding="utf-8") as handle:
        return {
            row["customer_email"] for row in csv.DictReader(handle) if "@" in row["customer_email"]
        }


def test_totals_match_the_brief(analysis):
    assert (analysis.total_records, analysis.valid_records, analysis.invalid_records) == (
        100,
        95,
        5,
    )


def test_each_invalid_rule_is_counted_once_as_in_the_brief(analysis):
    triggered = {rule: n for rule, n in analysis.invalid_by_rule.items() if n}
    assert triggered == {
        "invalid_tracking_number": 1,
        "invalid_carrier": 1,
        "invalid_category": 1,
        "invalid_email": 1,
        "closed_without_score": 1,
    }


def test_breakdowns_of_the_valid_records_match_the_brief(analysis):
    assert analysis.by_category == {
        "LOST_PARCEL": 14,
        "DELAYED_DELIVERY": 38,
        "WRONG_ADDRESS": 19,
        "RETURN_REQUEST": 17,
        "DAMAGE": 7,
    }
    assert analysis.by_status == {"OPEN": 29, "CLOSED": 52, "DISCARDED": 14}
    assert analysis.by_country == {"US": 50, "ES": 45}


def test_satisfaction_index_matches_the_brief(analysis):
    satisfaction = analysis.satisfaction
    assert (satisfaction.closed_records, satisfaction.scored_records) == (52, 52)
    assert satisfaction.distribution == {1: 6, 2: 11, 3: 15, 4: 14, 5: 6}
    assert round(satisfaction.average, 2) == 3.06


def test_the_console_report_prints_the_brief_values(analysis):
    report = format_report(analysis, "incidents-trackflow.csv")
    for expected in (
        "TOTAL RECORDS IN FILE",
        "Carrier/country mismatch",
        "Closed incident, no score",
        "(14.7%)",
        "(40.0%)",
        "(17.9%)",
        "(7.4%)",
        "(30.5%)",
        "(54.7%)",
        "(52.6%)",
        "(47.4%)",
        "Scored incidents: 52 of 52",
        "Average score: 3.06 / 5.00",
    ):
        assert expected in report


def test_invalid_rows_are_identified_by_line_and_reference_only(analysis):
    assert len(analysis.invalid_rows) == 5
    for row in analysis.invalid_rows:
        assert row.line >= 2
        assert re.fullmatch(r"TRF-\d{6}", row.incident_id)
        assert row.rules


def test_no_customer_email_reaches_any_output(analysis, customer_emails, tmp_path, capsys):
    assert customer_emails, "the fixture file should hold real-looking addresses"
    outputs = [
        format_report(analysis, "incidents-trackflow.csv"),
        export_csv(analysis),
        repr(analysis),
    ]
    target = tmp_path / "metrics.csv"
    assert analyze_incidents.main([str(EXPORT), "--export", str(target)]) == 0
    outputs += [capsys.readouterr().out, target.read_text(encoding="utf-8")]
    for text in outputs:
        assert not EMAIL.search(text)
        assert not any(email in text for email in customer_emails)


def test_the_export_has_one_row_per_metric(analysis):
    rows = list(csv.reader(io.StringIO(export_csv(analysis))))
    assert rows[0] == ["metric", "dimension", "value"]
    body = rows[1:]
    assert len(body) == len(metric_rows(analysis))
    keys = [(metric, dimension) for metric, dimension, _ in body]
    assert len(keys) == len(set(keys)), "a metric appears twice"
    values = {(m, d): v for m, d, v in body}
    assert values[("records_valid", "")] == "95"
    assert values[("category_count", "DELAYED_DELIVERY")] == "38"
    assert values[("country_share_pct", "ES")] == "47.4"
    assert values[("satisfaction_average", "")] == "3.06"


def test_the_cli_asks_before_exporting(tmp_path):
    source = tmp_path / "incidents-trackflow.csv"
    source.write_bytes(EXPORT.read_bytes())
    prompts: list[str] = []

    def answer(prompt: str) -> str:
        prompts.append(prompt)
        return "y"

    assert analyze_incidents.main([str(source)], ask=answer, interactive=True) == 0
    assert prompts == [analyze_incidents.EXPORT_PROMPT]
    assert (tmp_path / "incidents-trackflow_results.csv").exists()


def test_the_cli_does_not_export_when_declined_or_not_interactive(tmp_path):
    source = tmp_path / "incidents-trackflow.csv"
    source.write_bytes(EXPORT.read_bytes())
    assert analyze_incidents.main([str(source)], ask=lambda _: "n", interactive=True) == 0
    assert analyze_incidents.main([str(source)], interactive=False) == 0
    assert not (tmp_path / "incidents-trackflow_results.csv").exists()


def test_the_cli_reports_a_missing_file(tmp_path, capsys):
    assert analyze_incidents.main([str(tmp_path / "nope.csv"), "--no-export"]) == 1
    assert "File not found" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("", "no header"),
        ("incident_id,date\nTRF-000001,2024-01-01\n", "missing these columns"),
        (EXPORT.read_text(encoding="utf-8").splitlines()[0] + "\n", "no incident rows"),
    ],
)
def test_unusable_files_are_refused_with_a_reason(text, message):
    with pytest.raises(AnalysisError, match=message):
        analyze_csv_text(text)
