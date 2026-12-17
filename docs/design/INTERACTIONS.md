# Ghi chú tương tác

Thời lượng và đường cong lấy từ token (`--duration-*`, `--ease-*`). Mọi hiệu ứng phải tắt hoặc giảm khi `prefers-reduced-motion: reduce`.

## 1. Sơ đồ ghế realtime (khách, thu ngân)

| Sự kiện | Hiển thị | Token / số liệu |
|---|---|---|
| Ghế đổi trạng thái do người khác (WebSocket delta) | Ghế nhấp sáng rồi chuyển màu mới, **không** vẽ lại cả sơ đồ | `--duration-seat` 300ms, `--ease-standard` |
| Bấm ghế mà API giữ ghế trả 409 (người khác vừa lấy) | Ghế rung nhẹ + chuyển sang “người khác đang giữ” + toast *“Ghế F7 vừa có người khác chọn”* | `--duration-shake` 360ms, toast `--duration-toast` 4s |
| Mất kết nối WebSocket | Dải vàng trên sơ đồ *“Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất”*; vẫn xem được, **chặn chọn ghế mới** (ghế của mình vẫn bỏ chọn được) | LiveIndicator `reconnecting` |
| Nối lại xong | Lấy lại snapshot theo phiên bản, toast ngắn *“Đã cập nhật sơ đồ ghế”*, chỉ báo về chấm xanh “Trực tiếp” | — |
| Chọn ghế thứ 9 | Thông báo nhẹ, không chọn | `maxSeats` = cấu hình rạp (mặc định 8) |

Thu ngân: ghế “đang giữ” phân biệt bằng biểu tượng — quả địa cầu = khách online, cửa hàng = quầy khác. Kéo chuột qua vùng trống để chọn nhiều ghế (chỉ lấy ghế còn trống).

## 2. Đếm ngược giữ ghế

- Bắt đầu khi giữ ghế đầu tiên, **10:00** (lấy `expiresAt` từ server, không tự đếm từ 10:00 ở client). Bấm thêm ghế không gia hạn.
- Còn **2:00**: đổi màu cảnh báo. Còn **0:30**: nhấn mạnh hơn, rung nhẹ trên điện thoại (`navigator.vibrate`, nếu có).
- Hết giờ: hộp thoại *“Hết thời gian giữ ghế”* + nút **Chọn lại**; ghế tự nhả (server nhả, client chỉ hiển thị).
- Đồng hồ hiện cố định ở thanh tóm tắt, tiếp tục chạy ở màn Thanh toán. Số dùng `font-variant-numeric: tabular-nums` để không nhảy.

## 3. Phóng to sơ đồ (điện thoại, phòng lớn)

- Vừa khung theo cả chiều ngang và chiều cao. Khi sơ đồ lớn hơn khung: cụm nút **+ / − / vừa màn hình** ở góc phải dưới; lúc vừa khung chừa lề 48px mỗi bên để cụm nút không đè lên ghế: `fitK = min(1, (vw − 96) / naturalWidth, height / naturalHeight)`.
- Chụm 2 ngón để phóng, kéo 1 ngón để di chuyển khi đang phóng, Ctrl + cuộn trên máy tính. Phóng tối đa để ô ghế ≥ 32px khi chạm.
- **Bản đồ thu nhỏ** chỉ hiện khi đang phóng, khung chữ nhật cho biết đang xem phần nào.
- Bàn phím: một ghế nhận Tab; mũi tên đi theo hàng/cột (bỏ qua lối đi), Home/End đầu/cuối hàng, Enter/Space chọn. Trình đọc màn hình: *“Ghế F7, VIP, 95.000 đồng, còn trống”* (vùng `aria-live`).
- Tham chiếu đầy đủ: `reference/react/seat.jsx` (hàm `SeatMap`), `reference/docs/seat-map.md`.

## 4. Thanh toán và xác nhận

