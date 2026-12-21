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
- [x] 3 · Chọn ghế (+ đang kết nối lại, rạp Hải Đăng)
  - Chạy trên backend thật: đầu trang từ `/public/showtimes/{id}`; sơ đồ REST `/booking/showtimes/{id}/seats` vẽ trước, có snapshot WebSocket thì theo WebSocket (snapshot + delta). Chưa có snapshot WS thì 5 giây đầu vẫn hiện "Trực tiếp" (ân hạn), quá 5 giây mới hiện dải vàng. Trực tiếp → rớt → trực tiếp lại ⇒ toast `Đã cập nhật sơ đồ ghế` một lần. Chip đổi suất = `/public/showtimes?cinemaId&date&movieId` + `availability`.
  - Lượt giữ: ghế cập nhật ngay, gọi API nối đuôi (bấm nhanh nhiều ghế chỉ tạo một lượt giữ); đồng hồ theo `expiresAt` của server; lượt giữ lưu `localStorage` theo suất (`cb-hold:<id>`) nên tải lại hay quay lại từ màn 4 vẫn là ghế của tôi, đồng hồ chạy tiếp. Bỏ ghế cuối = nhả cả lượt giữ. Đổi suất (chip) thì nhả lượt giữ rồi điều hướng; nút quay lại (`Quay lại chọn suất` / `Đổi phim`) thì giữ. Màn 4 tạm ở `/suat/:id/thanh-toan` (bước 4b).
  - Khác nguồn `.dc.html`:
    - Không đặt `data-theme` trên `.dirB` (cùng lý do màn 1).
    - Điện thoại: hàng chip cuộn ngang khi nhiều suất; tự cuộn suất đang xem vào giữa một lần mỗi suất, nhãn ngày dính trái (điện thoại không hiện ngày ở chỗ khác).
    - Chip suất đang xem đếm ghế còn theo sơ đồ sống (như `left` của nguồn), các chip khác theo `availability`. Chip suất đang xem luôn là link (kể cả khi hết ghế).
    - Ghế vừa 409 hiện "đang giữ" tới khi realtime báo ghế đó không còn trống; sau đó theo realtime (lượt giữ người kia hết hạn thì trống lại).
    - Có thêm trạng thái chưa có trong nguồn: đang tải (khung xương đầu trang, chip, sơ đồ), không tìm thấy suất (404/400, nút `Về trang chủ rạp`), lỗi + Thử lại. Ngừng bán (`salesStatus ≠ ON_SALE` hoặc giữ ghế bị `SALES_CLOSED`) giữ đầu trang + chip, thay sơ đồ bằng `cb-empty-state icon="lock"` chữ `d2-Special` kind `stopped`, nút `Xem suất khác` → `/phim/<id>?ngay=`; màn 10 đầy đủ ở bước 4c.
  - Kiểm bằng Playwright (Mây Xanh Quận 1 Phòng 3 suất 22:15 ngày 21/12; Hải Đăng Phòng 3 09:45):
    - 390×844 so với `03-chon-ghe.phone`: hero 196px, hàng chip 59px, sơ đồ 320px (+viền), chú thích, thanh tóm tắt 121px dính đáy (chạm đáy 844) khớp. 1440×900 so với `.desktop`: aside 440px (poster 150px, h1 40px, chip, chú thích dọc ở đáy), `Chọn ghế` + câu tối đa ghế, sơ đồ 620px, thanh nổi 74px khớp.
    - Giữ ghế thật: bấm 2 ghế ⇒ 1 `POST /holds` + 1 `POST /holds/:id/seats`, đồng hồ `10:00` rồi đếm; `curl GET /holds/:id` (X-Tenant + X-Hold-Token) ⇒ ACTIVE, 2 `seatIds`. Tải lại ⇒ vẫn 2 ghế của tôi, đồng hồ chạy tiếp.
    - Tab thứ hai (ngữ cảnh riêng): ghế tab 1 vừa giữ nhấp sáng (`cb-seat--flash`) rồi thành "đang giữ" — nhưng tới qua đồng bộ 30 giây, **không phải delta**: ở Compose hiện tại booking-service không phát delta (xem dưới).
    - Đang kết nối lại (`docker compose stop realtime-gateway`): dải vàng khớp `03-chon-ghe.dang-ket-noi-lai.phone`; bấm ghế trống bị chặn (không gọi API, trình đọc màn hình báo), bỏ ghế của mình vẫn được. `start` lại ⇒ ~13 giây sau lệnh (gateway tự khởi động ~7 giây) về `Trực tiếp`, toast `Đã cập nhật sơ đồ ghế` đúng 1 lần.
    - 409 bằng route giả (`page.route('**/api/v1/booking/holds')` trả `SEAT_UNAVAILABLE`): ghế có `cb-seat--shake`, toast `Ghế A5 vừa có người khác chọn`. 409 thật đã có test ở Task 9.
    - Hết giờ (`page.clock.install()`, tua `10:01`): dialog `Hết thời gian giữ ghế`, không có nút Đóng, focus ở `Chọn lại`, Esc không đóng; `Chọn lại` ⇒ `DELETE /holds/:id`, không còn ghế của tôi.
    - Giới hạn: bấm liền 8 ghế ⇒ 1 lượt giữ + 7 lần thêm; ghế thứ 9 ⇒ toast `Bạn chỉ chọn được tối đa 8 ghế mỗi lượt`, không gọi API.
    - Hải Đăng 390 so với `03-chon-ghe.rap-hai-dang.phone`: `--brand` `#d93b0c` (cả `<html>` và `.dirB`), ghế đang chọn + nút Tiếp tục màu rạp, khớp.
    - Bàn phím: Tab đi nút quay lại → phân loại tuổi → chip → đúng một ghế (`tabindex=0`); mũi tên di chuyển; Enter giữ ghế; Tab tới `Tiếp tục`, Enter ⇒ trang tạm `thanh-toan`.
    - Tương phản `.cb-seat__num, .cb-legend__item, .cb-summary__v, .cb-summary__k, .cb-timer, .cb-showtime__time, .cb-showtime__meta, .cb-live` + chữ đầu trang (`.seats-micro, .seats-title, .seats-meta, .seats-day`, `Đổi phim`, `Chọn ghế`, câu tối đa ghế): 121 phần tử (Mây Xanh 390), 124 (1440), 232 (Hải Đăng 390), không phần tử nào dưới ngưỡng. Không tràn ngang ở 390px.
    - Đã nhả mọi lượt giữ tạo khi kiểm; 3 suất đã chạm về đúng số ghế seed.
  - Chênh lệch còn lại so với ảnh:
    - Màu poster và nền mờ đầu trang vẽ theo băm tên phim (như màn 1).
    - Dữ liệu seed khác ảnh (phim, giờ, số suất trong ngày, ghế đã bán).
  - Phát hiện ở backend (chưa sửa, ngoài phạm vi FE): Compose local không có delta realtime. Mỗi lần giữ/bỏ ghế `booking_publish_failures_total` tăng 1, Redis không nhận `PUBLISH seat:*` (nghe `PSUBSCRIBE` thấy rỗng), không có log WARN ⇒ nghi `SeatChangePublisher` bỏ qua ở nhánh `!guard.available()` (cầu dao `RedisGuard` mở; chưa rõ lời gọi nào bật, các `guard.call` không ghi log). FE vẫn đúng nhờ đồng bộ 30 giây + `resync` sau 409.
  - Sửa sau review (20/12): (1) đồng hồ giữ ghế không phụ thuộc giờ máy — `ServerClock` + `serverTimeInterceptor` (`@cinema/api-client`) đo độ lệch từ header `Date`, `expiresAt` đổi sang giờ máy; khôi phục chỉ tin `status` của server (máy nhanh 20 phút: đồng hồ `09:58` sau 2,5 giây, tải lại vẫn khôi phục). (2) Đổi ngày/cụm ở màn 1–2 không cuộn về đầu trang (`scroll: 'manual'` khi đồng bộ query; 390px: `scrollY` 375 → 375).
  - Sửa minor sau review (PR cinema-fe#6, 20/12): (1) bấm ghế sau khi khôi phục lỗi mạng thì đối soát lượt giữ đã lưu trước (ACTIVE ⇒ nhận lại rồi thêm ghế; hết hạn/403/404 ⇒ tạo mới; vẫn lỗi ⇒ hoàn tác + toast), không để lượt giữ cũ mồ côi. (2) Thử lại ở màn 1–3 tải lại cả thông tin rạp nếu lần đầu lỗi; bỏ dấu " · " thừa khi chưa có tên rạp. (3) Vào màn Chọn ghế dọn khoá `cb-hold:*` hỏng hoặc hết hạn quá 1 giờ. (4) Đổi suất giữ đầu trang + chip khi đang tải (focus không rơi về `body`); sơ đồ → ngừng bán thì focus về chip suất đang xem; `main` có `aria-busy` khi là khung xương. (5) Test mức trang: nhả lượt giữ khi đổi suất, ctrl/meta-click và chip suất hiện tại không nhả, huỷ màn đóng feed + dọn hẹn giờ ân hạn. (6) `api-client` mã hoá tham số đường dẫn. (7) Lời gọi lượt giữ treo quá 15 giây coi như mất mạng, hàng đợi chạy tiếp. (8) `seed-dev` tạo nốt suất còn thiếu của ngày và bán mẫu theo sơ đồ thật, lần chạy lỗi giữa chừng thì lần sau bù.
- [x] 4 · Thông tin & thanh toán (bước 4b)
  - Route `/suat/:id/thanh-toan` (`:id` là suất, như 4a): đơn chỉ có khi bấm Thanh toán. Lượt giữ đọc từ `cb-hold:<suất>`; `GET /holds/:id` ⇒ ACTIVE dùng tiếp; `CONVERTED` + đơn đã lưu chờ trả ⇒ điền sẵn người nhận, đồng hồ theo hạn thanh toán của đơn; đơn đã xong ⇒ sang màn của đơn; còn lại ⇒ hộp thoại hết giờ (chữ màn 3).
  - Tạo đơn: `returnUrl = <origin>/don/{orderId}/xac-nhan` (cinema-be#22 thay `{orderId}`), email trống gửi `null`; lưu `cb-order:<mã đơn>` (holdToken, xoá sau giờ chiếu 12 giờ) rồi chuyển hẳn sang `payUrl`. Trang về từ bfcache (Back từ cổng) bật lại nút và tải lại lượt giữ.
  - Lỗi form tự đặt (thiết kế không có): `Bạn nhập họ tên nhé`, `Họ tên tối đa 100 ký tự`, `Số điện thoại gồm 10 số, bắt đầu bằng 0`, `Email chưa đúng dạng, ví dụ ban@email.com`; hiện khi rời ô hoặc khi bấm gửi, focus ô lỗi đầu.
  - Kiểm bằng Playwright (Mây Xanh Quận 1, suất 09:45 ngày 22/12, giữ 2 ghế VIP qua API rồi gắn `cb-hold`): 390×844 và 1440×900 khớp `04-thanh-toan.phone/.desktop` (chỉ khác dữ liệu). Tab: nút về → Họ tên → SĐT → Email → lựa chọn cổng → tóm tắt → nút Thanh toán. Enter trong ô SĐT khi trống ⇒ 2 lỗi, focus Họ tên, `aria-describedby` trỏ lời nhắc. Điền + Enter ⇒ cổng đúng mã đơn + `Vé xem phim · 2 ghế`; Back ⇒ màn 4 điền sẵn, đồng hồ `14:58` (hạn thanh toán), bấm lại ⇒ cùng `paymentId`. Tương phản thấp nhất 4,59 (nút màu rạp). Không tràn ngang ở 390.
  - Chênh lệch: trên điện thoại khối tóm tắt đứng trước form (CSS `order`, như nguồn) nhưng thứ tự Tab theo DOM (form trước).
- [x] Cổng thanh toán thử nghiệm (payment-mock, cinema-be#22): `pay.html` theo `d2-Gateway`, bản sao token/phông/bundle/flow; 390 + 1440 khớp `payment-mock/cong-thanh-toan.*` (khác dữ liệu); Tab qua 3 nút; tương phản ≥ 6,66; giao dịch đã xong hiện kết quả + `Quay về trang của rạp`.
- [x] 5 · Đang xác nhận (+ quá 30 giây) (bước 4b)
  - `/don/:id/xac-nhan`: đọc `cb-order:<mã đơn>` (không có ⇒ `Không mở được đơn trên trình duyệt này` + `Tra cứu vé`), `OrderPoller` hỏi `GET /orders/:id` mỗi 2 giây, quá 30 giây đổi lời (`Thanh toán đang được xác nhận` + nút `Tra cứu vé bằng mã đơn` → `/tra-cuu?ma=<mã>`) và giãn 5 giây; không chồng lời gọi; tab ẩn thì dừng, hiện lại hỏi ngay; lỗi mạng im lặng hỏi tiếp; 403/404 dừng. `PAID`/`PAID_NO_SEAT`/`REFUNDED` ⇒ `/ve`, `CANCELLED`/`EXPIRED` ⇒ `/that-bai` (thay lịch sử). Thẻ là `section role=status` (bản mẫu là link mô phỏng).
  - Kiểm bằng Playwright (đơn thật chờ trả): 390 + 1440 khớp `05-dang-xac-nhan.phone/.desktop`, 31 giây sau khớp `05-dang-xac-nhan.qua-30-giay.phone` (16 lần hỏi trong ~31 giây). Cổng `Thanh toán thành công` ⇒ màn 5 ⇒ `/ve` sau ~2,4 giây; `Thanh toán thất bại` ⇒ `/that-bai` (trang tạm 4c). Chữ dùng cùng token với màn 4 (tương phản đã đo ≥ 8).
- [x] 6 · Vé điện tử (bước 4b)
  - `/don/:id/ve`: đọc `cb-order:<mã đơn>` (không có hoặc 403/404 ⇒ `Không mở được đơn trên trình duyệt này` + `Tra cứu vé`), `GET /orders/:id` một lần. `PAID` ⇒ vé; chờ trả ⇒ `/xac-nhan`, hủy/hết hạn ⇒ `/that-bai` (thay lịch sử); `PAID_NO_SEAT`/`REFUNDED` ⇒ trang tạm `Không giữ được ghế` (màn 8 ở 4c). Mất mạng ⇒ `cb-error-state` offline + Thử lại. Đang tải ⇒ khung xương thẻ vé.
  - Gộp (mặc định): 1 QR cho cả đơn (`order.qr`). Từ 2 vé có nút tách ⇒ mỗi ghế một thẻ (`ticket.qr`, giá từng ghế, chấm trang) trong dải cuộn ngang `scroll-snap`, `role=region` có focus, cuộn bằng phím mũi tên. Chữ tự đặt (thiết kế không có): `Mỗi vé một mã QR cho từng ghế — lướt ngang để xem từng vé.`, `Cả nhóm vào cùng lúc?` + `Gộp thành 1 mã`; lưu lỗi ⇒ toast `Không lưu được vé. Bạn chụp màn hình vé thay thế nhé.`
  - `Lưu vé` ⇒ ảnh PNG 720 px nền trắng chữ đen (rạp, phim · phân loại, định dạng, ghế, ngày · giờ, phòng, tổng tiền, mã đơn + QR, ô QR đúng số nguyên điểm ảnh để mép sắc), tên `ve-<mã>.png` hoặc `ve-<mã>-<ghế>.png` khi tách.
  - Suất mở bán trước bản vá (không có định dạng/phân loại/poster): thẻ bỏ các dòng đó, nền poster vẽ theo tên phim, không lộ `null`.
  - Kiểm bằng Playwright (đơn thật đã trả, suất 27/12 mở sau bản vá; thêm 1 đơn 1 ghế và 1 đơn ở suất cũ): 390 + 1440 khớp `06-ve-dien-tu.phone/.desktop` (khác dữ liệu, màu nền theo poster). Tách ⇒ 2 thẻ, phím → sang vé 2, chấm đúng; gộp lại ⇒ 1 thẻ. Tải `ve-9PUUA8UA.png` / `ve-9PUUA8UA-A2.png`: ~60 KB, chữ ký PNG đúng, đủ dòng + QR. Tương phản thấp nhất 7,14. Không tràn ngang ở 390.
  - Chưa làm: "tăng độ sáng màn hình khi mở vé" (web không điều khiển được độ sáng); giải mã QR thật kiểm ở bước 5 (Soát vé). QR vẽ bằng `qrcode-generator` 2.0.4.
- [x] Vòng đặt vé trọn màn 1–6 trên backend thật (bước 4b, 21/12, Playwright 390×844)
  - Mây Xanh: Trang chủ → Hành Tinh Cuối Cùng → CN 27/12 → suất 09:00 (mở sau bản vá) → giữ E5 + E6 → `Tiếp tục` → màn 4 (điền họ tên, SĐT có dấu cách) → `Thanh toán` ở thanh tóm tắt → cổng (mã đơn, `Vé xem phim · 2 ghế`, 150.000 ₫) → `Thanh toán thành công` → màn 5 → màn 6 (1 QR cho 2 ghế). `GET /orders/:id` (holdToken đọc từ `cb-order:<mã đơn>`) ⇒ `PAID`, có `qr`, ghế `NORMAL`; tab thứ hai mở màn 3 cùng suất ⇒ E5, E6 `đã bán`.
  - Ca biên:
    - Cổng `Hủy và quay về rạp` ⇒ màn 5 ⇒ `/that-bai` (trang tạm 4c); quay lại màn 3 ⇒ F5, F6 vẫn `bạn đang chọn` (lượt giữ được trả lại vì còn hạn).
    - Hết giờ ở màn 4 (`page.clock.install()` rồi tua `10:01`) ⇒ hộp thoại `Hết thời gian giữ ghế` (role `alertdialog`); `Chọn lại` ⇒ màn 3, `cb-hold` đã xoá, ghế không còn là của tôi (backend chưa hết hạn thật nên hiện `người khác đang giữ`).
    - Mở `/don/<id>/ve` ở trình duyệt mới (không có `localStorage`) ⇒ `Không mở được đơn trên trình duyệt này`; `Tra cứu vé` ⇒ `/tra-cuu` (trang tạm 4c).
    - Hải Đăng màn 4 + 6 ở 390: `--brand` = `#d93b0c`, nút Thanh toán `rgb(217, 59, 12)`, radio cổng `accent-color: var(--brand)`; viền lựa chọn cổng dùng `--brand-ink` suy từ màu rạp (`rgb(255, 103, 66)`, theo `d2-Checkout`).
    - `/_ds` mục Vé điện tử (Mây Xanh, Hải Đăng): 41 dòng chữ đều đạt AA, thấp nhất 8,06.
  - Quyết định của 4b:
    - `returnUrl` gửi chỗ giữ `{orderId}`, backend thay bằng mã đơn sau khi tạo (cinema-be#22) ⇒ màn 5 biết đơn ngay khi cổng trả về.
    - Email không bắt buộc ở cả form lẫn backend (trống gửi `null`).
    - Thông tin phim (định dạng, ngôn ngữ, phân loại, poster) chụp vào kho ghế lúc mở bán; suất mở trước bản vá để null, vé bỏ các dòng đó, poster vẽ theo tên.
    - `pay.html` của payment-mock dùng bản sao token/phông/bundle/flow (không phụ thuộc build cinema-fe).
  - Review cả nhánh (reviewer độc lập): 0 Critical, 1 Important; đã sửa 2 lỗi:
    - Đơn đã lưu của một lượt giữ chọn theo thời điểm lưu (`savedAt`), không theo thứ tự khoá `localStorage` (Chrome duyệt theo băm). Trước đó, nếu khách Hủy/Thất bại rồi trả lại, bấm Back từ cổng có thể bị đưa sang trang thất bại của đơn cũ. Đã kiểm trên Chrome: khoá đơn mới đứng trước khoá đơn cũ ⇒ màn 4 vẫn điền sẵn, bấm lại ra cùng `paymentId`.
    - `VALIDATION_FAILED` không thuộc 3 ô của form ⇒ toast lời của server (trước đây bấm xong không thấy gì).
  - 7 minor của review ĐÃ SỬA (nhánh `fix/buoc-4b-minor`, 21/12):
    - Màn 4: đơn đã tạo thì 3 ô người nhận `readonly`, kèm dòng `Đơn đã tạo nên thông tin nhận vé giữ như lúc tạo đơn.`. Chọn khoá ô vì backend trả đơn cũ khi gọi lại; không đổi API. Kiểm Playwright: Back từ cổng ⇒ khoá, gõ không đổi.
    - Màn 4: chỉ chuyển sang cổng khi `payUrl` là http/https; giữ khung xương khi chuyển sang màn của đơn đã xong (hết chớp `Thanh toán 0 ₫`); test gửi form 2 lần chạm chốt `busy` (đã kiểm đột biến).
    - Vé: chấm trang `role="img"`; ảnh Lưu vé xuống dòng tên phim dài (`wrapLine`).
    - Nit: `labels` dùng lại `seatLines`; helper `offline(v)` ở màn 6; `ui/package.json` khai `qrcode-generator`.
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
