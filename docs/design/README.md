# Bàn giao thiết kế Cinema Booking → Claude Code (Angular)

Đợt cuối của bản yêu cầu UI/UX (§11): token CSS, danh sách component kèm biến thể/trạng thái, ghi chú tương tác, và ảnh + nguồn của mọi màn đã thiết kế ở Đợt 1–5 (hướng B “Điện ảnh”).

## Trong thư mục có gì

| Đường dẫn | Nội dung | Ai đọc |
|---|---|---|
| `README.md` | Tệp này: cách đưa sang Claude Code, thứ tự làm, prompt mẫu | Bạn |
| `CLAUDE-snippet.md` | Quy ước để dán vào `CLAUDE.md` của repo `cinema-fe` | Claude Code |
| `PROGRESS.md` | Danh sách việc theo bước, để Claude Code tích dần | Cả hai |
| `tokens/tokens.css` | Biến CSS: màu (4 theme), chữ, khoảng cách, bo góc, đổ bóng, chuyển động + `@font-face` | Claude Code |
| `tokens/fonts/` | Plus Jakarta Sans (400–800) và JetBrains Mono, có bộ chữ tiếng Việt | — |
| `tokens/tokens.json` | Nguồn token, kèm ghi chú dùng cho từng token | Claude Code |
| `components/COMPONENTS.md` | 33 component: mục đích, props, màn nào dùng, gợi ý selector Angular | Claude Code |
| `components/<Tên>.md`, `index.d.ts` | Hướng dẫn và kiểu props từng component | Claude Code |
| `INTERACTIONS.md` | Realtime, đếm ngược, phóng sơ đồ ghế, quầy, soát vé, thương hiệu theo rạp | Claude Code |
| `screens/SCREENS.md` | Mọi màn: ảnh, nguồn, route gợi ý, thành phần chính | Claude Code |
| `screens/<app>/*.png` | 70 ảnh màn (điện thoại chụp 2x) | Bạn và Claude Code |
| `screens/source/*.dc.html`, `*.css` | Nguồn thiết kế dạng HTML: cấu trúc, khoảng cách, chữ, dữ liệu mẫu chính xác | Claude Code |
| `reference/react/` | Bản tham chiếu React của hệ thống thiết kế (DOM, class `cb-*`, hành vi) và `bundle.css` | Claude Code |
| `reference/docs/` | Tài liệu hệ thống thiết kế: giọng văn, màu theo rạp, sơ đồ ghế | Claude Code |
| `reference/specs/` | Bản sao bản yêu cầu UI/UX và bản thiết kế hệ thống (ngày 16/12/2026) | Claude Code |

Bản gốc để xem và bấm thử (Claude Code không mở được, chỉ để bạn đối chiếu):
- Canvas thiết kế Đợt 1–5: https://claude.ai/artifact/X8rYSdc8UAMQrUJP6ajS6x
- Hệ thống thiết kế: https://claude.ai/artifact/H3FjE3cu6jyRVEXjtyvDz6
- Bản yêu cầu và bản thiết kế hệ thống: bản gốc ở `cinema-be/docs/superpowers/specs/`, bản sao trong `reference/specs/`

## Đưa sang Claude Code — 5 bước

1. **Chép thư mục vào repo frontend:**
   ```bash
   mkdir -p ../cinema-fe/docs && cp -R docs/design-handoff ../cinema-fe/docs/design
   ```
   (chạy ở thư mục `cinema-be`; mọi đường dẫn bên dưới tính từ gốc `cinema-fe`, thư mục là `docs/design/`)
2. **Dán `docs/design/CLAUDE-snippet.md` vào cuối `cinema-fe/CLAUDE.md`.**
3. **Chép `docs/design/PROGRESS.md` ra gốc repo** (hoặc gộp vào `PROGRESS.md` bạn đang dùng).
4. **Bật Playwright MCP** để Claude Code tự mở app, chụp màn và so với ảnh thiết kế:
   ```bash
   claude mcp add playwright npx @playwright/mcp@latest
   ```
