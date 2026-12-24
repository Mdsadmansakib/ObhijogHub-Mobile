from typing import Any

from fastapi import APIRouter, Request, Response

from app.services.visitor_security import check_visitor_ip, public_client_ip, unavailable_result

router = APIRouter(prefix="/security", tags=["visitor security"])
SOURCE = "Shodan InternetDB"
SOURCE_URL = "https://internetdb.shodan.io/"


@router.get("/visitor-check")
def visitor_check(request: Request, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    client = request.client
    ip = public_client_ip(client.host if client else None)
    result = check_visitor_ip(ip) if ip else unavailable_result()
    return {"ip": ip, "source": SOURCE, "source_url": SOURCE_URL, **result}
