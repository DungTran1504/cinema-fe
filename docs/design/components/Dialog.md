# Dialog

Hộp thoại chặn: xác nhận thao tác khó hoàn tác (Khóa rạp, Hủy suất) hoặc báo sự kiện buộc khách phải làm lại ("Hết thời gian giữ ghế" + Chọn lại).

- Người dùng cung cấp: `tone` (`warning`, `danger`, `success`, `info`), `title` (câu nói chuyện gì xảy ra), `description` (hệ quả + bước tiếp), `actions` (nút chính ở phải), `dismissible={false}` khi khách bắt buộc phải chọn.
- `danger`/`warning` dùng vai trò `alertdialog`. Esc đóng nếu được phép; focus quay lại nút đã mở.
- Không dùng hộp thoại cho thông báo không cần quyết định — dùng Toast.
