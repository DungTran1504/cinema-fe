# Danh sách component

33 component của hệ thống thiết kế **Cinema Booking**. Bản tham chiếu viết bằng React (thư mục `reference/react/`) — **đừng nhúng React vào Angular**; đọc để biết DOM, class CSS, trạng thái và hành vi rồi dựng lại thành component Angular standalone.

- Kiểu props đầy đủ: `components/index.d.ts`. Hướng dẫn từng component: `components/<Tên>.md`.
- CSS: `reference/react/bundle.css` — mọi class có tiền tố `cb-`. Cách nhanh nhất để giống thiết kế: giữ nguyên DOM + class này trong template Angular.
- Gợi ý selector Angular: `cb-<tên-kebab>` (ví dụ `<cb-seat-map>`), input giữ tên prop, sự kiện `onX` → `@Output() x`.

## Nền tảng (dùng ở mọi app)

### Icon · `cb-icon`
Biểu tượng nét Lucide (ISC), lưới 24, nét 1.75 — dùng ở mọi nút, nhãn trạng thái, ghế.

```ts
interface IconProps {name: IconName; size?: number; strokeWidth?: number; label?: string; className?: string}
```

Dùng ở: 1 · Trang chủ rạp; 10 · Suất đã ngừng bán; 2 · Chi tiết phim; 4 · Thông tin & thanh toán; 5 · Đang xác nhận thanh toán; 6 · Vé điện tử; 7 · Thanh toán thất bại; 8 · Không giữ được ghế; 9 · Tra cứu vé; Bán tại quầy · 1366×768 · tiền mặt; Bảng giá; Chi tiết rạp · merchant thử nghiệm; Cài đặt rạp · xem trước màu; Cổng thanh toán thử nghiệm …

### Button · `cb-button`
Nút bấm: `primary` cho một hành động chính mỗi màn, `secondary` cho hành động phụ, `ghost` cho hành động nhẹ trong thanh công cụ, `danger` cho thao tác phá hủy (Khóa rạp, Hoàn tiền).

```ts
interface ButtonProps {variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg' | 'xl'; icon?: IconName; iconRight?: IconName; shortcut?: string; loading?: boolean; block?: boolean; /** có thì vẽ thẻ <a> để điều hướng */ href?: string}
```

Dùng ở: 1 · Trang chủ rạp; 10 · Suất đã ngừng bán; 4 · Thông tin & thanh toán; 5 · Đang xác nhận thanh toán; 6 · Vé điện tử; 7 · Thanh toán thất bại; 8 · Không giữ được ghế; 9 · Tra cứu vé; Bán tại quầy · 1366×768 · tiền mặt; Bảng giá; Chi tiết rạp · merchant thử nghiệm; Cài đặt rạp · xem trước màu; Cổng thanh toán thử nghiệm; Cụm rạp & Phòng chiếu …

### TextField · `cb-text-field`
Ô nhập có nhãn, gợi ý và lỗi — form thông tin khách (họ tên, số điện thoại, email), tra cứu vé, ô "Khách đưa" ở quầy.

```ts
interface TextFieldProps {label?: string; hint?: string; error?: string; prefix?: React.ReactNode | `icon:${string}`; suffix?: React.ReactNode; size?: 'sm' | 'md' | 'lg'; mono?: boolean; multiline?: boolean}
```

Dùng ở: 4 · Thông tin & thanh toán; 9 · Tra cứu vé; Bán tại quầy · 1366×768 · tiền mặt; Bảng giá; Chi tiết rạp · merchant thử nghiệm; Cài đặt rạp · xem trước màu; Lịch chiếu · trùng giờ, mở bán hàng loạt; Nhân viên; Phim; Phim · sửa; Soát vé · đang quét; Thanh trên · cinema-admin; Thanh trên · platform-admin; Trình vẽ sơ đồ ghế · kiểm lỗi …

