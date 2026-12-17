# DataTable

Bảng dữ liệu quản trị có thanh lọc, phân trang, trạng thái đang tải và trống — đơn hàng, phim, nhân viên, danh sách rạp, giao dịch webhook.

- Người dùng cung cấp: `columns` (`{key, header, align, mono, muted, width, render}`), `rows`, `toolbar` (ô tìm `TextField size="sm"`, `FilterChip`, nút xuất), `page`/`pageSize`/`total`/`onPageChange`, `onRowClick` + `selectedId` để mở Drawer, `loading`, `empty`.
- Cột tiền và giờ căn phải, tabular-nums; mã đơn dùng `mono`, không xuống dòng.
- Trạng thái trong bảng luôn dùng StatusBadge.
- Dòng bấm được nhận focus và mở bằng Enter.
