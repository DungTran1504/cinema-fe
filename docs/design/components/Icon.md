# Icon

Biểu tượng nét Lucide (ISC), lưới 24, nét 1.75 — dùng ở mọi nút, nhãn trạng thái, ghế.

- Truyền `name` (xem danh sách trong thẻ), `size` (16 trong chip/nhãn, 18–20 trong nút, 24 trong hộp thoại), tùy chọn `label` khi biểu tượng đứng một mình và mang nghĩa.
- Màu theo `currentColor`: đặt màu ở phần tử cha bằng token (`ink-muted`, `success`…), không tô thẳng.
- Nét 2.25–3 khi biểu tượng ≤ 16px (dấu ✓ trên ghế, cảnh báo trong chip giờ).
- Không dùng emoji thay biểu tượng. Biểu tượng không bao giờ là dấu hiệu duy nhất cho trạng thái quan trọng — luôn có chữ hoặc nhãn kèm (trừ ô ghế, nơi `aria-label` nói thay).
- Angular: chép chuỗi SVG trong `bundle.js` (biến ICONS) hoặc dùng gói `lucide-angular` cùng tên biểu tượng.
