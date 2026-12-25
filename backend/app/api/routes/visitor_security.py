from typing import Any

from fastapi import APIRouter, Request, Response

from app.core.config import settings
from app.services.visitor_security import check_visitor_ip, public_client_ip, unavailable_result

router = APIRouter(prefix="/security", tags=["visitor security"])
SOURCE = "Shodan InternetDB"
SOURCE_URL = "https://internetdb.shodan.io/"


@router.get("/visitor-check")
def visitor_check(request: Request, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    header = settings().client_ip_header
    host = request.headers.get(header) if header else None
    if host is None and request.client:
        host = request.client.host
    ip = public_client_ip(host)
    result = check_visitor_ip(ip) if ip else unavailable_result()
    return {"ip": ip, "source": SOURCE, "source_url": SOURCE_URL, **result}
