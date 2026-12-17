# StatusBadge

Nhãn trạng thái dạng viên thuốc: biểu tượng + chữ + màu, có sẵn bộ trạng thái của đơn hàng, suất chiếu, vé, rạp, kênh bán.

- Người dùng cung cấp: `status` (khóa trong `Cinema.STATUSES`: `pending_payment`, `paid`, `expired`, `cancelled`, `refunded`, `paid_no_seat`, `draft`, `on_sale`, `closed`, `show_cancelled`, `checked_in`, `not_checked`, `active`, `locked`, `online`, `counter`) — hoặc `tone` + `icon` + chữ tự đặt.
- Không tạo thêm màu; chỉ 6 sắc: trung tính, `success`, `warning`, `danger`, `info`, `brand`.
