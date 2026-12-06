"""Reads the sales forecast's committed results; trains nothing, calls no model.

`scripts/train_sales_forecast.py` writes `metrics.json` and `forecast_test_years.csv`, and
`scripts/evaluate_sales_forecast.py` writes `evaluation.json`, all in
`data/eval/sales_forecast/` (versioned). This module turns them into the API contract.
`SALES_FORECAST_DIR` points elsewhere (tests).
"""

from __future__ import annotations

import csv
import json
import os
from pathlib import Path
from typing import Any

from services.forecasting.models import (
    FeatureGain,
    FitDiagnosis,
    ForecastErrorMetrics,
    ForecastMonth,
    SalesForecast,
)

DEFAULT_DIR = Path(__file__).resolve().parents[2] / "data" / "eval" / "sales_forecast"
TOP_FEATURES = 6


class ForecastUnavailable(Exception):
    """The results are missing or unreadable."""


def results_dir() -> Path:
    configured = os.environ.get("SALES_FORECAST_DIR")
    return Path(configured) if configured else DEFAULT_DIR


def _number(value: str) -> float | None:
    value = (value or "").strip()
    return float(value) if value else None


def _errors(raw: dict[str, Any]) -> ForecastErrorMetrics:
    return ForecastErrorMetrics(
        rmse_eur=raw["rmse_eur"],
        rmse_pct_of_mean=raw["rmse_pct_of_mean_monthly_revenue"],
        mae_eur=raw["mae_eur"],
        mape_pct=raw["mape_pct"],
        r2=raw["k2_score_r2"],
        gini=raw["gini_normalized"],
    )


def _diagnosis(directory: Path) -> FitDiagnosis | None:
    path = directory / "evaluation.json"
    if not path.exists():
        return None
    evaluation = json.loads(path.read_text(encoding="utf-8"))
    action = evaluation.get("corrective_action") or {}
    return FitDiagnosis(
        label=evaluation["diagnosis"]["label"],
        corrective_action=action.get("selected"),
        corrective_action_applied=bool(action.get("applied")),
    )


def load_sales_forecast(directory: Path | None = None) -> SalesForecast:
    directory = directory or results_dir()
    try:
        metrics = json.loads((directory / "metrics.json").read_text(encoding="utf-8"))
        with (directory / "forecast_test_years.csv").open(encoding="utf-8", newline="") as handle:
            months = [
                ForecastMonth(
                    month=row["month"],
                    forecast_eur=float(row["forecast_eur"]),
                    lower_eur=float(row["lower_eur"]),
                    upper_eur=float(row["upper_eur"]),
                    actual_eur=_number(row.get("actual_eur", "")),
                    baseline_eur=_number(row.get("baseline_eur", "")),
                )
                for row in csv.DictReader(handle)
            ]
        test = metrics["metrics_test"]
        gains = sorted(
            metrics.get("feature_importance_gain", {}).items(),
            key=lambda item: item[1],
            reverse=True,
        )
        band = metrics.get("variability_band", {})
        return SalesForecast(
            algorithm=metrics["algorithm"],
            params=metrics["fit"]["params"],
            train_years=metrics["split"]["train_years"],
            test_years=metrics["split"]["test_years"],
            forecast_mode=metrics["forecast_mode"],
            mean_monthly_revenue_eur=test["model"]["mean_monthly_revenue_eur"],
            model=_errors(test["model"]),
            baseline=_errors(test["seasonal_naive_baseline"]),
            band_method=band.get("method", ""),
            band_coverage_pct=band.get("test_months_inside_band_pct"),
            months=months,
            top_features=[
                FeatureGain(feature=name, gain=gain) for name, gain in gains[:TOP_FEATURES]
            ],
            diagnosis=_diagnosis(directory),
        )
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise ForecastUnavailable(f"{type(error).__name__}") from error
