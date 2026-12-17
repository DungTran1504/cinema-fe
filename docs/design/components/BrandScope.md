# BrandScope

Bọc một vùng giao diện bằng màu thương hiệu của một rạp: từ 1 màu nhập, suy ra `brand`, `brand-hover`, `on-brand`, `brand-soft`, `brand-ink`, `focus-ring` đạt WCAG AA trên nền của chế độ đang dùng.

- Người dùng cung cấp: `color` (hex rạp cấu hình), `mode` tùy chọn (mặc định đọc từ `html[data-theme]`).
- Dùng ở Cài đặt rạp ("xem trước trang bán vé ngay khi đổi") và khi một trang hiển thị nhiều rạp (platform-admin).
- Toàn trang `booking-web`: gọi `Cinema.applyBrand(color, mode)` một lần lên `:root` thay vì bọc.
- Thuật toán ở mục "Thương hiệu theo rạp"; Angular port nguyên hàm `deriveBrand` (OKLCH, không phụ thuộc thư viện).