### Select · `cb-select`
Ô chọn dùng `<select>` gốc của trình duyệt (bàn phím, trình đọc màn hình, bảng chọn của điện thoại đều có sẵn) với giao diện ô nhập.

```ts
interface SelectProps {label?: string; hint?: string; error?: string; options: (string | { value: string; label: string; disabled?: boolean })[]; size?: 'sm' | 'md' | 'lg'; placeholder?: string}
```

Dùng ở: 1 · Trang chủ rạp; Cài đặt rạp · xem trước màu; Lịch chiếu · trùng giờ, mở bán hàng loạt; Phim; Phim · sửa; Soát vé · đang quét; Thanh trên · cinema-admin

### Switch · `cb-switch`
Công tắc bật/tắt có tác dụng ngay, không cần nút Lưu — nút vặn sự cố của cổng thanh toán thử nghiệm, cài đặt rạp.

```ts
interface SwitchProps {checked?: boolean; defaultChecked?: boolean; onChange?: (on: boolean) => void; label?: string; description?: string; disabled?: boolean}
```

Dùng ở: Cài đặt rạp · xem trước màu; Nút vặn sự cố (pay.«tên-miền»); Đăng nhập (dùng chung mọi vai trò)

### Tabs · `cb-tabs`
Thanh phân đoạn để đổi giữa vài chế độ xem ngang hàng — Đang chiếu / Sắp chiếu, Tiền mặt / Thẻ tại quầy. Bổ sung có chủ đích: brief cần nhưng §5.2 không liệt kê.

```ts
interface TabsProps {items: { value: string; label: string; count?: number; icon?: IconName }[]; value?: string; defaultValue?: string; onChange?: (v: string) => void; size?: 'md' | 'lg'; block?: boolean; label?: string}
```

Dùng ở: 1 · Trang chủ rạp; Bảng giá; Phim

### StatusBadge · `cb-status-badge`
Nhãn trạng thái dạng viên thuốc: biểu tượng + chữ + màu, có sẵn bộ trạng thái của đơn hàng, suất chiếu, vé, rạp, kênh bán.

```ts
interface StatusBadgeProps {status?: string; tone?: Tone; icon?: IconName | null; children?: React.ReactNode; size?: 'md' | 'lg'}
```

Dùng ở: 1 · Trang chủ rạp; 8 · Không giữ được ghế; 9 · Tra cứu vé; Bảng giá; Chi tiết rạp · merchant thử nghiệm; Cụm rạp & Phòng chiếu; Danh sách rạp; Nhân viên; Nút vặn sự cố (pay.«tên-miền»); Phim; Phim · sửa; Thanh trên · platform-admin; Tổng quan; Đang tải (khung xương) …

### AgeRating · `cb-age-rating`
Nhãn phân loại tuổi theo quy định Việt Nam: P, K, T13, T16, T18 — mỗi loại một màu, luôn có chữ, có chú giải khi rê chuột/chạm/Tab.

```ts
interface AgeRatingProps {rating: Rating; size?: 'md' | 'lg'; showText?: boolean; tooltip?: boolean}
```

Dùng ở: 2 · Chi tiết phim; 4 · Thông tin & thanh toán; 9 · Tra cứu vé; B · Máy tính 1440; B · Điện thoại · Trực tiếp; Bán tại quầy · 1366×768 · tiền mặt; Phim; Phim · sửa; Tổng quan

### Skeleton · `cb-skeleton`
Khung xương đang tải, giữ đúng bố cục nội dung sắp hiện để không nhảy trang.

```ts
interface SkeletonProps {shape?: 'text' | 'rect' | 'circle'; width?: number | string; height?: number | string; lines?: number; radius?: string}
```

Dùng ở: 1 · Trang chủ rạp; Đang tải (khung xương)

### EmptyState · `cb-empty-state`
Khung trống có hướng dẫn bước tiếp — lần đầu dùng, không có kết quả, suất hết vé.

```ts
interface EmptyStateProps {icon?: IconName; title: string; description?: string; actions?: React.ReactNode; compact?: boolean}
```

