# Seat

Một ô ghế: 3 loại (Thường, VIP, Đôi) × 5 trạng thái (trống, của tôi, người khác giữ, đã bán, không bán) — mỗi trạng thái khác nhau bằng hình, không chỉ màu.

| Trạng thái | Hình | Màu |
| --- | --- | --- |
| Trống | viền liền + số ghế | `seat-available` / `seat-available-line` (VIP: `seat-vip` + ★, Đôi: `seat-couple`, rộng gấp đôi) |
| Của tôi | khối đặc + ✓ | `seat-mine` (= `brand`), `on-seat-mine` |
| Người khác giữ | sọc chéo + đồng hồ (thu ngân: biểu tượng quả địa cầu = khách online, cửa hàng = quầy khác) | `seat-held`, `seat-held-soft`, `seat-held-stripe` |
| Đã bán | khối xám, không viền, không số | `seat-sold` |
| Không bán | viền nét đứt + ✕ | `seat-blocked` |

- Người dùng cung cấp: `seat` (`{id, number, type, status, heldBy}`), `price`, `size` (`sm` 20 / `md` 28 / `lg` 36), `mode`.
- `aria-label` tự sinh: "Ghế F7, VIP, 95.000 đồng, còn trống". `aria-pressed` cho ghế của tôi; ghế không bấm được có `aria-disabled` nhưng vẫn nhận focus để đọc.
- Thường dùng trong SeatMap; dùng riêng cho chú thích, tóm tắt.

Ở `mode="editor"`, ghế hỏng (`status: 'blocked'`) vẫn hiện ✕ viền đứt; các trạng thái bán (đã bán, đang giữ) không hiện vì trình vẽ không quan tâm đến bán vé.
