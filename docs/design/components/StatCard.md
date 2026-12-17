# StatCard

Thẻ số liệu ở Tổng quan: doanh thu hôm nay, số vé (tách online / quầy), tỉ lệ lấp đầy, số suất đang mở bán.

- Người dùng cung cấp: `label`, `icon`, `value` (đã định dạng), `delta` (`{value, direction}`), `hint`, `parts` (`[{label, value, series:'online'|'counter'}]`).
- Tăng/giảm có mũi tên + màu, không chỉ màu. Online là ô vuông `chart-online`, Quầy là chấm tròn `chart-counter` — khác cả hình lẫn màu.
