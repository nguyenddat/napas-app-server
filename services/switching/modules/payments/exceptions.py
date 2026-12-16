from fastapi import HTTPException

PUBLIC_REASONS = {
    "SOURCE_NOT_ACTIVE": "Ngân hàng gửi chưa hoạt động.",
    "RECEIVER_NOT_ACTIVE": "Ngân hàng nhận chưa hoạt động.",
    "RECEIVER_NOT_CONNECTED": "Ngân hàng nhận chưa kết nối.",
    "AML_AMOUNT_LIMIT": "Vượt hạn mức giá trị lệnh.",
    "AML_VELOCITY_LIMIT": "Vượt số lệnh cho phép trong khoảng thời gian.",
    "ACCOUNT_NOT_FOUND": "Không tìm thấy tài khoản nhận.",
    "ACCOUNT_LIMIT_EXCEEDED": "Tài khoản nhận vượt hạn mức.",
    "BANK_RESULT_UNKNOWN": "Chưa nhận được kết quả từ ngân hàng nhận.",
}


def failure(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status, detail={"code": code, "message": message})
