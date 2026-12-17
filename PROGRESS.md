# PROGRESS — giao diện cinema-fe

Đánh dấu `[x]` khi xong và đã so với ảnh trong `docs/design/screens/`. Ghi chênh lệch còn lại ngay dưới mục.

## Bước 0 — Workspace
- [x] Workspace Angular `cinema-fe`: app booking-web, cinema-admin, platform-admin; lib ui, seat-map, api-client, realtime

## Bước 1 — Token và phông
- [x] `tokens.css` + fonts là style toàn cục của 3 app; theme mặc định đúng từng app
- [x] `brand.ts` (deriveBrand, applyBrand) + unit test 2 rạp mẫu
- [x] Pipe `vnd`, `duration`, `dayLabel`, `clock`
  - Thêm pipe `time` (giờ suất chiếu `19:30`), ngoài 4 pipe của bộ bàn giao.
  - Mọi ngày giờ tính theo giờ Việt Nam (UTC+7 cố định), không theo múi giờ của máy; `npm run test:tz` chạy lại test ở giờ Mỹ để bắt lỗi này.
  - `clock` làm tròn lên số giây lẻ (vừa giữ ghế hiện `10:00`), âm thì `00:00`.
  - `applyBrand` bỏ qua màu không hợp lệ (không ghi biến CSS, trả `null`).
  - Khác `color.js` gốc: màu sát đen/trắng (`#000000`, `#ffffff`, vàng rất nhạt…) bản gốc trả `undefined`/`#NaNNaNNaN`; bản TS dò độ sáng từ mép khoảng 0.08–0.97 nên luôn ra màu đạt AA. Có test lưới 216 màu × 2 theme. 2 rạp mẫu vẫn khớp `tokens.css`.

## Bước 2 — Component nền tảng (lib ui)
- [x] Icon, Button, TextField, Select, Switch, Tabs
- [x] StatusBadge, AgeRating, Skeleton, EmptyState, ErrorState
- [x] Toast, Dialog, Drawer, BottomSheet, BrandScope
- [x] Trang `/_ds` hiển thị mọi biến thể (dark + light)
  - API khác bản React (DOM và class `cb-*` giữ nguyên): TextField/Select là một khung (`cb-text-field`, `cb-select`) chiếu ô gốc `input|textarea|select[cbInput]`, nên `formControlName`, `autocomplete`, `inputmode` dùng như thường; nút chỉ có icon khai `iconOnly`; ErrorState hiện nút Thử lại bằng `showRetry`; Toast gọi qua `ToastService` (vùng `cb-toast-region` đặt sẵn ở 3 app); output đóng của lớp phủ và toast tên `dismiss` (tên `close` trùng sự kiện DOM).
  - Dialog ẩn khối thân khi không có nội dung (`.cb-dialog__body` có margin-top).
  - `BrandScope` gỡ màu cũ trước khi áp màu mới (`clearBrand`), tự suy lại khi đổi theme.
  - Kiểm bằng Playwright ở 1440×900 và 390×844, theme tối và sáng:
    - Tương phản: 122 phần tử chữ mỗi theme, không phần tử nào dưới 4,5:1 (3:1 với chữ lớn).
    - Bàn phím: 15 lần Tab đều có vòng focus. Dialog mở bằng Enter thì focus vào nút Đóng, Tab xoay vòng trong hộp, Esc trả focus về nút mở.
    - Không tràn ngang ở 390px.
  - Chưa so được với ảnh thiết kế vì bộ bàn giao không có ảnh riêng cho component, chỉ có ảnh màn hình (so ở bước 3–4).

## Bước 3 — Sơ đồ ghế (lib seat-map)
- [ ] Seat, SeatLegend
- [ ] SeatMap chế độ khách: vừa khung, phóng/kéo, bản đồ thu nhỏ, phím mũi tên, aria-live
- [ ] Hiệu ứng realtime: nhấp sáng 300ms, rung + toast khi 409, dải đang kết nối lại
- [ ] SeatMap chế độ thu ngân (kéo chọn vùng, online/quầy giữ) và trình vẽ (onPaint, selection)
- [ ] HoldTimer (2:00 cảnh báo, 0:30 nhấn mạnh, hết giờ), SummaryBar, LiveIndicator

## Bước 4 — booking-web (điện thoại 390 + máy tính 1440)
- [ ] 1 · Trang chủ rạp (+ đang tải, ngày không có suất)
- [ ] 2 · Chi tiết phim
- [ ] 3 · Chọn ghế (+ đang kết nối lại, rạp Hải Đăng)
- [ ] 4 · Thông tin & thanh toán
- [ ] Cổng thanh toán thử nghiệm (payment-mock)
- [ ] 5 · Đang xác nhận (+ quá 30 giây)
- [ ] 6 · Vé điện tử
- [ ] 7 · Thanh toán thất bại / đã hủy
- [ ] 8 · Không giữ được ghế
- [ ] 9 · Tra cứu vé
- [ ] 10 · Trạng thái đặc biệt (ngừng bán, hết vé, tạm ngưng online, không tìm thấy rạp, lỗi mạng)

## Bước 5 — Quầy và cửa phòng chiếu
- [ ] Bán tại quầy 1366×768 và 1920×1080 (tiền mặt, thẻ, đã thanh toán)
- [ ] Vé in 80 mm
- [ ] Soát vé: đang quét, hợp lệ, 4 lý do không hợp lệ, nhập mã tay

## Bước 6 — cinema-admin (1440)
- [ ] Khung chung: thanh bên theo vai trò, thanh trên
- [ ] Đăng nhập
- [ ] Tổng quan
- [ ] Lịch chiếu (+ tạo suất, trùng giờ, mở bán hàng loạt)
- [ ] Phim (+ sửa)
- [ ] Cụm rạp & Phòng chiếu
- [ ] Trình vẽ sơ đồ ghế (+ phòng mới)
- [ ] Bảng giá
- [ ] Đơn hàng (+ ngăn kéo chi tiết)
- [ ] Nhân viên (+ mời)
- [ ] Cài đặt rạp (xem trước màu)
- [ ] Trạng thái chung: đang tải, trống, lỗi, mất mạng, không có quyền, hết phiên, kết nối lại

## Bước 7 — platform-admin và nút vặn sự cố
- [ ] Danh sách rạp
- [ ] Tạo rạp mới (kiểm tên miền con)
- [ ] Chi tiết rạp (merchant, khóa/mở)
- [ ] Nút vặn sự cố (payment-mock)
