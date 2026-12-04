"""`GET /forecasting/sales`: the monthly revenue forecast, for the backoffice.

Staff only, like the weekly report: revenue is internal (OWASP audit SEC-01). It reads
the saved results of the trained model; nothing is trained or predicted per request.
"""

import logging

from fastapi import APIRouter, HTTPException, status

from services.auth.dependencies import StaffUser
from services.forecasting import service
from services.forecasting.models import SalesForecast

logger = logging.getLogger("api.forecasting")

router = APIRouter(prefix="/forecasting", tags=["forecasting"])


@router.get("/sales", response_model=SalesForecast)
def get_sales_forecast(user: StaffUser) -> SalesForecast:
    """Test-year metrics against the seasonal naive baseline, the 24 monthly forecasts with
    their 80% band, the strongest features and the fit diagnosis. 503 when the results are
    missing (run `scripts/train_sales_forecast.py`)."""
    try:
        return service.load_sales_forecast()
    except service.ForecastUnavailable as error:
        logger.error("sales forecast results unreadable: %s", error)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "The sales forecast results are not available."
        ) from None
