# Danh sách màn hình

Mỗi màn có **ảnh** (`screens/<app>/…png`, điện thoại chụp ở 2x) và **nguồn thiết kế** (`screens/source/<tệp>.dc.html`). Nguồn là HTML gần giống thật: đọc nó để lấy cấu trúc, khoảng cách, chữ và dữ liệu mẫu chính xác. Tệp CSS bố cục dùng chung nằm cùng thư mục:

| Tệp CSS | Dùng cho |
|---|---|
| `flow.css` | Bố cục booking-web (hướng B “Điện ảnh”): 1 component cho cả điện thoại và máy tính, đổi bố cục ở khung ≥ 960px bằng container query |
| `dir-b.css` | Phần “không khí rạp” của màn Chọn ghế (poster mờ, ánh sáng màn chiếu) |
| `admin.css` | Khung trang quản trị: thanh bên 240px, thanh trên 64px, thẻ, bảng, dải thông báo, nút nhóm |
| `pos.css` | Bán tại quầy: 3 cột, chữ to, phím tắt |
| `gate.css` | Soát vé: nền tối, kết quả phủ toàn màn |
| `platform.css` | platform-admin (màu tím của nền tảng) và trang nút vặn sự cố |

Trong nguồn, `cinema-tokens.css` chính là `tokens/tokens.css`, còn `ds/cinema/components/bundle.css|bundle.js` là `reference/react/bundle.css` và bản React tham chiếu. Thẻ `<x-import component-from-global-scope="Cinema.X" prop="…">` nghĩa là dùng component `X` với các prop đó (tên prop viết kiểu kebab); `<dc-import name="…">` là một màn/khối dùng lại; `<sc-for>` là vòng lặp, `<sc-if>` là điều kiện; dữ liệu và hàm xử lý nằm trong `renderVals()` ở cuối tệp.

Route chỉ là **gợi ý**, đổi theo quy ước của repo. Dữ liệu mẫu: phim, rạp, giá theo §12 của bản yêu cầu UI/UX.

## booking-web — `<rạp>.<tên-miền>` · điện thoại 390 và máy tính 1440 · nền tối

| Màn | Ảnh | Nguồn | Route gợi ý | Thành phần chính | Ghi chú |
|---|---|---|---|---|---|
| 1 · Trang chủ rạp | `01-trang-chu.phone/.desktop` | `d2-Home` (prop `state`: ready/loading/empty) | `/` `?cum=&ngay=` | CinemaLogo, Select cụm, DateStrip 7 ngày, Tabs Đang chiếu/Sắp chiếu, MovieCard + ShowtimeChip | Chip giờ có “còn X ghế / sắp hết / hết vé”; trạng thái đang tải (khung xương) và ngày không có suất |
| 2 · Chi tiết phim | `02-chi-tiet-phim.*` | `d2-Movie` | `/phim/:slug` | Poster, AgeRating, DateStrip, thẻ cụm rạp × chip giờ | Lịch theo cụm × ngày, chip có định dạng 2D/3D, phụ đề/lồng tiếng |
| 3 · Chọn ghế | `03-chon-ghe.*` (+ `dang-ket-noi-lai`, `rap-hai-dang`) | `B-phone`, `B-desktop`, `dir-b.css` | `/suat/:id/chon-ghe` | SeatMap (customer), SeatLegend, HoldTimer, SummaryBar, LiveIndicator, ShowtimeChip đổi suất | Xem `INTERACTIONS.md` §1–3. Khung Hải Đăng chứng minh đổi màu theo rạp |
| 4 · Thông tin & thanh toán | `04-thanh-toan.*` | `d2-Checkout` | `/don/:id/thanh-toan` | HoldTimer (vẫn chạy), TextField họ tên/SĐT/email, tóm tắt đơn, Button/SummaryBar | Form có `autocomplete`, `inputmode`; ghi chú “vé hiện ngay sau khi thanh toán” |
| Cổng thanh toán thử nghiệm | `payment-mock/cong-thanh-toan.*` | `d2-Gateway` | `pay.<tên-miền>/thanh-toan/:paymentId` | Dải cảnh báo, 3 nút Thành công/Thất bại/Hủy | Nền sáng trung tính, không giống cổng thật nào; đồng hồ 15 phút |
| 5 · Đang xác nhận | `05-dang-xac-nhan.*` (+ `qua-30-giay`) | `d2-Confirming` (prop `late`) | `/don/:id/xac-nhan` | Thẻ trạng thái, Button Tra cứu | Sau ~30 giây đổi lời: “vé sẽ hiện ở đây, có thể tra cứu bằng mã đơn” |
| 6 · Vé điện tử | `06-ve-dien-tu.*` | `d2-Ticket` | `/don/:id/ve` | TicketCard (QR lớn), nút Lưu vé | Một QR cho cả đơn, có “Tách thành 2 vé” để lướt từng vé |
| 7 · Thất bại / đã hủy | `07-*` | `d2-PayFailed` (props `reason`, `expired`) | `/don/:id/that-bai` | ErrorState, Button | Còn giờ giữ ghế → “Thử thanh toán lại”; hết giờ → “Chọn lại ghế” |
| 8 · Không giữ được ghế | `08-khong-giu-duoc-ghe.*` | `d2-PaidNoSeat` | `/don/:id/ve` (trạng thái) | StatusBadge `refunded`, khung hoàn tiền | Xin lỗi + “đã hoàn tiền tự động” + số tiền + mã đơn |
| 9 · Tra cứu vé | `09-tra-cuu-ve.*` | `d2-Lookup` | `/tra-cuu` | TextField mã đơn + SĐT, thẻ kết quả | Danh sách vé kèm trạng thái đã soát/chưa soát |
| 10 · Trạng thái đặc biệt | `10-*` | `d2-Special` (prop `kind`: stopped/soldout/paused/notfound/network) | trong các màn trên | EmptyState, ErrorState | Suất ngừng bán, hết vé, rạp tạm ngưng online, sai tên miền con, lỗi mạng |

