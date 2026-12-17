# ShowtimeChip

Chip giờ chiếu kèm tình trạng ghế: "còn 42 ghế", "Sắp hết" (≤ 10 ghế hoặc ≤ 15%), "Hết vé", "Ngừng bán".

- Người dùng cung cấp: `time` (24h, "19:30"), `seatsLeft` + `capacity` (tự suy tình trạng) hoặc `status` cố định, `format` để đọc cho trình đọc màn hình.
- "Sắp hết": chữ `warning` + biểu tượng cảnh báo. "Hết vé"/"Ngừng bán": nền `surface-sunken`, viền nét đứt, giờ gạch ngang, không bấm được.
- Nhóm chip theo định dạng (2D · Phụ đề / 3D · Lồng tiếng) với nhãn nhóm in hoa — như trong MovieCard.
- Cỡ `sm` cho danh sách dày (lịch theo cụm × ngày ở máy tính).
- `href`: chip đi thẳng tới Chọn ghế vẽ thành thẻ `<a>` (`aria-current` khi đang chọn); suất hết vé hoặc ngừng bán luôn là `<button disabled>`.