Dùng ở: 1 · Trang chủ rạp; 10 · Suất đã ngừng bán; Bán tại quầy · 1366×768 · tiền mặt; Phim; Đang tải (khung xương)

### ErrorState · `cb-error-state`
Khung lỗi với lời giải thích và cách thoát: lỗi tải, mất mạng, không có quyền, phiên đăng nhập hết hạn, không tìm thấy rạp.

```ts
interface ErrorStateProps {kind?: 'error' | 'offline' | 'forbidden' | 'session' | 'notfound'; icon?: IconName; title?: string; description?: string; actions?: React.ReactNode; onRetry?: () => void; retryLabel?: string; compact?: boolean}
```

Dùng ở: 10 · Suất đã ngừng bán; Đang tải (khung xương)

### Toast · `cb-toast`
Thông báo nhanh tự ẩn sau 4 giây — "Ghế F7 vừa có người khác chọn", "Đã cập nhật sơ đồ ghế", "Bạn chỉ chọn được tối đa 8 ghế mỗi lượt".

```ts
interface ToastProps {tone?: Tone; icon?: IconName; title?: string; message?: string; action?: string; onAction?: () => void; onClose?: () => void; duration?: number}
```

### Dialog · `cb-dialog`
Hộp thoại chặn: xác nhận thao tác khó hoàn tác (Khóa rạp, Hủy suất) hoặc báo sự kiện buộc khách phải làm lại ("Hết thời gian giữ ghế" + Chọn lại).

```ts
interface DialogProps {open?: boolean; tone?: Tone; icon?: IconName; title: string; description?: string; children?: React.ReactNode; actions?: React.ReactNode; onClose?: () => void; dismissible?: boolean; contained?: boolean}
```

Dùng ở: Chi tiết rạp · merchant thử nghiệm; Lịch chiếu · trùng giờ, mở bán hàng loạt; Nhân viên; Trình vẽ sơ đồ ghế · kiểm lỗi; Đang tải (khung xương)

### Drawer · `cb-drawer`
Ngăn kéo chi tiết bên phải ở trang quản trị: chi tiết đơn hàng (khách, vé, thanh toán, lịch sử trạng thái), chi tiết rạp.

```ts
interface DrawerProps {open?: boolean; title: string; subtitle?: string; children?: React.ReactNode; footer?: React.ReactNode; onClose?: () => void; contained?: boolean; width?: number | string}
```

Dùng ở: Đơn hàng · ngăn kéo chi tiết

### BottomSheet · `cb-bottom-sheet`
Bảng trượt từ dưới lên trên điện thoại: chi tiết đơn, chọn cụm rạp, bộ lọc. Mẫu này chuyển nguyên sang app mobile.

```ts
interface BottomSheetProps {open?: boolean; title: string; children?: React.ReactNode; footer?: React.ReactNode; onClose?: () => void; contained?: boolean}
```

Dùng ở: Soát vé · đang quét

### BrandScope · `cb-brand-scope`
Bọc một vùng giao diện bằng màu thương hiệu của một rạp: từ 1 màu nhập, suy ra `brand`, `brand-hover`, `on-brand`, `brand-soft`, `brand-ink`, `focus-ring` đạt WCAG AA trên nền của chế độ đang dùng.

```ts
interface BrandScopeProps {color: string; mode?: 'dark' | 'light'; as?: string; children?: React.ReactNode}
```

## Đặt vé và sơ đồ ghế

### DateChip · `cb-date-chip`
Chip chọn ngày trong dải 7 ngày tới ở trang chủ rạp và chi tiết phim: "Hôm nay", "Ngày mai", rồi thứ viết tắt (T2…CN) kèm ngày/tháng.

```ts
interface DateChipProps {date: Date; today?: Date; selected?: boolean; disabled?: boolean; onClick?: () => void}
```