5. **Chạy lần lượt các prompt ở mục dưới, mỗi bước một phiên.** Xong bước nào thì `/clear` rồi sang bước sau — ngữ cảnh đã nằm trong spec, `CLAUDE.md` và `PROGRESS.md`. Bước lớn (3, 4, 6) nên bật chế độ lập kế hoạch (Shift+Tab) để duyệt kế hoạch trước khi code.

## Thứ tự làm và prompt mẫu

Thứ tự theo lộ trình code của bản thiết kế hệ thống: trang bán vé trước, quản trị sau.

### Bước 0 — Dựng workspace (bỏ qua nếu đã có)

```text
Đọc docs/design/README.md, docs/design/CLAUDE-snippet.md và mục 7.1 của
docs/design/reference/specs/2026-12-06-cinema-booking-design.md (workspace Angular, 3 ứng dụng + thư viện dùng chung). Dựng workspace cinema-fe: app booking-web,
cinema-admin, platform-admin; lib ui (hệ thống thiết kế), lib seat-map, lib api-client, lib realtime.
Chưa làm màn nào. Ghi kết quả vào PROGRESS.md.
```

### Bước 1 — Token và phông

```text
Làm PROGRESS.md bước 1. Đưa docs/design/tokens/tokens.css và fonts vào lib ui làm style toàn cục
của cả 3 app. booking-web mặc định data-theme="dark", hai app quản trị data-theme="light".
Port deriveBrand/applyBrand từ docs/design/reference/react/color.js sang TypeScript (lib ui/brand.ts)
kèm unit test: #2f80ed → brand #2073df, #f2542d → brand #d93b0c (cả theme dark và light).
Làm pipe vnd, duration, dayLabel, clock theo reference/react/util.js.
```

### Bước 2 — Component nền tảng

```text
Làm PROGRESS.md bước 2. Dựng các component nhóm "Nền tảng" trong docs/design/components/COMPONENTS.md
thành component Angular standalone trong lib ui, giữ nguyên DOM và class cb-* của
reference/react/*.jsx, CSS lấy từ reference/react/bundle.css. Làm trang /_ds trong booking-web
hiển thị mọi biến thể và trạng thái. Dùng Playwright MCP chụp /_ds ở theme dark và light, kiểm
tương phản, focus bàn phím, rồi ghi kết quả vào PROGRESS.md.
```

### Bước 3 — Sơ đồ ghế (quan trọng nhất)

```text
Làm PROGRESS.md bước 3. Dựng lib seat-map: Seat, SeatLegend, SeatMap (3 chế độ customer, cashier,
editor), HoldTimer, SummaryBar, LiveIndicator. Hành vi theo docs/design/INTERACTIONS.md §1–3 và
reference/react/seat.jsx (fit theo khung có chừa lề 48px cho nút phóng, chụm 2 ngón, bản đồ thu nhỏ,
phím mũi tên, aria-live, nhấp sáng 300ms, rung khi 409, dải kết nối lại). Dữ liệu vào là
room + state + connection như reference; WebSocket để lib realtime lo.
Thêm vào /_ds: Phòng 1, 3, 5 với dữ liệu makeRoom/sampleState. So với ảnh
docs/design/screens/booking-web/03-chon-ghe.*.png bằng Playwright MCP (390×844 và 1440×900).
```

### Bước 4 — booking-web (Đợt 2)

Chạy một lần cho mỗi nhóm màn: 1–3, rồi 4–6 + cổng thử nghiệm, rồi 7–10.

```text
Làm PROGRESS.md bước 4, các màn <1, 2, 3>. Mỗi màn đọc dòng tương ứng trong
docs/design/screens/SCREENS.md, nguồn docs/design/screens/source/<tệp>.dc.html (+ flow.css, dir-b.css)
và ảnh trong docs/design/screens/booking-web/. Một component cho cả điện thoại và máy tính
(đổi bố cục ở ≥ 960px như flow.css). Có đủ trạng thái đang tải / trống / lỗi.
Tự kiểm: chạy app, Playwright MCP mở từng route ở 390×844 và 1440×900, chụp, đặt cạnh ảnh thiết kế,
liệt kê chênh lệch (bố cục, khoảng cách, chữ, màu), sửa đến khi khớp, ghi vào PROGRESS.md.
```

