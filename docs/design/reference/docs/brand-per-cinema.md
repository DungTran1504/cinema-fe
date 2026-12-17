# Thương hiệu theo rạp

Mỗi rạp chỉ cấu hình **logo + 1 màu chủ đạo**. Không bao giờ dùng màu rạp nhập vào trực tiếp — luôn đi qua `deriveBrand(color, mode)` để mọi rạp, với bất kỳ màu nào, vẫn đạt WCAG AA.

## Thuật toán `deriveBrand`

Làm việc trong không gian màu OKLCH (giữ sắc độ `h` và độ rực `C` của rạp, chỉ dịch độ sáng `L`; tự giảm `C` khi ra ngoài gam sRGB).

1. **`brand`** (nền nút chính, ghế của tôi): tìm độ sáng gần màu gốc nhất sao cho `brand` ≥ 3:1 với `surface`, `surface-raised`, `surface-overlay` **và** chữ trên nó ≥ 4.5:1. Thử hai phương án — chữ trắng `#ffffff` hoặc chữ gần đen `#0b0d12` — rồi chọn chữ trắng nếu chỉ phải dịch `L` ≤ 0.08, ngược lại chọn phương án dịch ít hơn.
2. **`on-brand`**: màu chữ của phương án đã chọn.
3. **`brand-hover`**: dịch `L` thêm 0.05 theo hướng xa màu chữ (chữ trắng → tối hơn), nên tương phản không giảm.
4. **`brand-soft`**: tối `L 0.29`, `C ≤ 0.07`; sáng `L 0.955`, `C ≤ 0.035`.
5. **`brand-ink`** (chữ/biểu tượng/vòng focus màu rạp): bắt đầu từ `L ≥ 0.70` (tối) hoặc `L ≤ 0.55` (sáng), dịch tới khi ≥ 4.5:1 trên mọi mặt nền và trên `brand-soft`.
6. **`focus-ring`**: `0 0 0 2px <surface>, 0 0 0 4px <brand-ink>`.

Áp cho cả trang `booking-web`: `Cinema.applyBrand(rap.color, mode)` một lần lên `:root`. Áp cho một vùng (xem trước ở Cài đặt rạp, danh sách rạp ở `platform-admin`): bọc bằng `BrandScope`, vì bí danh `seat-mine`, `on-seat-mine`, `screen` phải được khai báo lại ở vùng đó.

## Hai rạp mẫu

| Token | Mây Xanh · tối | Mây Xanh · sáng | Hải Đăng · tối | Hải Đăng · sáng |
| --- | --- | --- | --- | --- |
| màu nhập | `#2f80ed` | `#2f80ed` | `#f2542d` | `#f2542d` |
| `brand` | `#2073df` | `#2073df` | `#d93b0c` | `#d93b0c` |
| `brand-hover` | `#0864ce` | `#0864ce` | `#c22f00` | `#c22f00` |
| `on-brand` | `#ffffff` (4.6:1) | `#ffffff` (4.6:1) | `#ffffff` (4.6:1) | `#ffffff` (4.6:1) |
| `brand-soft` | `#132b4d` | `#e7f1ff` | `#481c12` | `#ffebe6` |
| `brand-ink` | `#5a9eff` (6.6:1) | `#0f67d2` (5.4:1) | `#ff6742` (6.1:1) | `#c73100` (5.4:1) |
| `brand` trên `surface` | 4.2:1 | 4.2:1 | 4.2:1 | 4.2:1 |

Màu gốc của cả hai rạp đều thiếu tương phản với chữ trắng (4.0:1 và 3.3:1), nên thuật toán làm tối nhẹ. Màu vàng chói `#ffd400` thì giữ nguyên ở theme tối và nhận chữ gần đen; ở theme sáng thành `#a98b00` — vẫn là màu của rạp, vẫn đọc được.

## Quy tắc

- Màu rạp chỉ xuất hiện ở: nút chính, ghế của tôi, chip ngày/giờ đang chọn, phần đã bán trên thanh lấp đầy, liên kết, vòng focus, dải màn hình trong sơ đồ ghế, ô logo chữ viết tắt. Không tô nền trang, không tô cả thanh điều hướng.
- Trạng thái (`success`, `warning`, `danger`), ghế người khác giữ (`seat-held`), VIP (`seat-vip`), ghế đôi (`seat-couple`) **không** đổi theo rạp — để ý nghĩa giữ nguyên ở mọi rạp.
- Khi màu rạp trùng sắc với một trạng thái (rạp màu đỏ ≈ `danger`, rạp màu cam ≈ `seat-held`), nghĩa vẫn tách được vì ghế của tôi là khối đặc + ✓ còn ghế đang bị giữ là sọc + đồng hồ.
- Cài đặt rạp: hiện `BrandScope` xem trước ngay khi đổi màu, kèm tỉ lệ tương phản.
