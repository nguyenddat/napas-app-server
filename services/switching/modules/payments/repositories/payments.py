from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import case, func, or_, select
from sqlalchemy.engine import RowMapping
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from database.session import get_engine
from database.transactions import begin_read, begin_write
from services.switching.common.type_formatters import utc_now

from ..exceptions import PUBLIC_REASONS, failure
from ..models.payments import Payment
from ..schemas.payments import ActivityDirection, HistoryQuery


def member_scope(bank: str, direction: ActivityDirection = "all") -> ColumnElement[bool]:
    sent = Payment.source_bank == bank
    received = Payment.destination_bank == bank
    return {"out": sent, "in": received, "all": or_(sent, received)}[direction]


def has_processing_time() -> ColumnElement[bool]:
    return (Payment.processing_state == "ACCEPTED") & (Payment.accepted_at >= Payment.created_at)


@contextmanager
def transaction(*, write: bool = False, lock: str = "switching") -> Iterator[Session]:
    # Transaction ghi khóa theo phạm vi hẹp do bên gọi chọn (một lệnh, một payment, operator); mặc định khóa toàn switching.
    with Session(get_engine(), expire_on_commit=False) as session:
        try:
            if write:
                begin_write(session, lock)
            else:
                begin_read(session)
            yield session
            session.commit()
        except BaseException:
            session.rollback()
            raise


class PaymentRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def get(self, identifier: UUID) -> Payment:
        payment = self.session.get(Payment, identifier)
        if payment is None:
            raise failure(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch.")
        return payment

    def find(self, receipt_id: UUID, source_bank: str | None = None, message_id: str | None = None) -> Payment | None:
        match = Payment.receipt_id == receipt_id
        if source_bank is not None:
            match = or_(match, (Payment.source_bank == source_bank) & (Payment.message_id == message_id))
        return self.session.scalar(select(Payment).where(match))

    def list(self, limit: int, offset: int) -> list[Payment]:
        return list(self.session.scalars(select(Payment).order_by(Payment.created_at.desc(), Payment.id).limit(limit).offset(offset)))

    def member_history(self, bank: str, query: HistoryQuery, limit: int) -> "list[Payment]":
        statement = select(Payment).where(member_scope(bank, query.direction))
        if query.message_id:
            statement = statement.where(Payment.message_id.icontains(query.message_id, autoescape=True))
        if query.state:
            statement = statement.where(Payment.processing_state == query.state)
        sent = Payment.source_bank == bank
        sort_column = {
            "message_id": func.lower(Payment.message_id),
            "created_at": Payment.created_at,
            "processing_time": case((has_processing_time(), Payment.accepted_at - Payment.created_at)),
            "direction": case((sent, 0), else_=1),
            "counterparty": case((sent, Payment.destination_bank), else_=Payment.source_bank),
            "amount": Payment.amount,
            "state": case({"PROCESSING": 0, "UNKNOWN": 1, "ACCEPTED": 2, "REJECTED": 3}, value=Payment.processing_state),
            "reason": func.lower(case(PUBLIC_REASONS, value=Payment.reason)),
        }[query.sort_by]
        ordering = sort_column.asc() if query.sort_order == "asc" else sort_column.desc()
        # Sắp xếp trước khi phân trang, với UUID phân định các dòng có cùng giá trị.
        return list(self.session.scalars(statement.order_by(ordering.nulls_last(), Payment.id).limit(limit).offset(query.offset)))

    def member_payment(self, bank: str, identifier: UUID) -> Payment | None:
        return self.session.scalar(select(Payment).where(Payment.id == identifier, member_scope(bank)))

    def member_activity(
        self, bank: str, direction: ActivityDirection, start: datetime, end: datetime, unit: Literal["hour", "day"]
    ) -> tuple[Sequence[RowMapping], Sequence[RowMapping]]:
        window = (member_scope(bank, direction), Payment.created_at >= start, Payment.created_at < end)
        local_bucket = func.date_trunc(unit, func.timezone("Asia/Ho_Chi_Minh", Payment.created_at))
        state = Payment.processing_state
        timed = has_processing_time()
        elapsed_ms = func.extract("epoch", Payment.accepted_at - Payment.created_at) * 1000
        buckets = (
            self.session.execute(
                select(
                    local_bucket.label("start"),
                    func.count().label("total"),
                    func.count().filter(state == "ACCEPTED").label("accepted"),
                    func.count().filter(state == "REJECTED").label("rejected"),
                    func.count().filter(state.in_(("PROCESSING", "UNKNOWN"))).label("pending"),
                    func.count().filter(timed).label("timed_count"),
                    func.coalesce(func.sum(elapsed_ms).filter(timed), 0).label("timed_sum_ms"),
                )
                .where(*window)
                .group_by(local_bucket)
            )
            .mappings()
            .all()
        )
        attention = (
            self.session.execute(
                select(Payment.id, Payment.message_id, Payment.source_bank, Payment.amount, state, Payment.reason, Payment.created_at)
                .where(*window, state != "ACCEPTED")
                .order_by(Payment.created_at.desc(), Payment.id)
                .limit(20)
            )
            .mappings()
            .all()
        )
        return buckets, attention

    def add(self, payment: Payment) -> Payment:
        self.session.add(payment)
        self.session.flush()
        return payment

    def count_admitted(self, source_bank: str, source_number: str, window_seconds: int) -> int:
        begin_write(self.session, f"switching:aml:{source_bank}:{source_number}")
        since = utc_now() - timedelta(seconds=window_seconds)
        return (
            self.session.scalar(
                select(func.count())
                .select_from(Payment)
                .where(
                    Payment.source_bank == source_bank,
                    Payment.instruction["source_number"].as_string() == source_number,
                    Payment.created_at >= since,
                    or_(Payment.processing_state != "REJECTED", Payment.bank_reference.is_not(None)),
                )
            )
            or 0
        )

    def next_clearing_sequence(self) -> int:
        # Khóa riêng giữ tới commit: các transaction gán sequence chạy tuần tự nên thứ tự commit trùng thứ tự sequence,
        # feed không thấy sequence lớn hơn trước khi sequence nhỏ hơn đã commit. READ COMMITTED: MAX đọc sau khi có khóa.
        begin_write(self.session, "switching:clearing-sequence")
        return (self.session.scalar(select(func.max(Payment.clearing_sequence))) or 0) + 1

    def clearing_watermark(self) -> int:
        return self.session.scalar(select(func.max(Payment.clearing_sequence))) or 0

    def clearing_feed(self, after: int, until: int, limit: int) -> "list[Payment]":
        return list(
            self.session.scalars(
                select(Payment)
                .where(Payment.clearing_sequence > after, Payment.clearing_sequence <= until)
                .order_by(Payment.clearing_sequence)
                .limit(limit)
            )
        )

    def unresolved(self) -> dict[str, dict[str, int]]:
        rows = self.session.execute(
            select(Payment.processing_state, func.count(), func.coalesce(func.sum(Payment.amount), 0))
            .where(Payment.processing_state.in_(["PROCESSING", "UNKNOWN"]))
            .group_by(Payment.processing_state)
        ).all()
        totals = {state: {"count": 0, "amount": 0} for state in ["PROCESSING", "UNKNOWN"]}
        for state, count, amount in rows:
            totals[state] = {"count": count, "amount": int(amount)}
        return totals
