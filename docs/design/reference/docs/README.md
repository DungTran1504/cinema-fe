Hệ thống thiết kế cho phần mềm bán vé xem phim đa rạp: trang bán vé mang thương hiệu từng rạp (`booking-web`), trang quản trị rạp gồm Bán tại quầy và Soát vé (`cinema-admin`), trang quản trị nền tảng (`platform-admin`) và cổng thanh toán thử nghiệm. Giao diện dựng bằng Angular; component trong file này là bản tham chiếu React dùng chung một stylesheet (`components/bundle.css`) để port sang Angular.

Ba điều quyết định mọi màn hình:

1. **Sơ đồ ghế là trái tim.** Một component `SeatMap` cho 3 chế độ — khách chọn, thu ngân chọn, quản lý vẽ phòng — luôn rõ trạng thái, cập nhật trực tiếp.
2. **Trạng thái thật, thấy ngay; không chỉ dựa vào màu.** Mỗi trạng thái có hình, biểu tượng hoặc hoa văn riêng; mất kết nối thì nói thật.
3. **Mỗi rạp một thương hiệu.** Rạp chỉ nhập logo + 1 màu; `deriveBrand` suy ra phần còn lại và đảm bảo tương phản AA.

## Nội dung và giọng văn

- Tiếng Việt, xưng **"bạn"**, câu ngắn, thân thiện, nói việc cần làm tiếp. Ví dụ thật: *"Ghế F7 vừa có người khác chọn"*, *"Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất"*, *"Hết thời gian giữ ghế"* + nút **Chọn lại**, *"Thanh toán đang được xác nhận, vé sẽ hiện ở đây. Bạn cũng có thể tra cứu bằng mã đơn."*
- Viết hoa chữ đầu câu, không Viết Hoa Mọi Chữ. Chỉ nhãn nhỏ dạng `t-micro` mới in hoa giãn chữ: **MÀN HÌNH**, **2D · PHỤ ĐỀ**.
- Nút là động từ ≤ 3 từ: *Tiếp tục*, *Thanh toán*, *Thử thanh toán lại*, *Chọn lại ghế*, *Lưu vé*, *Xác nhận & In vé*, *Đơn mới*.
- Lỗi nói chuyện gì xảy ra và cách sửa, không đổ lỗi, không hiện mã kỹ thuật cho khách. Khi xin lỗi, nói rõ đã làm gì: *"Chúng tôi đã hoàn tiền tự động 190.000 ₫ cho đơn MX-7K3Q9P."*
- Không emoji, không dấu chấm than liên tiếp.
- Định dạng (dùng hàm có sẵn, đừng tự ghép chuỗi):

| Loại | Đúng | Hàm |
| --- | --- | --- |
| Tiền | `75.000 ₫` (chấm phân cách nghìn, khoảng trắng không ngắt trước ₫); trình đọc màn hình: "75.000 đồng" | `formatVND`, `speakVND` |
| Giờ | `19:30` (24h) | — |
| Ngày | `Hôm nay`, `Ngày mai`, `T7 · 12/12` | `formatDayLabel` |
| Thời lượng | `128 phút` (thẻ, danh sách) hoặc `2 giờ 8 phút` (chi tiết) | `formatDuration` |
| Đồng hồ | `07:42` | `formatClock` |
| Định dạng chiếu | `2D`, `3D` · `Phụ đề` / `Lồng tiếng`, nối bằng ` · ` | — |
| Phân loại tuổi | `P`, `K`, `T13`, `T16`, `T18` — luôn bằng `AgeRating` | — |
| Mã đơn, mã vé | `MX-7K3Q9P`, chữ `t-code` (JetBrains Mono) | — |

- Tên rạp, phim, poster đều giả tưởng (Rạp Mây Xanh, Rạp Hải Đăng; *Hành Tinh Cuối Cùng*…). Không bắt chước thương hiệu có thật (CGV, Lotte, Galaxy, BHD, Beta, VNPay, MoMo…). Tên nền tảng là **CineOn** (chốt 29/12/2026): viết bằng chữ văn bản, đúng hoa thường, không dựng logo; bản vẽ cũ còn ghi «Tên nền tảng».

## Nền tảng hình ảnh

### Bề mặt theo ứng dụng

| Ứng dụng | Theme | Ghi chú |
| --- | --- | --- |
| `booking-web` (khách) | `dark` mặc định, `light` tùy chọn | Gợi phòng chiếu; sơ đồ ghế nổi trên `surface-sunken`. |
| `cinema-admin`, Bán tại quầy, `platform-admin` | `light` | Trung tính, mật độ cao, kiểu công cụ làm việc. |
| Soát vé | `dark` | Tương phản cao, kết quả phủ toàn màn `check-valid` / `check-invalid`. |
| Cổng thanh toán thử nghiệm | `light` | Trung tính, dải `warning-soft` "Môi trường thử nghiệm — không trừ tiền thật". |

