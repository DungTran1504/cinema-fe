## Giao diện — theo bộ bàn giao thiết kế

Nguồn sự thật về giao diện: `docs/design/` (bàn giao từ Claude Design, 16/12/2026). Đọc `docs/design/README.md` trước khi làm màn mới.

**Quy tắc**
- Màu, chữ, khoảng cách, bo góc, đổ bóng, thời lượng hiệu ứng: **chỉ dùng biến CSS** trong `docs/design/tokens/tokens.css` (`var(--surface)`, `var(--space-4)`, `var(--duration-seat)`…). Không viết mã màu hay px rời rạc cho những thứ đã có token.
- Theme bằng `data-theme` (`dark` cho booking-web, `light` cho quản trị). Màu từng rạp: `applyBrand(color)` khi tải cấu hình rạp, không hardcode màu thương hiệu.
- Component dùng chung nằm trong lib `ui` và lib `seat-map`, selector `cb-*`, giữ DOM + class `cb-*` như `docs/design/reference/react/*.jsx`, CSS từ `reference/react/bundle.css`. Không nhúng React.
- Mỗi màn có ảnh và nguồn trong `docs/design/screens/` (xem `SCREENS.md`); làm xong phải so với ảnh ở đúng kích thước khung (điện thoại 390×844, máy tính 1440×900, quầy 1366×768 và 1920×1080) bằng Playwright MCP.
- Hành vi realtime, đếm ngược, phóng sơ đồ ghế, quầy, soát vé: theo `docs/design/INTERACTIONS.md`.
- Tiếng Việt, xưng “bạn”; tiền `75.000 ₫`, giờ `19:30`, ngày `T7 · 12/12`. Dùng pipe `vnd`, `duration`, `dayLabel`, `clock`.
- Truy cập: điều khiển thật (`button`, `a`, `input` + `label`), focus thấy rõ (`--focus-ring`), vùng chạm ≥ 44px trên điện thoại, không phân biệt trạng thái chỉ bằng màu, tôn trọng `prefers-reduced-motion`.
- Cập nhật `PROGRESS.md` sau mỗi màn: đã làm gì, còn lệch gì so với ảnh, vì sao.
