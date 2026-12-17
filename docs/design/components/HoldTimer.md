# HoldTimer

Đồng hồ giữ ghế 10:00 bắt đầu từ ghế đầu tiên, hiện cố định trong thanh tóm tắt và trang thanh toán.

- Người dùng cung cấp: `expiresAt` (mốc thời gian từ server — đồng hồ tự chạy) hoặc `seconds` (tự điều khiển), `onExpire` để mở hộp thoại "Hết thời gian giữ ghế".
- Còn ≤ 2:00: `warning`. Còn ≤ 0:30: `danger` + nhịp nháy viền + rung nhẹ trên điện thoại (`vibrate`). Hết: biểu tượng đồng hồ cát.
- Số dùng tabular-nums nên không nhảy. Trình đọc màn hình chỉ được báo ở các mốc, không đọc mỗi giây.
- Bấm thêm ghế không gia hạn — luôn lấy `expiresAt` từ server, không tự cộng.