Bốn theme của tokens: `dark` và `light` mang màu rạp Mây Xanh, `dark-haidang` và `light-haidang` mang màu rạp Hải Đăng — chỉ các token thương hiệu khác nhau, để thấy đổi rạp vẫn đẹp. Theme đặt bằng `data-theme` trên `<html>`; màu rạp thật áp lúc chạy bằng `Cinema.applyBrand(color, mode)` (xem mục **Thương hiệu theo rạp**).

### Màu

- Lớp nền: `surface` (trang) → `surface-raised` (thẻ, bảng, ô nhập) → `surface-overlay` (bảng trượt, hộp thoại, toast). `surface-sunken` cho vùng lõm: nền sơ đồ ghế, đầu cột bảng, khung xương.
- Chữ: `ink` chính, `ink-muted` phụ, `ink-subtle` cấp ba/placeholder — cả ba đạt ≥ 4.5:1 trên mọi mặt nền ở mọi theme.
- Đường kẻ: `line` chỉ để phân cách; viền điều khiển (ô nhập, chip, công tắc tắt) luôn `line-strong` (≥ 3:1).
- Thương hiệu: nền nút chính, ghế của tôi, chip đang chọn là `brand` với chữ `on-brand` — **không bao giờ viết `#fff` lên `brand`**, vì có rạp cần chữ tối. Chữ, liên kết, biểu tượng màu thương hiệu là `brand-ink`. Nền nhạt là `brand-soft`.
- Trạng thái: `success`, `warning`, `danger`, `info` dùng làm chữ/biểu tượng trên mọi mặt nền và trên `*-soft`; nền đặc dùng `on-*`. Luôn đi kèm biểu tượng hoặc chữ — đỏ/xanh lá không bao giờ là tín hiệu duy nhất.
- Ghế: `seat-*` (xem mục **Sơ đồ ghế**). `seat-mine` là bí danh của `brand`, `screen` cũng vậy.
- Phân loại tuổi: `rating-p` lục, `rating-k` xanh dương, `rating-t13` vàng, `rating-t16` cam, `rating-t18` đỏ, chữ `on-rating-*`.
- Biểu đồ: Online `chart-online` (xanh dương, ô vuông), Tại quầy `chart-counter` (cam, chấm tròn) — khác cả màu lẫn hình. Thanh lấp đầy: đã bán `brand`, đang giữ sọc `seat-held`.
- Dòng thời gian lịch chiếu: mỗi phim một màu `movie-1`…`movie-6`, chữ trên khối luôn `ink`.
- QR và vé in: `qr-ground` trắng, `qr-ink` đen ở mọi theme.
- Không dùng chuyển sắc trang trí (đặc biệt xanh–tím), không thẻ có viền màu bên trái.

### Chữ

- **Plus Jakarta Sans** (`--font-sans`, 400–800) cho mọi chữ giao diện: dấu tiếng Việt chồng (ệ, ỗ, ữ, ặ) gọn, có số cố định độ rộng. **JetBrains Mono** (`--font-mono`) cho mã đơn, mã vé, khóa merchant, nhật ký webhook. File font nằm trong `fonts/`, chia theo bảng mã vietnamese / latin-ext / latin.
- Mỗi kiểu chữ là một lớp `.t-*`: `t-display` 40/44 (tên phim lớn, kết quả soát vé), `t-title-1` 28, `t-title-2` 22, `t-title-3` 18, `t-body-lg` 17 (quầy), `t-body` 15 (mặc định), `t-body-strong`, `t-label` 14/600, `t-caption` 13, `t-micro` 11 in hoa giãn chữ, `t-price`, `t-total`, `t-timer`, `t-stat`, `t-seat-number`, `t-code`, `t-code-lg`.
- **Mọi con số thay đổi** — giá, tổng tiền, đồng hồ, bộ đếm "Đã vào 86 / 120" — thêm `font-variant-numeric: tabular-nums` (lớp `.cb-num`).
- Ô nhập trên điện thoại dùng chữ 16px để iOS không tự phóng.

### Khoảng cách, kích thước, bo góc

- Lưới 4px: `space-1` 4 … `space-16` 64. Lề trang điện thoại `space-4`, máy tính `space-8`. Lối đi trong sơ đồ ghế bằng một ô ghế.
- Điều khiển: `control-sm` 32 (bảng), `control-md` 40 (máy tính), `control-lg` 48 (nút chính điện thoại), `control-xl` 64 (Xác nhận & In vé). Vùng chạm tối thiểu `touch-min` 44.
- Ô ghế: `seat-sm` 20 (vừa màn điện thoại, phòng lớn), `seat-md` 28 (khách), `seat-lg` 36 (thu ngân; mức phóng tối thiểu để chạm chính xác).
- Bo góc: `radius-xs` 4 (ghế, nhãn tuổi), `radius-sm` 8 (nút, ô nhập, chip), `radius-md` 12 (thẻ, toast), `radius-lg` 16 (hộp thoại, vé), `radius-xl` 24 (mép trên bảng trượt), `radius-full` (nhãn trạng thái, công tắc).

