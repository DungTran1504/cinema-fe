# DateChip

Chip chọn ngày trong dải 7 ngày tới ở trang chủ rạp và chi tiết phim: "Hôm nay", "Ngày mai", rồi thứ viết tắt (T2…CN) kèm ngày/tháng.

- Dùng `DateStrip` với `dates` (`Cinema.nextDays(7)`), `value`, `onChange`; truyền `today` khi cần cố định ngày.
- Ngày đang chọn: nền `brand`, chữ `on-brand`. Ngày không có suất: `disabled`.
- Dải cuộn ngang, bắt điểm theo chip trên điện thoại; không xuống dòng.
- Trình đọc màn hình đọc "Hôm nay, T5 · 10/12".
