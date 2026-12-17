# SeatMap

Sơ đồ ghế trực tiếp — trái tim sản phẩm: một component cho 3 chế độ `customer` (khách), `cashier` (thu ngân, ô 36px, kéo chọn vùng), `editor` (trình vẽ phòng).

**Người dùng cung cấp**
- `room` từ `Cinema.makeRoom({rows, seatsPerRow, aisleAfter, vip, coupleRows})` — bố cục tĩnh.
- `state`: `{ [seatId]: 'held' | {status, heldBy} }` — trạng thái sống từ WebSocket (snapshot + delta). Component tự nhấp sáng ~300ms ghế đổi do người khác.
- `onToggle(seat, on)` gọi API giữ/nhả; khi API trả 409, cập nhật `state` và truyền `shake={{id, key}}` để ghế rung + hiện toast "Ghế F7 vừa có người khác chọn".
- `connection`: `live` | `reconnecting` | `offline` — khác `live` thì hiện dải vàng/đỏ trên cùng, vẫn cho xem nhưng chặn chọn ghế mới.
- `maxSeats` (8), `onLimit` khi bấm ghế thứ 9; `onSelectMany` (thu ngân kéo vùng); `onPaint` + `selection` (trình vẽ).

**Hành vi**
- Màn hình cong trên cùng, nhãn hàng hai bên, lối đi là khoảng trống, ghế đôi chiếm 2 cột.
- Vừa khung theo cả chiều ngang và cao; phòng lớn trên điện thoại: nút + / − / vừa màn hình, chụm 2 ngón, kéo để di chuyển, Ctrl + cuộn để phóng; bản đồ thu nhỏ hiện khi đang phóng. Phóng tối đa để ô ≥ 32px.
- Bàn phím: một ghế nhận Tab, mũi tên đi theo hàng/cột (bỏ qua lối đi), Home/End đầu/cuối hàng, Enter/Space chọn. Thông báo qua vùng `aria-live`.
- Tôn trọng `prefers-reduced-motion`: tắt rung, nhấp sáng.

**Nút phóng không đè lên ghế.** Khi sơ đồ lớn hơn khung (hiện cụm nút + / − / vừa màn hình), lúc vừa khung sơ đồ chừa lề 48px mỗi bên cho cụm nút. Khi tự dựng lại trong Angular, giữ quy tắc này: `fitK = min(1, (vw − 96) / naturalWidth, height / naturalHeight)`.

**Trình vẽ (`mode="editor"`).** Ghế có `status: 'blocked'` hiện dấu ✕ viền đứt như ở chế độ khách, để người vẽ thấy ngay ghế hỏng; ô trống hiện viền đứt mờ để tô ghế mới.
