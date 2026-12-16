from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StringConstraints

type BankCode = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,63}$")]
type Money = Annotated[StrictInt, Field(gt=0, le=999_999_999_999)]
type ActivityDirection = Literal["all", "out", "in"]
type ProcessingState = Literal["PROCESSING", "ACCEPTED", "REJECTED", "UNKNOWN"]


class ProcessReceipt(BaseModel):
    model_config = ConfigDict(extra="forbid")
    receipt_id: UUID
    local_demo_authorized: Literal[True]


class Instruction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message_id: str = Field(min_length=1, max_length=35)
    source_bank: BankCode
    source_number: str = Field(min_length=1, max_length=34)
    destination_bank: BankCode
    destination_number: str = Field(min_length=1, max_length=34)
    amount: Money
    currency: Literal["VND"]
    memo: str = Field(max_length=140)
    debtor_name: str = Field(default="", max_length=140)


class PaymentResult(BaseModel):
    id: UUID
    receipt_id: UUID
    message_id: str
    source_bank: str
    destination_bank: str
    amount: int
    currency: Literal["VND"]
    processing_state: ProcessingState
    reason: str | None
    bank_reference: str | None
    clearing_sequence: int | None
    accepted_at: datetime | None
    created_at: datetime
    mode: Literal["LOCAL_DEMO"] = "LOCAL_DEMO"


class ActivityQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period: Literal["today", "7d", "30d"] = "today"
    direction: ActivityDirection = "all"


class ActivityCounts(BaseModel):
    total: int = 0
    accepted: int = 0
    rejected: int = 0
    pending: int = 0


class ActivityBucket(ActivityCounts):
    start: datetime


class ActivityException(BaseModel):
    id: UUID
    message_id: str
    direction: Literal["out", "in"]
    amount: int
    processing_state: Literal["PROCESSING", "REJECTED", "UNKNOWN"]
    reason: str | None
    created_at: datetime


class MemberActivity(BaseModel):
    as_of: datetime
    totals: ActivityCounts
    average_processing_ms: float | None
    buckets: list[ActivityBucket]
    attention: list[ActivityException]


class HistoryQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message_id: str = Field(default="", max_length=35)
    direction: ActivityDirection = "all"
    state: ProcessingState | None = None
    offset: int = Field(default=0, ge=0, le=2_147_483_647)
    sort_by: Literal["message_id", "created_at", "processing_time", "direction", "counterparty", "amount", "state", "reason"] = "created_at"
    sort_order: Literal["asc", "desc"] = "desc"


class PaymentDetailQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID


class MemberPayment(BaseModel):
    id: UUID
    message_id: str
    direction: Literal["out", "in"]
    counterparty: str
    amount: int
    processing_state: ProcessingState
    reason: str | None
    created_at: datetime
    accepted_at: datetime | None


class MemberPaymentPage(BaseModel):
    items: list[MemberPayment]
    has_more: bool


class FeedItem(BaseModel):
    sequence: int
    payment_id: UUID
    receipt_id: UUID
    message_id: str
    source_bank: str
    destination_bank: str
    amount: int
    currency: Literal["VND"]
    accepted_at: datetime


class FeedTotal(BaseModel):
    count: int
    amount: int


class ClearingFeed(BaseModel):
    as_of: datetime
    high_watermark: int
    unresolved: dict[Literal["PROCESSING", "UNKNOWN"], FeedTotal]
    items: list[FeedItem]
    has_more: bool
    mode: Literal["LOCAL_DEMO"] = "LOCAL_DEMO"


class AccountInquiryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source_bank: BankCode
    destination_bank: BankCode
    account_number: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9-]{1,34}$")]


class AccountInquiryResult(BaseModel):
    inquiry_id: UUID
    source_bank: str
    destination_bank: str
    account_number: str
    status: Literal["FOUND", "NOT_FOUND"]
    account_name: str | None
