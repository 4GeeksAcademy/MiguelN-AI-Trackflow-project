"""`GET /forecasting/sales`: the saved sales forecast results, for the backoffice page."""

import json
import shutil
from pathlib import Path

import pytest

from tests.auth_support import customer_headers, staff_headers

RESULTS = Path(__file__).resolve().parents[1] / "data" / "eval" / "sales_forecast"


def test_staff_read_the_committed_results(client):
    response = client.get("/forecasting/sales", headers=staff_headers(client))
    assert response.status_code == 200, response.text
    body = response.json()
    metrics = json.loads((RESULTS / "metrics.json").read_text(encoding="utf-8"))
    assert body["test_years"] == metrics["split"]["test_years"]
    assert body["model"]["r2"] == pytest.approx(metrics["metrics_test"]["model"]["k2_score_r2"])
    assert body["model"]["rmse_eur"] < body["baseline"]["rmse_eur"], (
        "the model beats the naive baseline"
    )
    assert len(body["months"]) == 24
    first = body["months"][0]
    assert first["lower_eur"] <= first["forecast_eur"] <= first["upper_eur"]
    assert len(body["top_features"]) == 6
    assert body["diagnosis"]["label"] == "overfitting"


def test_customers_and_anonymous_are_refused(client):
    assert client.get("/forecasting/sales").status_code == 401
    assert client.get("/forecasting/sales", headers=customer_headers(client)).status_code == 403


def test_missing_results_are_a_503(client, tmp_path, monkeypatch):
    monkeypatch.setenv("SALES_FORECAST_DIR", str(tmp_path))
    response = client.get("/forecasting/sales", headers=staff_headers(client))
    assert response.status_code == 503
    assert response.json() == {"detail": "The sales forecast results are not available."}


def test_the_diagnosis_is_optional(client, tmp_path, monkeypatch):
    for name in ("metrics.json", "forecast_test_years.csv"):
        shutil.copy(RESULTS / name, tmp_path / name)
    monkeypatch.setenv("SALES_FORECAST_DIR", str(tmp_path))
    body = client.get("/forecasting/sales", headers=staff_headers(client)).json()
    assert body["diagnosis"] is None
