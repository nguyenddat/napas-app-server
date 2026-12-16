from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, SecretStr

from .membership import ParticipantCode, ParticipantResult


class MemberLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: ParticipantCode
    password: SecretStr = Field(min_length=1, max_length=128)


class MemberCredential(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: SecretStr = Field(min_length=12, max_length=128)


class MemberProfile(ParticipantResult):
    approval_status: str = "APPROVED"
    key_status: str
    key_fingerprint: str | None
    key_revoked_at: datetime | None


class KeyChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fingerprint: str | None = Field(pattern=r"^[0-9a-f]{64}$")


class KeyChallenge(BaseModel):
    challenge: str
    expires_at: datetime


class KeyProof(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge: str = Field(min_length=1, max_length=512)
    signature: str = Field(min_length=88, max_length=88)
