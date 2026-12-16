from uuid import UUID

from services.settlement.common.http_errors import failure
from services.settlement.common.transactions import transaction

from ..models.clearing import ClearingBatch
from ..repositories.clearing import ClearingRepository
from ..schemas.clearing import MemberReportQuery

PAGE_SIZE = 20


def member_summary(batch: ClearingBatch, bank: str) -> dict:
    # Thành viên chỉ thấy nghĩa vụ của chính mình, không thấy vị thế của ngân hàng khác.
    return {
        "id": str(batch.id),
        "business_date": batch.business_date.isoformat(),
        "cycle_number": batch.cycle_number,
        "cutoff_at": batch.cutoff_at.isoformat(),
        "state": batch.state,
        "currency": "VND",
        "obligation": batch.obligations[bank],
        "settlement_reference": batch.settlement_reference,
        "mode": "LOCAL_DEMO",
    }


def member_batches(bank: str, limit: int, offset: int) -> list[dict]:
    with transaction() as session:
        return [member_summary(batch, bank) for batch in ClearingRepository(session).member_batches(bank, limit, offset)]


def member_batch(bank: str, identifier: UUID, *, page_offset: int | None = None) -> dict:
    # 1. Kỳ không có giao dịch của thành viên trả như không tồn tại, không lộ kỳ của ngân hàng khác.
    with transaction() as session:
        repository = ClearingRepository(session)
        batch = repository.get_batch(identifier)
        if bank not in batch.obligations:
            raise failure(404, "BATCH_NOT_FOUND", "Không tìm thấy kỳ bù trừ.")
        # 2. Chi tiết giao dịch của riêng thành viên, có chiều gửi/nhận và đối tác.
        limit = PAGE_SIZE + 1 if page_offset is not None else None
        rows = repository.batch_items(batch.id, bank, limit=limit, offset=page_offset or 0)
        transactions = [
            {
                "payment_id": str(item.payment_id),
                "message_id": item.message_id if item.source_bank == bank else None,
                "direction": "SENT" if item.source_bank == bank else "RECEIVED",
                "counterparty": item.destination_bank if item.source_bank == bank else item.source_bank,
                "amount": item.amount,
                "accepted_at": item.accepted_at.isoformat(),
                "sequence": item.sequence,
            }
            for item in (rows[:PAGE_SIZE] if page_offset is not None else rows)
        ]
        report = {**member_summary(batch, bank), "transactions": transactions}
        if page_offset is not None:
            report["has_more"] = len(rows) > PAGE_SIZE
        return report


def portal_report(bank: str, query: MemberReportQuery) -> dict:
    if query.batch_id is not None:
        return member_batch(bank, query.batch_id, page_offset=query.offset)
    batches = member_batches(bank, PAGE_SIZE + 1, query.offset)
    return {"items": batches[:PAGE_SIZE], "has_more": len(batches) > PAGE_SIZE}
