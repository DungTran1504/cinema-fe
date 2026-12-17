# Drawer

Ngăn kéo chi tiết bên phải ở trang quản trị: chi tiết đơn hàng (khách, vé, thanh toán, lịch sử trạng thái), chi tiết rạp.

- Người dùng cung cấp: `title`, `subtitle`, nội dung (dùng `.cb-section-title`, `.cb-dl`, `.cb-history` có sẵn trong stylesheet), `footer` cho hành động.
- Rộng 480px; trên điện thoại chiếm hết chiều ngang.
- Bảng phía sau vẫn giữ dòng đang chọn (`selectedId`) để biết đang xem đơn nào.
