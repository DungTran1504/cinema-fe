# ErrorState

Khung lỗi với lời giải thích và cách thoát: lỗi tải, mất mạng, không có quyền, phiên đăng nhập hết hạn, không tìm thấy rạp.

- Người dùng cung cấp: `kind` (`error`, `offline`, `forbidden`, `session`, `notfound`) để có sẵn câu chữ; ghi đè `title`, `description`, `icon` cho trạng thái riêng ("Rạp tạm ngưng bán vé online", "Suất đã ngừng bán"); `onRetry` hoặc `actions`.
- Câu chữ nói điều gì xảy ra và bạn làm gì tiếp, không đổ lỗi cho người dùng, không hiện mã lỗi kỹ thuật cho khách.
