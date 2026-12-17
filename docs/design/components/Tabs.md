# Tabs

Thanh phân đoạn để đổi giữa vài chế độ xem ngang hàng — Đang chiếu / Sắp chiếu, Tiền mặt / Thẻ tại quầy. Bổ sung có chủ đích: brief cần nhưng §5.2 không liệt kê.

- Người dùng cung cấp: `items` (`{value, label, count?, icon?}`), `value`/`onChange`, `label` cho trình đọc màn hình.
- Mũi tên trái/phải chuyển tab. `size="lg"` (44px) ở quầy và điện thoại; `block` để chia đều chiều ngang.
- Tối đa 4 mục. Nhiều hơn → dùng Select.
