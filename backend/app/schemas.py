from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

HTTP_URL = r"^https?://[^\s]+$"
Platform = Literal[
    "facebook", "messenger", "instagram", "tiktok", "youtube", "whatsapp", "telegram", "other"
]


class CaseCredentials(BaseModel):
    complaint_id: str = Field(min_length=5, max_length=32)
    passphrase: str = Field(min_length=11, max_length=200)


class CaseCreate(BaseModel):
    title: str = Field(min_length=4, max_length=180)
    description: str = Field(min_length=20, max_length=5000)
    targeted_person: bool
    safety_signals: list[
        Literal[
            "threat_to_life",
            "sextortion",
            "intimate_image",
            "sexual_deepfake",
            "under_18",
            "self_harm",
            "repeated_harassment",
            "doxxing",
            "account_hacking",
        ]
    ] = Field(default_factory=list, max_length=9)
    abuse_type: str | None = Field(default=None, max_length=80)
    platform: Platform | None = None
    incident_url: str | None = Field(default=None, max_length=2000, pattern=HTTP_URL)
    abuser_profile_url: str | None = Field(default=None, max_length=500, pattern=HTTP_URL)
    district: str | None = Field(default=None, min_length=2, max_length=60)
    # A guardian, school or university reports for someone under 18, who must know about it.
    reporter_role: Literal["self", "guardian", "institution"] = "self"
    minor_informed: bool = False
    institution_name: str | None = Field(default=None, min_length=2, max_length=200)

    @model_validator(mode="after")
    def check_reporter(self) -> "CaseCreate":
        if self.reporter_role == "self":
            self.institution_name = None
            return self
        if not self.minor_informed:
            raise ValueError("The young person must know about this report")
        if self.reporter_role == "institution" and not self.institution_name:
            raise ValueError("The institution's name is required")
        if self.reporter_role == "guardian":
            self.institution_name = None
        if "under_18" not in self.safety_signals:
            self.safety_signals = [*self.safety_signals, "under_18"]
        return self


class CaseCreated(BaseModel):
    complaint_id: str
    passphrase: str
    warning: str


class EventOut(BaseModel):
    status: str
    at: datetime
    reason: str


class CaseOut(BaseModel):
    complaint_id: str
    title: str
    description: str
    status: str
    severity: str
    privacy_level: int
    created_at: datetime
    assigned_officer_id: str | None = None
    abuse_type: str | None = None
    platform: str | None = None
    incident_url: str | None = None
    abuser_profile_url: str | None = None
    district: str | None = None
    closed_at: datetime | None = None
    reporter_role: str = "self"
    institution_name: str | None = None
    events: list[EventOut]


class StaffLogin(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=200)
    totp_code: str = Field(pattern=r"^[0-9]{6}$")


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=12, max_length=200)
    totp_code: str = Field(pattern=r"^[0-9]{6}$")


class StaffCreate(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=200)
    role: Literal["reviewer", "officer", "supervisor", "administrator", "volunteer"]
    unit_id: str | None = None


class OTPStart(CaseCredentials):
    phone: str = Field(min_length=11, max_length=20)


class OTPVerify(CaseCredentials):
    challenge_id: str
    code: str = Field(pattern=r"^[0-9]{6}$")


class IdentityUpgrade(CaseCredentials):
    challenge_id: str
    level: Literal[2, 3]
    name: str | None = Field(default=None, max_length=200)
    representative: str | None = Field(default=None, max_length=500)


class UploadStart(BaseModel):
    size: int = Field(ge=1, le=2_000_000_000)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class ConsentGrant(CaseCredentials):
    recipient_staff_id: str
    purpose: str = Field(min_length=10, max_length=200)
    fields: Literal["phone", "name", "phone,name"]


class ConsentRevoke(CaseCredentials):
    consent_id: str
