# Sơ đồ ghế

`SeatMap` + `Seat` + `SeatLegend` + `HoldTimer` + `SummaryBar` + `LiveIndicator` là cụm quan trọng nhất. Một component cho ba chế độ.

## Bố cục

- **Màn hình** là dải cong `screen` ở trên cùng, chữ **MÀN HÌNH** (`t-micro`).
- Nhãn hàng A, B, C… ở **cả hai bên**; số ghế trên mỗi ô (ẩn ở cỡ `seat-sm`, hiện khi phóng).
- Lối đi là cột trống rộng bằng một ô; ghế đôi chiếm 2 cột liền.
- Phòng nhỏ 8 × 12 đến phòng lớn 16 × 24 (~380 ghế). Dựng bằng `makeRoom`:

```js
Cinema.makeRoom({ name: 'Phòng 3', rows: 12, seatsPerRow: 18, aisleAfter: [4, 14],
  vip: { rows: ['E', 'F', 'G', 'H'], from: 5, to: 14 }, coupleRows: ['L'] });
```

- **Chú thích** (`SeatLegend`) luôn thấy được, ngay dưới sơ đồ: loại ghế kèm giá, các trạng thái.

## Trạng thái — hình trước, màu sau

| Trạng thái | Hình | Token | Bấm được |
| --- | --- | --- | --- |
| Trống | viền liền + số ghế; VIP thêm ★, Đôi rộng gấp đôi có vạch giữa | `seat-available`, `seat-available-line`, `seat-vip`, `seat-couple` | Có |
| Của tôi | khối đặc + ✓ | `seat-mine` = `brand`, `on-seat-mine` | Có — bấm lại để nhả |
| Người khác giữ | sọc chéo 45° + đồng hồ | `seat-held`, `seat-held-soft`, `seat-held-stripe` | Không |
| ↳ thu ngân | quả địa cầu = khách online giữ; cửa hàng = quầy khác giữ | như trên | Không |
| Đã bán | khối xám, không viền, không số | `seat-sold` | Không |
| Không bán | viền nét đứt + ✕ | `seat-blocked` | Không |

## Trực tiếp

- Dữ liệu: `room` là bố cục tĩnh; `state` là bản đồ `seatId → trạng thái` lấy từ WebSocket — `snapshot` thay toàn bộ, `delta` ghi đè từng ghế. So `version`: lệch thì xin lại `snapshot`.
- Ghế đổi do người khác: nhấp sáng + đổi màu mượt `duration-seat` (300ms), chỉ ghế đó, không giật cả sơ đồ.
- Bấm ghế đúng lúc người khác vừa lấy (API trả 409): đặt ghế thành `held`, truyền `shake` để ghế rung `duration-shake`, hiện Toast *"Ghế F7 vừa có người khác chọn"*.
- Chỉ báo ở góc trái trên: chấm **Trực tiếp**. Mất kết nối: dải vàng *"Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất"* phủ mép trên, vẫn xem được nhưng chặn chọn ghế mới. Nối lại: Toast *"Đã cập nhật sơ đồ ghế"*.

## Giữ ghế và đếm ngược

- Bấm ghế đầu tiên = giữ ngay, bắt đầu **10:00** (`HoldTimer expiresAt` lấy từ server). Bấm thêm không gia hạn.
- ≤ 2:00 đổi sang `warning`; ≤ 0:30 `danger` + nhịp viền + rung nhẹ trên điện thoại.
- Hết giờ: `Dialog tone="warning"` *"Hết thời gian giữ ghế"* + **Chọn lại**, không đóng bằng lớp phủ; ghế tự nhả.
- Tối đa **8 ghế** một lượt: bấm ghế thứ 9 → Toast *"Bạn chỉ chọn được tối đa 8 ghế mỗi lượt"*, không chọn.

## Trên điện thoại

- Vừa khung theo cả ngang và dọc; chiều cao tối thiểu 320px.
- Phóng/thu bằng hai ngón, nút + / − / vừa màn hình ở góc phải dưới, Ctrl + cuộn trên máy tính; kéo một ngón để di chuyển khi đang phóng. Mức phóng tối đa cho ô ≥ 32px.
- **Bản đồ thu nhỏ** ở góc trái dưới khi đang phóng, khung `brand-ink` cho biết phần đang xem.
- **Thanh tóm tắt** cố định dưới đáy: F7, F8 · đồng hồ · tổng tiền · **Tiếp tục**.

## Bàn phím và trình đọc màn hình

- Một ghế nhận Tab; mũi tên đi trong hàng và sang hàng trên/dưới (ghế gần cột nhất, bỏ qua lối đi); Home/End đầu/cuối hàng; Enter/Space chọn. Khi đang phóng, sơ đồ tự cuộn tới ghế được focus.
- Mỗi ghế đọc *"Ghế F7, VIP, 95.000 đồng, còn trống"*; ghế không bấm được vẫn nhận focus để nghe trạng thái.

## Ba chế độ

1. **Khách** (`mode="customer"`, `booking-web`): như trên.
2. **Thu ngân** (`mode="cashier"`): ô `seat-lg`, kéo chuột chọn vùng (`onSelectMany`), phân biệt online/quầy đang giữ, chú thích tách hai loại giữ. Phím tắt hiện trên nút: F2 tìm suất, Enter xác nhận, Esc bỏ chọn.
3. **Trình vẽ** (`mode="editor"`, quản lý): hiện cả ô trống (nét đứt) để vẽ; bấm hoặc kéo vùng gọi `onPaint(cells)` với công cụ đang chọn (Thường · VIP · Đôi · Lối đi · Ghế hỏng); `selection` tô viền các ô đang chọn.

## Soát vé (dùng token, chưa có component)

Kết quả phủ toàn màn ~`duration-check`: hợp lệ nền `check-valid`, ✓ cao ~40% màn, chữ `on-check-valid` cỡ `t-display` *"Phòng 3 · Ghế F7, F8 · 19:30"*; không hợp lệ nền `check-invalid`, ✕ và lý do *"Vé đã dùng lúc 19:12"*. Bộ đếm *"Đã vào 86 / 120"* dùng `t-stat` + tabular-nums.