### ShowtimeChip · `cb-showtime-chip`
Chip giờ chiếu kèm tình trạng ghế: "còn 42 ghế", "Sắp hết" (≤ 10 ghế hoặc ≤ 15%), "Hết vé", "Ngừng bán".

```ts
interface ShowtimeChipProps {time: string; seatsLeft?: number; capacity?: number; status?: 'available' | 'low' | 'soldout' | 'closed'; format?: string; selected?: boolean; size?: 'sm' | 'md'; /** có thì vẽ thẻ <a> tới Chọn ghế */ href?: string; onClick?: () => void}
```

Dùng ở: 10 · Suất đã ngừng bán; 2 · Chi tiết phim; B · Máy tính 1440; B · Điện thoại · Trực tiếp

### Poster · `cb-poster`
Poster phim; khi chưa có ảnh, vẽ hình khối trừu tượng từ tên phim + 1 sắc độ (`hue`) để không dùng poster phim thật.

```ts
interface PosterProps {src?: string; title: string; hue?: number; art?: 0 | 1 | 2 | 3; rating?: Rating}
```

Dùng ở: 1 · Trang chủ rạp; 2 · Chi tiết phim; 4 · Thông tin & thanh toán; 6 · Vé điện tử; 9 · Tra cứu vé; B · Máy tính 1440; B · Điện thoại · Trực tiếp; Phim; Phim · sửa

### CinemaLogo · `cb-cinema-logo`
Logo rạp ở đầu trang bán vé, vé, trang quản trị: ảnh rạp tải lên, hoặc ô chữ viết tắt trên nền `brand` khi chưa có logo.

```ts
interface CinemaLogoProps {name: string; src?: string; sub?: string; size?: 'sm' | 'md'}
```

Dùng ở: 1 · Trang chủ rạp; 10 · Suất đã ngừng bán; 2 · Chi tiết phim; 5 · Đang xác nhận thanh toán; 6 · Vé điện tử; 7 · Thanh toán thất bại; 8 · Không giữ được ghế; 9 · Tra cứu vé; Bán tại quầy · 1366×768 · tiền mặt; Thanh bên · cinema-admin

### MovieCard · `cb-movie-card`
Thẻ phim ở trang chủ rạp: poster, tên, phân loại tuổi, thời lượng, thể loại, và giờ chiếu trong ngày nhóm theo định dạng.

```ts
interface MovieCardProps {title: string; rating?: Rating; genre?: string; duration?: number; durationStyle?: 'short' | 'long'; poster?: string; hue?: number; art?: 0 | 1 | 2 | 3; href?: string; badge?: React.ReactNode; showtimes?: ShowtimeGroup[]; selectedTime?: string; onShowtimeClick?: (t: ShowtimeChipProps, g: ShowtimeGroup) => void; layout?: 'row' | 'poster'}
```

Dùng ở: 1 · Trang chủ rạp; Cài đặt rạp · xem trước màu

### Seat · `cb-seat`
Một ô ghế: 3 loại (Thường, VIP, Đôi) × 5 trạng thái (trống, của tôi, người khác giữ, đã bán, không bán) — mỗi trạng thái khác nhau bằng hình, không chỉ màu.

```ts
interface SeatProps {seat: SeatData; price?: number; size?: 'sm' | 'md' | 'lg'; mode?: 'customer' | 'cashier' | 'editor'; flash?: boolean; shake?: boolean; selected?: boolean; onClick?: () => void; label?: string}
```

### SeatLegend · `cb-seat-legend`
Chú thích sơ đồ ghế luôn hiện cạnh sơ đồ: các loại ghế kèm giá và các trạng thái.

```ts
interface SeatLegendProps {prices?: Prices; types?: SeatType[]; states?: SeatStatus[]; mode?: 'customer' | 'cashier'; stack?: boolean}
```

Dùng ở: B · Máy tính 1440; B · Điện thoại · Trực tiếp; Bán tại quầy · 1366×768 · tiền mặt; Cài đặt rạp · xem trước màu

