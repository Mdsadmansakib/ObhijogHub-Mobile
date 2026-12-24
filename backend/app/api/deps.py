from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Case, CitizenUser, StaffUser
from app.schemas import CaseCreate, CaseCreated, CaseCredentials
from app.services.cases import authenticate_case, create_anonymous
from app.services.citizens import session_user as citizen_session_user
from app.services.reporting import DETAIL_FIELDS, TooManyReports, count_report, replay
from app.services.staff import session_user

DB = Annotated[Session, Depends(get_db)]


def require_case(db: Session, credentials: CaseCredentials) -> Case:
    case = authenticate_case(db, credentials.complaint_id, credentials.passphrase)
    if case is None:
        raise HTTPException(401, "Invalid case credentials")
    return case


def require_staff(db: DB, authorization: Annotated[str | None, Header()] = None) -> StaffUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Staff session required")
    user = session_user(db, authorization[7:])
    if user is None:
        raise HTTPException(401, "Staff session expired")
    return user


def require_citizen(db: DB, authorization: Annotated[str | None, Header()] = None) -> CitizenUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Citizen session required")
    user = citizen_session_user(db, authorization[7:])
    if user is None:
        raise HTTPException(401, "Citizen session expired or account suspended")
    return user


def require_role(*roles: str):
    def dependency(user: Annotated[StaffUser, Depends(require_staff)]) -> StaffUser:
        if user.role not in roles:
            raise HTTPException(403, "Role not permitted")
        return user

    return dependency


class ReportSubmission:
    """Creates a report once per Idempotency-Key and within the device's daily limit."""

    def __init__(
        self,
        request: Request,
        db: DB,
        x_device_id: Annotated[str | None, Header(min_length=16, max_length=100)] = None,
        idempotency_key: Annotated[str | None, Header(min_length=16, max_length=100)] = None,
    ):
        self.db = db
        self.key = idempotency_key
        # The address is only a fallback. Either value is turned into a day-salted HMAC.
        self.device = x_device_id or (request.client.host if request.client else "unknown")

    def _replay(self) -> CaseCreated | None:
        try:
            earlier = replay(self.db, self.key) if self.key else None
        except ValueError as exc:
            raise HTTPException(409, str(exc))
        return self._created(*earlier) if earlier else None

    @staticmethod
    def _created(case: Case, passphrase: str) -> CaseCreated:
        return CaseCreated(
            complaint_id=case.complaint_id,
            passphrase=passphrase,
            warning="Save this passphrase now. It is shown once and cannot be recovered.",
        )

    def create(self, payload: CaseCreate, citizen: CitizenUser | None = None) -> CaseCreated:
        if earlier := self._replay():
            return earlier
        try:
            count_report(self.db, self.device)
            case, passphrase = create_anonymous(
                self.db,
                payload.title,
                payload.description,
                payload.targeted_person,
                payload.safety_signals,
                citizen_id=citizen.id if citizen else None,
                identity_verified=bool(citizen and citizen.onboarding_completed_at),
                details=payload.model_dump(include=set(DETAIL_FIELDS)),
                idempotency_key=self.key,
            )
        except TooManyReports as exc:
            raise HTTPException(429, str(exc))
        except ValueError as exc:
            self.db.rollback()
            raise HTTPException(400, str(exc))
        except IntegrityError:
            # The same submission arrived twice at once; the other request won.
            self.db.rollback()
            if earlier := self._replay():
                return earlier
            raise
        return self._created(case, passphrase)