## cinema-admin — `admin.<tên-miền>` · nền sáng

### Tại quầy và cửa phòng chiếu (Đợt 3)

| Màn | Ảnh | Nguồn | Route gợi ý | Ghi chú |
|---|---|---|---|---|
| Bán tại quầy 1366×768 | `ban-tai-quay.1366` | `d3-Pos` (props `size`, `pay`, `done`) + `pos.css` | `/quay` (bố cục toàn màn, không có thanh bên) | Trái: suất hôm nay (sắp chiếu lên đầu, tìm F2). Giữa: SeatMap `mode="cashier"` (kéo chọn vùng, biểu tượng quả địa cầu = online giữ, cửa hàng = quầy khác giữ). Phải: giỏ, đồng hồ, Tiền mặt/Thẻ, “Khách đưa” + nút nhanh, tiền thối tự tính, **Xác nhận & In vé** (Enter). Esc bỏ chọn |
| Bán tại quầy · đã thanh toán | `ban-tai-quay.da-thanh-toan.1366` | `d3-Pos` `done` | — | Tiền thối thật to, xem trước vé in, “Đơn mới” (Enter) |
| Bán tại quầy 1920×1080 | `ban-tai-quay.the.1920` | `d3-Pos` `size=1920`, `pay=card` | — | Container query ≥ 1700px: cột rộng hơn, chữ to hơn |
| Vé in 80 mm | `ve-in-80mm` | `d3-Print` (TicketCard `variant="print"`) | in qua `window.print()` + `@page { size: 80mm auto }` | Đen trắng, ghế chữ to, QR, mã vé; mỗi ghế một vé |
| Soát vé | `soat-ve.*.phone` | `d3-Gate` (props `result`, `manual`) + `gate.css` | `/soat-ve` | Chọn suất, “Đã vào 86 / 120”, khung camera (tự quét, không bấm), 10 lượt gần nhất, nhập mã tay. Kết quả phủ toàn màn 1,5 giây: hợp lệ (xanh sáng, tròn, ✓) / không hợp lệ (đỏ đậm, vuông, ✕, sọc) với 4 lý do |

### Quản trị (Đợt 4) · máy tính 1440

Khung chung: `d4-Nav` (thanh bên, prop `active`) + `d4-Top` (chọn cụm, tìm nhanh, tài khoản). Menu ẩn/hiện theo vai trò.