### Bóng, lớp, focus

- `shadow-sm` thẻ, `shadow-md` toast và thanh tóm tắt, `shadow-lg` hộp thoại/ngăn kéo/bảng trượt. Ở nền tối, tách lớp chủ yếu bằng `surface-overlay` + viền `line`.
- Thứ tự lớp: `z-sticky` 20 < `z-drawer` 40 < `z-dialog` 50 < `z-toast` 60.
- Focus bàn phím: `focus-ring` = khe 2px màu nền rồi 2px `brand-ink` đặc (box-shadow, theo bo góc), ≥ 3:1 trên mọi mặt nền. Áp cho mọi phần tử bấm được bằng `:focus-visible`.

### Chuyển động

- `duration-fast` 120ms cho rê/nhấn; `duration-seat` 300ms cho ghế đổi trạng thái do người khác (nhấp sáng + đổi màu mượt, không giật cả sơ đồ); `duration-shake` 360ms cho ghế vừa bị lấy; `duration-sheet` 240ms cho bảng trượt/hộp thoại; `duration-toast` 4s; `duration-check` 1,5s cho kết quả soát vé.
- Đường cong `ease-standard`, `ease-enter`, `ease-exit`.
- `prefers-reduced-motion`: tắt rung, nhấp sáng, nhịp đồng hồ, ánh sáng khung xương; giữ đổi màu.

### Trạng thái chung mọi màn

Đang tải → `Skeleton` đúng hình nội dung · Trống → `EmptyState` có bước tiếp · Lỗi → `ErrorState kind="error"` + Thử lại · Mất mạng → `kind="offline"` · Không có quyền → `kind="forbidden"` · Phiên hết hạn → `kind="session"` · Đang kết nối lại realtime → `LiveIndicator variant="banner"`.

## Biểu tượng

- Bộ **Lucide** (giấy phép ISC), nét tròn 1.75 trên lưới 24; 2.25–3 khi ≤ 16px. Gọi bằng `Icon name="…"`; danh sách đầy đủ trong thẻ Icon.
- Biểu tượng mang nghĩa trạng thái: ✓ `check` (ghế của tôi, hợp lệ), `clock` (người khác giữ, chờ thanh toán), `globe` / `store` (online / quầy), `x` (không bán), `star` (VIP), `triangle-alert` (sắp hết, trùng giờ), `wifi-off` (mất kết nối), `hourglass` (hết giờ).
- Không emoji. Hệ thống không có logo riêng: logo rạp do rạp tải lên, `CinemaLogo` hiện chữ viết tắt khi chưa có.

## Tiếp cận

- Văn bản ≥ 4.5:1, chữ lớn/viền điều khiển/biểu tượng ≥ 3:1 ở cả 4 theme (đã kiểm từng cặp).
- Không chỉ dựa vào màu: ghế (hình + biểu tượng + hoa văn), chip giờ (chữ "Sắp hết" + biểu tượng), nhãn trạng thái (biểu tượng + chữ), soát vé (✓/✕ khổng lồ + chữ + âm thanh/rung; `check-valid` sáng hơn `check-invalid` ≥ 3:1 cho người mù màu đỏ–lục).
- Bàn phím: mọi thứ bấm được nhận Tab; sơ đồ ghế đi bằng mũi tên; hộp thoại giữ focus và đóng bằng Esc.
- Trình đọc màn hình: ghế đọc *"Ghế F7, VIP, 95.000 đồng, còn trống"*; đồng hồ chỉ báo ở mốc 2:00, 0:30, hết giờ; thay đổi realtime và giới hạn 8 ghế báo qua `aria-live`.

## Dùng trong Angular

- Nạp `tokens.css` (biến CSS từ `tokens.json`, kèm `@font-face`) rồi `components/bundle.css`. Đặt `data-theme` trên `<html>`.
- Component Angular dựng **đúng cấu trúc HTML và lớp `cb-*`** như bản React trong `components/bundle.js` — stylesheet dùng lại nguyên vẹn, không viết lại màu. Lớp `cbd-*` chỉ dành cho trang xem trước.
- Port nguyên các hàm thuần: `deriveBrand`/`applyBrand` (màu rạp), `makeRoom` (dựng phòng), `formatVND`, `formatDayLabel`, `formatDuration`, `findConflicts` (trùng giờ lịch chiếu).
- Bộ biểu tượng: dùng `lucide-angular` cùng tên.
