from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Query, Response

from core.idempotency import Idempotency, respond, run_staged
from core.security import require_admin, require_gateway, require_settlement

from ..schemas.payments import (
    AccountInquiryRequest,
    AccountInquiryResult,
    ActivityQuery,
    ClearingFeed,
    HistoryQuery,
    MemberActivity,
    MemberPayment,
    MemberPaymentPage,
    PaymentDetailQuery,
    PaymentResult,
    ProcessReceipt,
)
from ..services import clearing_feed as clearing
from ..services import clients, inquiry, member_activity, payments

# X-Admin-Key và phiên operator cùng là vai trò vận hành local duy nhất của bài tập.
OPERATOR = "switching.operator"
router = APIRouter(prefix="/v1", dependencies=[Depends(require_admin)], tags=["local-payments"])
internal_router = APIRouter(prefix="/internal/payments", dependencies=[Depends(require_gateway)], tags=["internal-payments"])
feed_router = APIRouter(prefix="/internal/clearing-feed", dependencies=[Depends(require_settlement)], tags=["internal-clearing-feed"])
member_router = APIRouter(prefix="/v1/member", tags=["member-payments"])
type Limit = Annotated[int, Query(ge=1, le=100)]
type Offset = Annotated[int, Query(ge=0)]
type FeedLimit = Annotated[int, Query(ge=1, le=500)]
type MemberCookie = Annotated[str | None, Cookie(alias=member_activity.MEMBER_COOKIE, max_length=128)]


@member_router.get("/payment-activity", response_model=MemberActivity)
def activity(filters: Annotated[ActivityQuery, Query()], token: MemberCookie = None) -> MemberActivity:
    return member_activity.report(token, filters)


@member_router.get("/payment-history", response_model=MemberPaymentPage)
def history(filters: Annotated[HistoryQuery, Query()], token: MemberCookie = None) -> MemberPaymentPage:
    return member_activity.history(token, filters)


@member_router.get("/payment-detail", response_model=MemberPayment)
def member_payment(filters: Annotated[PaymentDetailQuery, Query()], token: MemberCookie = None) -> MemberPayment:
    return member_activity.detail(token, filters.id)


@internal_router.get("/receipts/{receipt_id}", response_model=PaymentResult)
def payment_by_receipt(receipt_id: UUID) -> PaymentResult:
    return payments.get_by_receipt(receipt_id)


@internal_router.post("/account-inquiries", response_model=AccountInquiryResult)
def account_inquiry(data: AccountInquiryRequest) -> AccountInquiryResult:
    return inquiry.inquire(data)


@internal_router.get("/participants")
def receiver_directory(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    return clients.receiver_directory()


@router.post("/payments", response_model=PaymentResult)
def process_receipt(data: ProcessReceipt, response: Response, idempotency: Idempotency) -> PaymentResult:
    return respond(response, run_staged(idempotency.bind("switching:payment-process", OPERATOR), lambda: payments.process(data)))


@router.get("/payments", response_model=list[PaymentResult])
def list_payments(limit: Limit = 50, offset: Offset = 0) -> list[PaymentResult]:
    return payments.list_payments(limit, offset)


@router.get("/payments/{identifier}", response_model=PaymentResult)
def get_payment(identifier: UUID) -> PaymentResult:
    return payments.get(identifier)


@router.post("/payments/{identifier}/reconcile", response_model=PaymentResult)
def reconcile_payment(identifier: UUID, response: Response, idempotency: Idempotency) -> PaymentResult:
    return respond(response, run_staged(idempotency.bind("switching:payment-reconcile", OPERATOR), lambda: payments.dispatch(identifier)))


@feed_router.get("", response_model=ClearingFeed)
def clearing_feed(after: Annotated[int, Query(ge=0)] = 0, until: Annotated[int | None, Query(ge=0)] = None, limit: FeedLimit = 500) -> ClearingFeed:
    return clearing.feed(after, until, limit)