### SeatMap · `cb-seat-map`
Sơ đồ ghế trực tiếp — trái tim sản phẩm: một component cho 3 chế độ `customer` (khách), `cashier` (thu ngân, ô 36px, kéo chọn vùng), `editor` (trình vẽ phòng).

```ts
interface SeatMapProps {room: Room; state?: Record<string, SeatStatus | { status: SeatStatus; heldBy?: 'online' | 'counter' }>; prices?: Prices; mode?: 'customer' | 'cashier' | 'editor'; maxSeats?: number; connection?: Connection; showLive?: boolean; legend?: boolean; height?: number; maxHeight?: number; minHeight?: number; onToggle?: (seat: SeatData, on: boolean) => void; onSelectMany?: (seats: SeatData[]) => void; onLimit?: (seat?: SeatData) => void; onBlocked?: (seat: SeatData, reason: SeatStatus | 'offline') => void; onPaint?: (cells: { row: string; col: number; seatId?: string }[]) => void; selection?: Set<string>; shake?: { id: string; key: unknown }; announcement?: string; label?: string;}
```

Dùng ở: B · Máy tính 1440; B · Điện thoại · Trực tiếp; Bán tại quầy · 1366×768 · tiền mặt; Trình vẽ sơ đồ ghế · kiểm lỗi

### HoldTimer · `cb-hold-timer`
Đồng hồ giữ ghế 10:00 bắt đầu từ ghế đầu tiên, hiện cố định trong thanh tóm tắt và trang thanh toán.

```ts
interface HoldTimerProps {seconds?: number; expiresAt?: number; warnAt?: number; criticalAt?: number; label?: string; size?: 'md' | 'lg'; onExpire?: () => void; vibrate?: boolean}
```

Dùng ở: 4 · Thông tin & thanh toán; 7 · Thanh toán thất bại; B · Máy tính 1440; B · Điện thoại · Trực tiếp; Bán tại quầy · 1366×768 · tiền mặt; Cổng thanh toán thử nghiệm

### SummaryBar · `cb-summary-bar`
Thanh tóm tắt cố định dưới đáy màn Chọn ghế và Thanh toán: ghế đã chọn, đồng hồ, tổng tiền, nút Tiếp tục.

```ts
interface SummaryBarProps {seats: (string | SeatData)[]; total: number; timer?: React.ReactNode; actionLabel?: string; onAction?: () => void; /** nút Tiếp tục thành liên kết */ actionHref?: string; actionDisabled?: boolean; loading?: boolean; floating?: boolean; emptyText?: string}
```

Dùng ở: 4 · Thông tin & thanh toán; B · Máy tính 1440; B · Điện thoại · Trực tiếp; Cài đặt rạp · xem trước màu

### LiveIndicator · `cb-live-indicator`
Chỉ báo kết nối trực tiếp ở góc sơ đồ ghế và bảng điều khiển quản trị: "Trực tiếp" (chấm `live`), "Đang kết nối lại…", "Mất kết nối".

```ts
interface LiveIndicatorProps {status?: Connection; variant?: 'pill' | 'banner'; message?: string}
```

Dùng ở: Nút vặn sự cố (pay.«tên-miền»); Tổng quan; Đang tải (khung xương)

### TicketCard · `cb-ticket-card`
Vé điện tử có QR lớn sau khi đặt thành công, và vé in nhiệt 80 mm (`variant="print"`) ở quầy.

```ts
interface TicketCardProps {variant?: 'digital' | 'print'; cinema: string; cluster?: string; movie: string; rating?: Rating; format?: string; room: string; seats: string[]; date: string; time: string; total: number; code: string; qrValue?: string; page?: number; pages?: number; onSave?: () => void; address?: string; printedAt?: string}
```

Dùng ở: 6 · Vé điện tử; Bán tại quầy · 1366×768 · tiền mặt; Vé in 80 mm · mỗi ghế một vé

## Quản trị