| Màn | Ảnh | Nguồn | Route gợi ý | Ghi chú |
|---|---|---|---|---|
| Đăng nhập | `dang-nhap` | `d4-Login` | `/dang-nhap` | Dùng chung mọi vai trò; sau đăng nhập chuyển theo vai trò (chủ rạp → Tổng quan, thu ngân → Quầy, soát vé → Soát vé) |
| Tổng quan | `tong-quan` | `d4-Overview` | `/tong-quan` | StatCard (vé tách online/quầy), BarChart 7 ngày, “Cần chú ý”, bảng suất hôm nay với OccupancyBar cập nhật trực tiếp |
| Lịch chiếu | `lich-chieu`, `lich-chieu.tao-suat` | `d4-Schedule` (prop `dialog`) | `/lich-chieu?ngay=` | ScheduleTimeline (phòng × giờ 08–24, khối = thời lượng + 15 phút dọn), báo trùng giờ, Shift chọn nhiều suất nháp → Mở bán hàng loạt; bấm chỗ trống → hộp thoại tạo suất (giá chép từ Bảng giá, sửa được) |
| Phim | `phim`, `phim.sua` | `d4-Movies`, `d4-MovieForm` | `/phim`, `/phim/:id` | Lọc đang chiếu / sắp chiếu / ngừng; form có poster, phân loại tuổi dạng nút chọn |
| Cụm rạp & Phòng chiếu | `cum-rap-phong-chieu` | `d4-Rooms` | `/cum-rap/:id` | Sơ đồ thu nhỏ từng phòng, số ghế theo loại |
| Trình vẽ sơ đồ ghế | `trinh-ve-so-do`, `.phong-moi` | `d4-Editor` (prop `start`) | `/cum-rap/:id/phong/:roomId/so-do` | SeatMap `mode="editor"`; công cụ Chọn/Thường/VIP/Đôi/Lối đi/Ghế hỏng, kéo vùng, hoàn tác/làm lại, đánh số trái→phải/phải→trái, thống kê, kiểm lỗi (ghế đôi thiếu ô), cảnh báo phòng đang có suất mở bán, chọn mẫu phòng mới |
| Bảng giá | `bang-gia` | `d4-Prices` | `/bang-gia` | Giá mặc định Thường/VIP/Đôi theo cụm; danh sách suất có giá riêng |
| Đơn hàng | `don-hang.ngan-keo` | `d4-Orders` | `/don-hang?don=` | Lọc ngày/suất/kênh/trạng thái, tìm mã đơn/SĐT, Drawer chi tiết: khách, vé (đã soát/chưa), thanh toán, lịch sử trạng thái |
| Nhân viên | `nhan-vien`, `.moi` | `d4-Staff` (prop `invite`) | `/nhan-vien` | Mời qua email, chọn vai trò + cụm |
| Cài đặt rạp | `cai-dat-rap` | `d4-Settings` | `/cai-dat` | Đổi màu thương hiệu → xem trước trang bán vé ngay; báo tương phản AA; thời gian giữ ghế, số ghế tối đa, bật/tắt bán online |

### Trạng thái chung §10 (Đợt 5)

`d5-State` (prop `kind`): đang tải (khung xương), trống lần đầu (có bước tiếp), lỗi + thử lại, mất mạng (dải vàng + dữ liệu cũ mờ), không có quyền, phiên hết hạn (hộp thoại, không đóng được), đang kết nối lại realtime. Ảnh: `cinema-admin/trang-thai.*`.

## platform-admin — `platform.<tên-miền>` · nền sáng, màu tím của nền tảng

| Màn | Ảnh | Nguồn | Route gợi ý | Ghi chú |
|---|---|---|---|---|
| Danh sách rạp | `danh-sach-rap` | `d5-Tenants` + `d5-Nav`, `d5-Top` | `/rap` | Tên, tên miền con, trạng thái, số cụm, vé tháng; lối tắt Grafana |
| Tạo rạp mới | `tao-rap`, `.ten-danh-rieng` | `d5-TenantNew` (prop `sub`) | `/rap/moi` | Kiểm tên miền con: định dạng, tên dành riêng (`admin`, `platform`, `pay`, `api`, `ws`, `www`, `grafana`, `mail`), trùng; xem trước địa chỉ và nút màu thương hiệu |
| Chi tiết rạp | `chi-tiet-rap`, `.xac-nhan-khoa` | `d5-Tenant` (prop `lock`) | `/rap/:id` | Khóa/Mở có hộp thoại gõ tên để xác nhận; merchant: mã, khóa bí mật ẩn/hiện, tạo lại |

## Cổng thanh toán thử nghiệm — `pay.<tên-miền>`

| Màn | Ảnh | Nguồn | Ghi chú |
|---|---|---|---|
| Trang thanh toán | `payment-mock/cong-thanh-toan.*` | `d2-Gateway` | Xem booking-web bước 4 → 5 |
| Nút vặn sự cố | `payment-mock/nut-van-su-co.desktop` | `d5-Chaos` | Nền tối kiểu công cụ: độ trễ webhook (ms), tỉ lệ thất bại (%), số lần gửi trùng, mất webhook, gửi sai thứ tự, sai chữ ký; dải cảnh báo sọc khi đang bật sự cố; bảng giao dịch kèm từng lần gửi webhook |
