# Toast

Thông báo nhanh tự ẩn sau 4 giây — "Ghế F7 vừa có người khác chọn", "Đã cập nhật sơ đồ ghế", "Bạn chỉ chọn được tối đa 8 ghế mỗi lượt".

- Đặt trong `ToastRegion` (trên cùng giữa màn hình, trên cả hộp thoại). Tối đa 3 cái cùng lúc.
- Người dùng cung cấp: `tone`, `title`, `message`, `action` + `onAction` (vd. "Thử lại"), `onClose`, `duration` (0 = không tự ẩn).
- Màu chỉ ở biểu tượng; không dùng viền màu bên trái. `danger` dùng `role="alert"`, còn lại `status`.
