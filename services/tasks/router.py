"""`GET /tasks/{task_id}`: the status of a task an endpoint enqueued (DEV-55).

Staff only, like `POST /telemetry/report`, the only endpoint that enqueues
today: the report is internal operations data, so both sides of it need a
staff token (OWASP audit SEC-01). Task ids are random UUID4s on top of that.
"""

import logging
from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from services.auth.dependencies import StaffUser
from services.tasks import service
from services.tasks.models import TaskStatus

logger = logging.getLogger("api.tasks")

router = APIRouter(prefix="/tasks", tags=["tasks"])


@router.get("/{task_id}", response_model=TaskStatus)
def get_task(task_id: UUID, user: StaffUser) -> TaskStatus:
    """`pending`, `started`, `success` with the result, or `failure`.

    404 when the id is unknown or its result expired (after 24 hours); 503 when
    Redis cannot be reached. A sync route: reading Redis blocks.
    """
    try:
        state = service.get_status(str(task_id))
    except service.TaskNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from None
    except service.TaskQueueUnavailable as exc:
        logger.error("task status unavailable: %s", exc)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Task queue unavailable") from None
    return TaskStatus(task_id=state.task_id, status=state.status, result=state.result)
