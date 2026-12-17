# MovieCard

Thẻ phim ở trang chủ rạp: poster, tên, phân loại tuổi, thời lượng, thể loại, và giờ chiếu trong ngày nhóm theo định dạng.

- `layout="row"` (danh sách, mặc định) tự chuyển bố cục khi khung ≥ 600px (poster 120px, giờ chiếu nằm cạnh); `layout="poster"` cho lưới Sắp chiếu.
- Người dùng cung cấp: `title`, `rating`, `genre`, `duration` (phút; `durationStyle="long"` → "2 giờ 8 phút"), `poster` hoặc `hue`/`art`, `showtimes` (`[{label, times:[ShowtimeChip props]}]`), `selectedTime`, `onShowtimeClick`, `badge` (vd. StatusBadge "Khởi chiếu 19/12").
- Bấm tên phim → chi tiết; bấm giờ → thẳng tới Chọn ghế.