### DataTable · `cb-data-table`
Bảng dữ liệu quản trị có thanh lọc, phân trang, trạng thái đang tải và trống — đơn hàng, phim, nhân viên, danh sách rạp, giao dịch webhook.

```ts
interface DataTableProps {columns: Column<T>[]; rows: T[]; rowKey?: string; toolbar?: React.ReactNode; loading?: boolean; empty?: React.ReactNode; page?: number; pageSize?: number; total?: number; onPageChange?: (p: number) => void; onRowClick?: (row: T) => void; selectedId?: string; caption?: string}
```

Dùng ở: Danh sách rạp; Nhân viên; Nút vặn sự cố (pay.«tên-miền»); Phim; Tổng quan; Đang tải (khung xương); Đơn hàng · ngăn kéo chi tiết

### StatCard · `cb-stat-card`
Thẻ số liệu ở Tổng quan: doanh thu hôm nay, số vé (tách online / quầy), tỉ lệ lấp đầy, số suất đang mở bán.

```ts
interface StatCardProps {label: string; icon?: IconName; value: React.ReactNode; delta?: { value: string; direction?: 'up' | 'down' }; hint?: string; parts?: { label: string; value: React.ReactNode; series?: 'online' | 'counter' }[]}
```

Dùng ở: Danh sách rạp; Tổng quan

### BarChart · `cb-bar-chart`
Biểu đồ cột đơn giản, xếp chồng Online / Tại quầy — doanh thu 7 ngày.

```ts
interface BarChartProps {data: ({ label: string } & Record<string, number | string>)[]; series?: string[]; title?: string; height?: number; format?: (n: number) => string; formatFull?: (n: number) => string}
```

Dùng ở: Tổng quan

### OccupancyBar · `cb-occupancy-bar`
Thanh lấp đầy của một suất chiếu: đã bán (`brand`) / đang giữ (sọc `seat-held`) / trống — cập nhật trực tiếp ở Tổng quan và danh sách suất của quầy. Bổ sung có chủ đích: §8.1 và §8.8 cần.

```ts
interface OccupancyBarProps {sold: number; held?: number; capacity: number; size?: 'md' | 'lg'; showText?: boolean}
```

Dùng ở: Bán tại quầy · 1366×768 · tiền mặt; Tổng quan; Đang tải (khung xương)

### ScheduleTimeline · `cb-schedule-timeline`
Dòng thời gian lịch chiếu theo ngày: mỗi hàng một phòng, trục ngang 08:00–24:00, mỗi suất là một khối màu phim dài bằng thời lượng + phần sọc 15 phút dọn phòng.

```ts
interface ScheduleTimelineProps {rooms: { id: string; name: string; sub?: string }[]; showtimes: TimelineShowtime[]; startHour?: number; endHour?: number; cleanup?: number; hourWidth?: number; now?: string; selected?: string[]; onSelect?: (s: TimelineShowtime, multi: boolean) => void; onCreate?: (roomId: string, time: string) => void}
```

Dùng ở: Lịch chiếu · trùng giờ, mở bán hàng loạt

## Tiện ích (không phải component)

- `deriveBrand(hex, mode)` / `applyBrand(hex, mode, el)` — từ 1 màu của rạp suy ra `brand`, `brand-hover`, `on-brand`, `brand-soft`, `brand-ink`, `focus-ring` đạt WCAG AA (OKLCH). Nguồn: `reference/react/color.js`. Port sang `libs/ui/brand.ts`, chạy khi tải cấu hình rạp và đặt biến CSS lên `<html>`.
- `formatVND`, `formatDuration`, `formatDayLabel`, `formatClock` — định dạng Việt Nam. Nguồn: `reference/react/util.js`. Nên làm thành Angular pipe: `vnd`, `duration`, `dayLabel`, `clock`.
- `makeRoom`, `sampleState` — dựng dữ liệu phòng mẫu cho Storybook/trang thử; dữ liệu thật lấy từ API.
