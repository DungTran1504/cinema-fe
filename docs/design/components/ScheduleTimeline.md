# ScheduleTimeline

Dòng thời gian lịch chiếu theo ngày: mỗi hàng một phòng, trục ngang 08:00–24:00, mỗi suất là một khối màu phim dài bằng thời lượng + phần sọc 15 phút dọn phòng.

- Người dùng cung cấp: `rooms`, `showtimes` (`{id, roomId, title, start, duration, movieIndex 1–6, status: draft|on_sale|closed|cancelled, format}`), `selected`, `onSelect(showtime, multi)` (Shift/Ctrl để chọn nhiều rồi Mở bán hàng loạt), `onCreate(roomId, time)` khi bấm chỗ trống (làm tròn 5 phút), `now`, `hourWidth`.
- Trùng giờ (kể cả phần dọn phòng) tự phát hiện: viền `danger` + biểu tượng + chữ "Trùng giờ", vùng chồng lấn gạch sọc đỏ.
- Nháp: viền nét đứt + bút chì. Đã đóng: nền xám + khóa. Đã hủy: gạch ngang tên.
- Màu phim lấy từ `movie-1`…`movie-6`, chữ luôn `ink`.
