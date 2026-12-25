import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.admin import router as admin_router
from app.api.routes.admin_tools import router as admin_tools_router
from app.api.routes.assistant import router as assistant_router
from app.api.routes.case_tools import router as case_tools_router
from app.api.routes.cases import router as cases_router
from app.api.routes.citizens import router as citizens_router
from app.api.routes.evidence import router as evidence_router
from app.api.routes.exposure import router as exposure_router
from app.api.routes.pages import router as pages_router
from app.api.routes.phone_notifications import router as phone_notifications_router
from app.api.routes.police import router as police_router
from app.api.routes.police_tools import router as police_tools_router
from app.api.routes.public import router as public_router
from app.api.routes.review import router as review_router
from app.api.routes.review_tools import router as review_tools_router
from app.api.routes.staff import router as staff_router
from app.api.routes.support import router as support_router
from app.api.routes.vault import router as vault_router
from app.api.routes.visitor_security import router as visitor_security_router
from app.api.routes.volunteer import router as volunteer_router
from app.api.routes.witness import router as witness_router
from app.api.uploads import router as uploads_router
from app.capture_page import capture_files
from app.core.config import settings
from app.services.automation import automation_loop


class _VisitorCheckAccessLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        arguments = record.args
        if isinstance(arguments, tuple) and len(arguments) >= 3:
            path = arguments[2]
            if isinstance(path, str) and path.partition("?")[0] == "/api/v1/security/visitor-check":
                return False
        return True


logging.getLogger("uvicorn.access").addFilter(_VisitorCheckAccessLogFilter())


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(automation_loop()) if settings().automation_interval_minutes else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="ObhijogHub Mobile API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings().allowed_frontend_origins(),
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type", "X-Device-ID", "Idempotency-Key"],
    expose_headers=["Content-Disposition"],
)
app.include_router(case_tools_router, prefix="/api/v1")
app.include_router(public_router, prefix="/api/v1")
app.include_router(review_tools_router, prefix="/api/v1")
app.include_router(police_tools_router, prefix="/api/v1")
app.include_router(admin_tools_router, prefix="/api/v1")
app.include_router(volunteer_router, prefix="/api/v1")
app.include_router(phone_notifications_router, prefix="/api/v1")
app.include_router(cases_router, prefix="/api/v1")
app.include_router(citizens_router, prefix="/api/v1")
app.include_router(witness_router, prefix="/api/v1")
app.include_router(staff_router, prefix="/api/v1")
app.include_router(evidence_router, prefix="/api/v1")
app.include_router(review_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(police_router, prefix="/api/v1")
app.include_router(support_router, prefix="/api/v1")
app.include_router(exposure_router, prefix="/api/v1")
app.include_router(visitor_security_router, prefix="/api/v1")
app.include_router(assistant_router, prefix="/api/v1")
app.include_router(uploads_router, prefix="/api/v1")
app.include_router(vault_router, prefix="/api/v1")
app.include_router(pages_router, prefix="/api/v1")
app.mount("/capture", capture_files(), name="capture")


@app.get("/api/v1/health")
async def health():
    return {"status": "ok", "mode": "student prototype"}
