# Button

Nút bấm: `primary` cho một hành động chính mỗi màn, `secondary` cho hành động phụ, `ghost` cho hành động nhẹ trong thanh công cụ, `danger` cho thao tác phá hủy (Khóa rạp, Hoàn tiền).

- Cỡ: `sm` 32px (bảng, thanh công cụ), `md` 40px (máy tính), `lg` 48px (nút chính trên điện thoại: Tiếp tục, Thanh toán), `xl` 64px (Xác nhận & In vé ở quầy).
- Người dùng cung cấp: chữ nút (động từ, ≤ 3 từ: "Tiếp tục", "Chọn lại", "Lưu vé"), `icon`/`iconRight` tùy chọn, `shortcut` để hiện phím tắt ở quầy (F2, Enter, Esc), `loading` khi chờ API.
- Nút chỉ có biểu tượng phải có `aria-label`.
- Không đặt hai nút `primary` cạnh nhau. Không dùng `danger` cho "Hủy" đóng hộp thoại — dùng `secondary`/`ghost`.
- Màu chính là `brand` / chữ `on-brand`, nên tự đổi theo rạp mà vẫn đạt tương phản.
- `href`: nút điều hướng (sang trang khác) vẽ thành thẻ `<a>` cùng kiểu dáng — trong Angular là `<a routerLink class="cb-btn …">`. Nút tắt hoặc đang tải luôn là `<button>`.
