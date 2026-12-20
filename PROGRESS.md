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
- [x] Seat, SeatLegend
- [x] SeatMap chế độ khách: vừa khung, phóng/kéo, bản đồ thu nhỏ, phím mũi tên, aria-live
- [x] Hiệu ứng realtime: nhấp sáng 300ms, rung + toast khi 409, dải đang kết nối lại
- [x] SeatMap chế độ thu ngân (kéo chọn vùng, online/quầy giữ) và trình vẽ (onPaint, selection)
- [x] HoldTimer (2:00 cảnh báo, 0:30 nhấn mạnh, hết giờ), SummaryBar, LiveIndicator
- [x] Lib `realtime`: `SeatSocket` (snapshot + delta theo phiên bản, ping 25 s, đồng bộ lại 30 s, nối lại giãn cách, offline/online)
- [x] `/_ds`: Phòng 1/3/5 × khách/thu ngân/trình vẽ, giả realtime (nút "Người khác giữ 1 ghế", công tắc giả 409, tab kết nối)
  - API khác bản React (DOM, class `cb-*`, ARIA và chữ giữ nguyên):
    - Output đổi tên theo quy ước `onX` → `x`: `toggle`, `selectMany`, `limit`, `blocked`, `paint`. Riêng `toggle` trùng tên sự kiện DOM nên tắt luật lint một dòng.
    - Ghế có `id` (mã ổn định, UUID ở dữ liệu thật) tách khỏi `label` (chữ hiển thị `F7`); lời đọc, lời báo và thanh tóm tắt dùng `label`.
    - `SummaryBar` nhận đồng hồ bằng cách chiếu `<cb-hold-timer>` vào bên trong (thay prop `timer`).
    - `roomFromSnapshot` dựng phòng từ snapshot của gateway; `toSeatStatus/toSeatType/toHeldBy` ánh xạ mã backend.
    - SeatMap không tự mở WebSocket: màn chọn ghế (bước 4) nối `SeatSocket.watch()` vào `state` + `connection`.
    - Chế độ khách lúc chưa phóng đặt `touch-action: pan-y` trên khung (CSS thiết kế để `none`): vuốt dọc trên sơ đồ vẫn cuộn được trang trên điện thoại, chụm 2 ngón vẫn phóng. Đang phóng, thu ngân, trình vẽ giữ `none`.
    - Các component seat-map dùng `OnPush` (mọi trạng thái là signal).
  - Kiểm bằng Playwright (Phòng 3):
    - 390×844: cụm nút phóng không đè ghế nào (0/207); Phóng to ⇒ có bản đồ thu nhỏ; Tab vào ghế rồi → 10 lần ⇒ ghế F17 vẫn nằm trong khung; Vừa màn hình ⇒ bản đồ thu nhỏ ẩn.
    - 1440×900: không có cụm nút phóng, tỉ lệ 1.
    - Thu ngân: kéo qua 4 ghế trống ⇒ thêm 4 (2 → 6); kéo qua 12 ghế ⇒ chỉ thêm đến 8, có toast "Bạn chỉ chọn được tối đa 8 ghế mỗi lượt".
    - Cảm ứng 390×844 (CDP): vuốt dọc trên sơ đồ vừa khung cuộn trang 243px; đang phóng thì không cuộn trang; chụm 2 ngón phóng 0,33 → 1,33; vuốt ngang khi đang phóng kéo được sơ đồ.
    - Tương phản `.cb-seat__num, .cb-legend__item, .cb-summary__v, .cb-timer`: 116 phần tử mỗi theme, không phần tử nào dưới ngưỡng.
  - So với ảnh `03-chon-ghe.{phone,desktop,dang-ket-noi-lai.phone}.png` (chỉ phần sơ đồ, chú thích, thanh tóm tắt): sơ đồ trùng từng ghế, dải "Đang kết nối lại…", cụm nút phóng, chú thích và thanh tóm tắt khớp. Còn lệch thuộc khung trang, làm ở bước 4:
    - Điện thoại: trang `/_ds` có lề 24px nên sơ đồ nhỏ hơn ảnh một chút; thanh tóm tắt trong ảnh cố định ở đáy màn.
    - Máy tính: ảnh đặt chú thích dạng cột (`stack`) ở cột trái và thanh tóm tắt `floating`; `/_ds` để chú thích dưới sơ đồ, thanh tóm tắt không nổi.

