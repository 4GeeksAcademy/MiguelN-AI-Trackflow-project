"""The `GET /forecasting/sales` contract: what the backoffice "Sales forecast" page shows."""

from pydantic import BaseModel


class ForecastErrorMetrics(BaseModel):
    """Errors over the test years, in euros and percent of mean monthly revenue."""

    rmse_eur: float
    rmse_pct_of_mean: float
    mae_eur: float
    mape_pct: float
    r2: float
    gini: float


class ForecastMonth(BaseModel):
    month: str
    forecast_eur: float
    lower_eur: float
    upper_eur: float
    actual_eur: float | None
    baseline_eur: float | None


class FeatureGain(BaseModel):
    feature: str
    gain: float


class FitDiagnosis(BaseModel):
    """The formal evaluation's verdict (scripts/evaluate_sales_forecast.py)."""

    label: str
    corrective_action: str | None
    corrective_action_applied: bool


class SalesForecast(BaseModel):
    algorithm: str
    params: dict[str, float | int | str]
    train_years: list[int]
    test_years: list[int]
    forecast_mode: str
    mean_monthly_revenue_eur: float
    model: ForecastErrorMetrics
    baseline: ForecastErrorMetrics
    band_method: str
    band_coverage_pct: float | None
    months: list[ForecastMonth]
    top_features: list[FeatureGain]
    diagnosis: FitDiagnosis | None
