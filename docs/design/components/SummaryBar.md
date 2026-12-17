# SummaryBar

Thanh tóm tắt cố định dưới đáy màn Chọn ghế và Thanh toán: ghế đã chọn, đồng hồ, tổng tiền, nút Tiếp tục.

- Người dùng cung cấp: `seats` (mã ghế hoặc đối tượng ghế), `total`, `timer` (một HoldTimer), `actionLabel`, `onAction`, `loading`.
- Điện thoại: 2 hàng (ghế + đồng hồ / tổng + nút). Khung ≥ 720px: 1 hàng. `floating` cho máy tính (bo góc, cách mép).
- Chưa chọn ghế: "Chưa chọn ghế", nút tắt.
- Mẫu "thanh dưới cố định" giữ nguyên khi làm app mobile.
- `actionHref`: nút Tiếp tục điều hướng sang bước sau bằng thẻ `<a>` thay cho `onAction`.
