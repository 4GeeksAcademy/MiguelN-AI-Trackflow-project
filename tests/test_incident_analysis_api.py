"""`POST /api/incidents/analysis` and `/analysis/export`: the analyser behind the upload screen.

The figures are the brief's (contexts/indicent-file-analysis.md), the same the CLI prints;
`tests/scripts/test_analyze_incidents.py` pins the analysis itself. Here: the HTTP contract,
the staff-only gate, the refusals, and that no customer email leaves in a response.
"""

import csv
import io
from pathlib import Path

import pytest

from tests.auth_support import customer_headers, staff_headers

EXPORT = Path(__file__).resolve().parents[1] / "data" / "raw" / "incidents-trackflow.csv"
CSV_BYTES = EXPORT.read_bytes()


def upload(
    client,
    path="/api/incidents/analysis",
    *,
    data=CSV_BYTES,
    name="incidents.csv",
    content_type="text/csv",
    headers=None,
):
    return client.post(path, files={"file": (name, data, content_type)}, headers=headers)


@pytest.fixture
def staff(client):
    return staff_headers(client)


def test_the_analysis_reports_the_brief_figures(client, staff):
    response = upload(client, headers=staff)
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["total_records"], body["valid_records"], body["invalid_records"]) == (100, 95, 5)
    assert {r["rule"]: r["count"] for r in body["invalid_by_rule"] if r["count"]} == {
        "invalid_tracking_number": 1,
        "invalid_carrier": 1,
        "invalid_category": 1,
        "invalid_email": 1,
        "closed_without_score": 1,
    }
    assert {c["key"]: c["count"] for c in body["by_country"]} == {"US": 50, "ES": 45}
    assert {c["key"]: c["share_pct"] for c in body["by_category"]}["DELAYED_DELIVERY"] == 40.0
    assert body["satisfaction"]["average"] == 3.06
    assert body["satisfaction"]["scored_records"] == 52
    assert body["filename"] == "incidents.csv"
    assert len(body["invalid_rows"]) == 5


def test_no_customer_email_is_returned(client, staff):
    emails = {
        row["customer_email"]
        for row in csv.DictReader(io.StringIO(CSV_BYTES.decode("utf-8")))
        if "@" in row["customer_email"]
    }
    for path in ("/api/incidents/analysis", "/api/incidents/analysis/export"):
        text = upload(client, path, headers=staff).text
        assert "@" not in text
        assert not any(email in text for email in emails)


def test_the_export_is_a_csv_with_one_row_per_metric(client, staff):
    response = upload(client, "/api/incidents/analysis/export", headers=staff)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == 'attachment; filename="incidents_metrics.csv"'
    rows = list(csv.reader(io.StringIO(response.text)))
    assert rows[0] == ["metric", "dimension", "value"]
    assert ["records_valid", "", "95"] in rows


@pytest.mark.parametrize("path", ["/api/incidents/analysis", "/api/incidents/analysis/export"])
def test_staff_only(client, path):
    assert upload(client, path).status_code == 401
    assert upload(client, path, headers=customer_headers(client)).status_code == 403


@pytest.mark.parametrize(
    ("kwargs", "status", "fragment"),
    [
        ({"name": "export.pdf", "content_type": "application/pdf"}, 415, ".csv"),
        ({"data": b""}, 422, "empty"),
        ({"data": "incident_id\n\xff".encode("latin-1")}, 422, "UTF-8"),
        ({"data": b"incident_id,date\nTRF-000001,2024-01-01\n"}, 422, "missing these columns"),
    ],
)
def test_unusable_uploads_are_refused_with_a_reason(client, staff, kwargs, status, fragment):
    response = upload(client, headers=staff, **kwargs)
    assert response.status_code == status
    detail = response.json()["detail"]
    assert detail["field"] == "file"
    assert fragment in detail["message"]


def test_an_oversized_upload_is_refused(client, staff, monkeypatch):
    from services.incidents import analysis

    monkeypatch.setattr(analysis, "MAX_ANALYSIS_UPLOAD_BYTES", 1024)
    response = upload(client, headers=staff)
    assert response.status_code == 413
    assert response.json()["detail"]["field"] == "file"


def test_a_path_in_the_filename_is_not_echoed(client, staff):
    response = upload(client, headers=staff, name="../../etc/incidents.csv")
    assert response.json()["filename"] == "incidents.csv"