- Bấm Thanh toán → chuyển hẳn sang `pay.<tên-miền>` (trang khác). Quay về `/don/:id/xac-nhan`, hỏi trạng thái đơn (poll hoặc WebSocket).
- Sau **~30 giây** chưa có kết quả: đổi lời sang “vé sẽ hiện ở đây, có thể tra cứu bằng mã đơn” (thanh toán có thể về trễ). Không báo lỗi.
- Thất bại: còn thời gian giữ ghế → **Thử thanh toán lại**; hết → **Chọn lại ghế**.

## 5. Bán tại quầy

- Phím tắt hiện trên nút: **F2** tìm suất, **Enter** xác nhận / đơn mới, **Esc** bỏ chọn. Gắn phím ở cấp màn hình Quầy (HostListener), không gắn toàn ứng dụng.
- Tiền mặt: “Khách đưa” + nút nhanh 100.000 / 200.000 / 500.000 / Đủ tiền; tiền thối tính ngay, thiếu tiền thì nút Xác nhận khóa và hiện “Còn thiếu”.
- Sau xác nhận: tiền thối hiện thật to, gửi lệnh in, xem trước vé in, nút **Đơn mới**.
- Bán một đơn ≤ 3 thao tác sau khi chọn ghế: chọn ghế → (nút nhanh tiền) → Enter.

## 6. Soát vé

- Camera bật sẵn, quét liên tục (ví dụ thư viện quét QR chạy trên `getUserMedia`); **không có nút quét**.
- Kết quả phủ toàn màn **1,5 giây** (`--duration-check`) kèm âm thanh và rung, rồi tự quay lại quét:
  - Hợp lệ: nền `--check-valid` (sáng), vòng tròn + ✓, “Phòng 3 · 19:30 · Ghế F7, F8”.
  - Không hợp lệ: nền `--check-invalid` (đậm), ô vuông + ✕, hoa văn sọc, lý do: vé đã dùng lúc…, sai suất chiếu — vé suất…, vé không thuộc rạp này, vé đã bị hủy. Rung 2 lần.
- Hai kết quả khác nhau cả ở **độ sáng, hình, dấu và hoa văn**, không chỉ màu.
- Nhập mã tay (bảng trượt) khi QR hỏng; 10 lượt quét gần nhất dưới camera.

## 7. Thương hiệu theo rạp

- Rạp chỉ cấu hình **logo + 1 màu**. Khi tải cấu hình rạp: `applyBrand(color, mode)` → đặt `--brand`, `--brand-hover`, `--on-brand`, `--brand-soft`, `--brand-ink`, `--focus-ring` (và `--seat-mine`, `--on-seat-mine`, `--screen`) lên `<html>`.
- Ví dụ: Mây Xanh `#2f80ed` → nút `#2073df`; Hải Đăng `#f2542d` → nút `#d93b0c` (tự sẫm lại cho đủ tương phản chữ trắng).
- Trang Cài đặt rạp xem trước ngay khi đổi màu (dùng cùng hàm).

## 8. Trạng thái chung (mọi màn)

Đang tải (khung xương, giữ đúng bố cục) · Trống (lần đầu dùng, có bước tiếp) · Lỗi (Thử lại) · Mất mạng (dải vàng, dữ liệu cũ làm mờ) · Không có quyền · Phiên hết hạn (hộp thoại không đóng được → Đăng nhập lại, giữ bộ lọc) · Đang kết nối lại realtime.

## 9. Định dạng và chữ

- Tiền `75.000 ₫`, giờ `19:30`, ngày `T7 · 12/12`, `Hôm nay`, `Ngày mai`, thời lượng `2 giờ 8 phút` hoặc `128 phút`. Phân loại tuổi P, K, T13, T16, T18 có chú thích khi rê/chạm.
- Xưng “bạn”, câu ngắn. Phông Plus Jakarta Sans (có số cố định độ rộng `tnum`) và JetBrains Mono cho mã đơn, mã vé.