### Bước 5 — Quầy, vé in, soát vé (Đợt 3)

```text
Làm PROGRESS.md bước 5: màn Bán tại quầy (d3-Pos, pos.css; 1366×768 và 1920×1080), Vé in 80 mm
(d3-Print, in bằng window.print với @page 80mm), Soát vé (d3-Gate, gate.css; camera quét liên tục,
kết quả phủ 1,5 giây). Hành vi: docs/design/INTERACTIONS.md §5–6. Phím tắt F2/Enter/Esc chỉ gắn
trong màn Quầy. So với ảnh docs/design/screens/cinema-admin/ban-tai-quay.*, ve-in-80mm, soat-ve.*.
```

### Bước 6 — cinema-admin (Đợt 4)

```text
Làm PROGRESS.md bước 6, các màn <Đăng nhập, Tổng quan, Lịch chiếu>. Khung chung theo d4-Nav, d4-Top
và admin.css; menu ẩn/hiện theo vai trò. Từng màn theo docs/design/screens/SCREENS.md mục
cinema-admin, nguồn d4-*.dc.html, ảnh docs/design/screens/cinema-admin/. Trạng thái chung theo
d5-State (đang tải, trống, lỗi, mất mạng, không có quyền, hết phiên, kết nối lại). Tự kiểm ở 1440×900.
```
Lặp lại với: Phim + Cụm rạp & Phòng chiếu + Trình vẽ sơ đồ ghế; rồi Bảng giá + Đơn hàng + Nhân viên + Cài đặt rạp.

### Bước 7 — platform-admin và nút vặn sự cố (Đợt 5)

```text
Làm PROGRESS.md bước 7: platform-admin (d5-Tenants, d5-TenantNew, d5-Tenant; platform.css, màu tím
của nền tảng) và trang nút vặn của cổng thanh toán thử nghiệm (d5-Chaos). Kiểm tên miền con theo
SCREENS.md. So với ảnh docs/design/screens/platform-admin/ và payment-mock/.
```

## Vòng tự kiểm (dùng lại ở mọi bước)

Thêm câu này vào cuối prompt khi cần Claude Code kiểm kỹ hơn:

```text
Trước khi báo xong: chạy app, dùng Playwright MCP mở route ở đúng kích thước khung của ảnh thiết kế,
chụp màn, so với ảnh trong docs/design/screens/, sửa mọi chênh lệch nhìn thấy được, kiểm Tab/Enter/
phím mũi tên và tương phản, rồi cập nhật PROGRESS.md (đã làm, còn lệch gì, vì sao).
```

## Những quyết định đã chốt trong thiết kế

- Hướng **B “Điện ảnh”** cho booking-web; trang quản trị nền sáng, soát vé và nút vặn sự cố nền tối.
- Vé điện tử: **một QR cho cả đơn**, có “Tách thành 2 vé” để lướt từng vé. Vé in: mỗi ghế một vé.
- Ghế đôi tính là **1 ghế, 2 chỗ** (đếm “ghế” theo đơn vị bán).
- Cổng thanh toán thử nghiệm: nền sáng trung tính, không giống cổng thật nào.
- platform-admin dùng màu tím `#6550d8` để không nhầm với trang quản trị của một rạp.
- Phông Plus Jakarta Sans (có số cố định độ rộng) thay Be Vietnam Pro.

## Lưu ý

- Ảnh là bản chụp tĩnh; tương tác (hover, kéo, đếm ngược, hiệu ứng realtime) xem ở canvas và `INTERACTIONS.md`.
- Dữ liệu trong ảnh là dữ liệu mẫu §12 (giả tưởng). Email mẫu dùng `@example.com`.
- `reference/react/` là tài liệu tham chiếu, không đưa vào bundle của app.