## Bước 4 — booking-web (điện thoại 390 + máy tính 1440)
- [x] 1 · Trang chủ rạp (+ đang tải, ngày không có suất)
  - Chạy trên backend thật: cụm từ `/public/cinemas`, phim từ `/public/movies`, giờ chiếu từ `/public/showtimes?cinemaId&date` + số ghế còn từ `/booking/showtimes/availability`. `?cum=&ngay=` giữ trên địa chỉ (cụm lạ ⇒ cụm đầu; ngày hỏng/ngoài 7 ngày ⇒ hôm nay); đổi ngày/cụm liên tục thì chỉ lượt cuối được hiện.
  - Khác nguồn `.dc.html`:
    - Không đặt `data-theme="dark"` trên `.fl`: `<html>` đã `dark`, đặt lại thì `[data-theme="dark"]` của `tokens.css` khai lại `--brand` và che màu rạp của `applyBrand` (Hải Đăng hiện màu xanh). Trang tạm `PlaceholderPage` cũng đã bỏ.
    - Số ở tab "Đang chiếu" chỉ hiện khi lịch ngày đó đã tải xong (ảnh "đang tải" vẽ sẵn 4); ngày không có suất hiện `0`.
    - Nhóm định dạng xếp theo suất sớm nhất của nhóm; thẻ phim xếp theo suất sớm nhất trong ngày.
  - Kiểm bằng Playwright (Mây Xanh, ngày mai 21/12):
    - 390×844 và 1440×900 so với `01-trang-chu.phone/.desktop`: đầu trang, ô cụm rộng 320px, dải 7 ngày, tabs, lưới 1 cột / 2 cột (558px × 2) khớp.
    - Đang tải (hoãn `/public/showtimes` 3 giây) so với `01-trang-chu.dang-tai.phone`: 3 khung xương, `aria-busy`, nhãn "Đang tải lịch chiếu" khớp.
    - Ngày không có suất (Thủ Đức, T2 21/12) so với `01-trang-chu.khong-co-suat.phone`: khớp; nút "Xem CN · 20/12" về hôm nay, giữ cụm.
    - Phòng 3 Quận 1: chip 11:45 "Sắp hết" (còn 6), 13:45 "Hết vé" (nút bị tắt).
    - Bàn phím: Tra cứu vé → ô cụm → 7 chip ngày → tab đang chọn (mũi tên trái/phải đổi tab) → tên phim → phân loại tuổi (có chú giải nên nhận Tab) → chip giờ; mọi điểm dừng có vòng focus (ô cụm vẽ vòng ở khung `cb-field__control`). Enter trên chip giờ ⇒ `/suat/:id/chon-ghe`.
    - Tương phản `.cb-logo__name, .fl-link, .cb-date__*, .cb-tab, .cb-movie__*, .cb-showtime__*, .cb-state__*, .cb-field__label`: 79 phần tử (danh sách), 21 (Sắp chiếu), 21 (ngày trống), 21 (lỗi), 63 (Hải Đăng), không phần tử nào dưới ngưỡng.
    - Không tràn ngang ở 390px.
  - Chênh lệch còn lại so với ảnh:
    - Màu poster và nền mờ đầu trang vẽ theo băm tên phim: API không có `hue/art`, phim seed chưa có ảnh.
    - Chip ngày không khóa trước các ngày không có suất (muốn biết phải gọi lịch cả 7 ngày); bấm vào mới hiện trạng thái trống.
    - Dữ liệu seed khác ảnh (giờ, số ghế, nhóm định dạng, ngày khởi chiếu).
- [x] 2 · Chi tiết phim
  - Chạy trên backend thật: phim từ `/public/movies/{id}`; lịch ngày đang chọn = `/public/cinemas` + `/public/showtimes?cinemaId&date&movieId` từng cụm (song song) + `/booking/showtimes/availability`, tải song song với phim. `?ngay=` giữ trên địa chỉ (hỏng/ngoài 7 ngày ⇒ hôm nay); nút về `/?ngay=<ngày đang xem>`.
  - Khác nguồn `.dc.html`:
    - Không đặt `data-theme="dark"` trên `.fl` (cùng lý do màn 1).
    - "Định dạng" suy từ suất của ngày đang xem (API phim không có); ngày không có suất thì dòng này ẩn. Dòng thông tin rỗng (vd. phim không có diễn viên) bị bỏ.
    - `id` sai dạng UUID (backend trả 400) cũng hiện "Không tìm thấy phim", không hiện lỗi chung.
    - Có thêm trạng thái chưa có trong nguồn: đang tải (khung xương đầu trang + 2 thẻ cụm, nhãn "Đang tải lịch chiếu"), ngày không có suất (cùng chữ màn 1), lỗi + Thử lại.
  - Kiểm bằng Playwright (Mây Xanh, "Hành Tinh Cuối Cùng", ngày mai 21/12 và T3 22/12):
    - 390×844 và 1440×900 so với `02-chi-tiet-phim.phone/.desktop`: poster 116px / 220px, tiêu đề 28px / 44px, bảng thông tin cột nhãn 104px, cột 360px + lịch chiếu, thẻ cụm và vị trí các khối khớp (lệch ≤ 4px).
    - Đổi ngày cập nhật `?ngay=`, link về trang chủ và dòng "Định dạng".
    - Bàn phím: nút về → phân loại tuổi (có chú giải nên nhận Tab) → 7 chip ngày → chip giờ; mọi điểm dừng có vòng focus. Enter trên chip giờ ⇒ `/suat/:id/chon-ghe`.
    - Tương phản `.fl-micro, .fl-display, .fl-p, .fl-dl dt/dd, .fl-h2, .fl-cap, .cb-rating-desc, .cb-showtime__*, .cb-date__*, .cb-logo__name, .cb-state__*`: 51 phần tử (390 và 1440, 2 cụm), 40 (phim khác), 30 (ngày trống), 3 (không tìm thấy phim), 39 (Hải Đăng, chip ngày màu rạp `#d93b0c`), không phần tử nào dưới ngưỡng.
    - Không tràn ngang ở 390px; console chỉ có lỗi tải tài nguyên 404/400 của các id cố ý sai.
  - Chênh lệch còn lại so với ảnh:
    - Màu poster và nền mờ đầu trang vẽ theo băm tên phim (như màn 1).
    - Dữ liệu seed khác ảnh: Thủ Đức không có suất ngày thứ Hai nên 21/12 chỉ có 1 cụm (22/12 đủ 2 cụm); 21–22/12 phim này không có suất "Sắp hết/Hết vé/Ngừng bán"; nhóm định dạng xếp theo suất sớm nhất.
    - Chip ngày không khóa trước các ngày không có suất (như màn 1).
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
