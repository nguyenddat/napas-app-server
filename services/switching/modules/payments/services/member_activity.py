from datetime import timedelta, timezone
from uuid import UUID

import httpx
from pydantic import TypeAdapter

from common.http_client import tls_context
from core.settings import get_settings
from services.switching.common.type_formatters import utc_now

from ..exceptions import PUBLIC_REASONS, failure
from ..models.payments import Payment
from ..repositories.payments import PaymentRepository, transaction
from ..schemas.payments import (
    ActivityBucket,
    ActivityCounts,
    ActivityException,
    ActivityQuery,
    BankCode,
    HistoryQuery,
    MemberActivity,
    MemberPayment,
    MemberPaymentPage,
)

MEMBER_COOKIE = "napas_member_session"
REPORT_ZONE = timezone(timedelta(hours=7))
BANK_CODE_ADAPTER = TypeAdapter(BankCode)


def payment_view(payment: Payment, bank: str) -> MemberPayment:
    sent = payment.source_bank == bank
    return MemberPayment(
        id=payment.id,
        message_id=payment.message_id,
        direction="out" if sent else "in",
        counterparty=payment.destination_bank if sent else payment.source_bank,
        amount=payment.amount,
        processing_state=payment.processing_state,
        reason=PUBLIC_REASONS.get(payment.reason),
        created_at=payment.created_at,
        accepted_at=payment.accepted_at,
    )


def history(token: str | None, query: HistoryQuery) -> MemberPaymentPage:
    # 1. Xác minh phiên thành viên trước khi truy vấn theo mã ngân hàng.
    bank = member_code(token)
    # 2. Đọc thêm một dòng để xác định còn trang sau.
    page_size = 20
    with transaction() as session:
        rows = PaymentRepository(session).member_history(bank, query, page_size + 1)
        return MemberPaymentPage(items=[payment_view(row, bank) for row in rows[:page_size]], has_more=len(rows) > page_size)


def detail(token: str | None, identifier: UUID) -> MemberPayment:
    # 1. Xác minh phiên thành viên.
    bank = member_code(token)
    # 2. Chỉ tìm giao dịch theo UUID trong phạm vi thành viên.
    with transaction() as session:
        payment = PaymentRepository(session).member_payment(bank, identifier)
        if payment is None:
            raise failure(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch.")
        return payment_view(payment, bank)


def member_code(token: str | None) -> str:
    if not token or not token.isascii() or not all(char.isalnum() or char in "-_" for char in token):
        raise failure(401, "MEMBER_SESSION_INVALID", "Phiên thành viên không hợp lệ.")
    settings = get_settings()
    if not settings.local_demo_enabled:
        raise failure(503, "LOCAL_DEMO_DISABLED", "Chưa bật báo cáo giao dịch demo.")
    try:
        with httpx.Client(
            verify=tls_context(), timeout=settings.timeout, follow_redirects=False, trust_env=False, cookies={MEMBER_COOKIE: token}
        ) as client:
            response = client.get(f"{settings.participants_url.rstrip('/')}/v1/member/me")
        if response.status_code == 401:
            raise failure(401, "MEMBER_SESSION_INVALID", "Phiên thành viên đã hết hạn hoặc không hợp lệ.")
        response.raise_for_status()
        return BANK_CODE_ADAPTER.validate_python(response.json()["code"])
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise failure(503, "MEMBER_SESSION_UNAVAILABLE", "Chưa thể xác minh phiên thành viên.") from error


def report(token: str | None, query: ActivityQuery) -> MemberActivity:
    # 1. Xác minh phiên và lấy mã thành viên từ Participants.
    bank = member_code(token)
    now = utc_now()
    local_now = now.astimezone(REPORT_ZONE)
    midnight = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    days = {"today": 1, "7d": 7, "30d": 30}[query.period]
    start = midnight - timedelta(days=days - 1)
    hourly = query.period == "today"
    step = timedelta(hours=1) if hourly else timedelta(days=1)

    # 2. Đọc biểu đồ và danh sách cần chú ý trên cùng ảnh chụp dữ liệu.
    with transaction() as session:
        rows, attention = PaymentRepository(session).member_activity(bank, query.direction, start, now, "hour" if hourly else "day")

    # 3. Bổ sung các khoảng trống và tổng hợp từ cùng tập lệnh.
    by_start = {row["start"]: ActivityCounts.model_validate(row) for row in rows}
    bucket_count = local_now.hour + 1 if hourly else days
    buckets = []
    for index in range(bucket_count):
        bucket_start = start + index * step
        counts = by_start.get(bucket_start.replace(tzinfo=None), ActivityCounts())
        buckets.append(ActivityBucket(start=bucket_start, **counts.model_dump()))
    timed_count = sum(row["timed_count"] for row in rows)
    return MemberActivity(
        as_of=now,
        average_processing_ms=float(sum(row["timed_sum_ms"] for row in rows) / timed_count) if timed_count else None,
        totals=ActivityCounts(
            total=sum(bucket.total for bucket in buckets),
            accepted=sum(bucket.accepted for bucket in buckets),
            rejected=sum(bucket.rejected for bucket in buckets),
            pending=sum(bucket.pending for bucket in buckets),
        ),
        buckets=buckets,
        attention=[
            ActivityException(
                id=row["id"],
                message_id=row["message_id"],
                direction="out" if row["source_bank"] == bank else "in",
                amount=row["amount"],
                processing_state=row["processing_state"],
                reason=PUBLIC_REASONS.get(row["reason"]),
                created_at=row["created_at"],
            )
            for row in attention
        ],
    )
