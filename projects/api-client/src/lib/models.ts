// Theo record Java của cinema-be; UUID và Instant là chuỗi.

export interface TenantInfo {
  name: string;
  slug: string;
  logoUrl: string | null;
  brandColor: string | null;
  /** Có từ cinema-be#18; thiếu thì coi như 8. */
  maxSeatsPerHold?: number;
  /** Thiếu thì coi như true. Rạp bị khóa cũng trả false; công tắc của chủ rạp đọc ở `RapSettings`. */
  onlineSalesEnabled?: boolean;
  /** Bị chủ nền tảng khóa. Backend trước bước 7 không trả trường này. */
  locked?: boolean;
}

export interface CinemaView {
  id: string;
  name: string;
  address: string | null;
  openingHours: string | null;
}

/** Cụm rạp ở trang quản trị. */
export interface AdminCinemaView extends CinemaView {
  roomCount: number;
}

export interface CinemaInput {
  name: string;
  address: string | null;
  openingHours: string | null;
}

export type MovieStatus = 'NOW_SHOWING' | 'COMING_SOON' | 'STOPPED';

export interface MovieView {
  id: string;
  title: string;
  durationMinutes: number;
  ageRating: string;
  genres: string[];
  language: string | null;
  description: string | null;
  director: string | null;
  castNames: string | null;
  posterUrl: string | null;
  releaseDate: string | null;
  status: MovieStatus;
  /** Tăng sau mỗi lần sửa. */
  version: number;
}

/** Thân tạo/sửa phim. `version` là bản đang sửa; bỏ trống thì server không kiểm người khác vừa sửa. */
export interface MovieInput extends Omit<MovieView, 'id' | 'version'> {
  version?: number;
}

/** Số suất của một phim ở mọi cụm; phim không có suất thì không có dòng. */
export interface MovieStats {
  movieId: string;
  /** Tuần này (thứ Hai tới Chủ Nhật), gồm suất nháp, không gồm suất hủy. */
  weekShows: number;
  /** Chưa chiếu, gồm suất nháp. */
  upcomingShows: number;
  onSaleShows: number;
}

export interface ShowtimeView {
  id: string;
  cinemaId: string;
  roomId: string;
  roomName: string;
  movieId: string;
  movieTitle: string;
  startsAt: string;
  endsAt: string;
  salesCloseAt: string | null;
  format: string;
  language: string;
  status: string;
  prices: Record<string, number>;
}

/** Kết quả mở bán từng suất; suất đã mở từ trước cũng `ok`. */
export interface OpenResult {
  id: string;
  ok: boolean;
  code: string | null;
}

/** Kết quả chép từng suất; bị bỏ thì `newId` null và có mã lý do. */
export interface CopyResult {
  sourceId: string;
  newId: string | null;
  code: string | null;
}

export interface ShowtimeDetail {
  id: string;
  movie: MovieView;
  cinemaId: string;
  cinemaName: string;
  roomName: string;
  startsAt: string;
  endsAt: string;
  salesCloseAt: string | null;
  format: string;
  language: string;
  status: string;
  prices: Record<string, number>;
}

export interface SeatStateDto {
  seatId: string;
  label: string;
  type: string;
  price: number;
  status: string;
  heldBy: string | null;
  row: number;
  col: number;
  span: number;
}

export interface SeatMapSnapshot {
  showtimeId: string;
  version: number;
  salesStatus: string;
  salesCloseAt: string | null;
  startsAt: string;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  rows: number;
  cols: number;
  rowLabels: string[];
  seats: SeatStateDto[];
}

export interface Availability {
  showtimeId: string;
  available: number;
  total: number;
  sold?: number;
  held?: number;
}

export interface HoldResult {
  holdId: string;
  holdToken: string | null;
  expiresAt: string;
  seatIds: string[];
  status: string;
  /** Đơn chờ thanh toán của lượt giữ (nếu có). */
  orderId?: string | null;
}

export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'PAID_NO_SEAT' | 'REFUND_PENDING' | 'REFUNDED';

/** Suất của đơn; format/language/ageRating/posterUrl null ở suất mở bán trước cinema-be 4b. */
export interface OrderShowtime {
  id: string;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  startsAt: string;
  format: string | null;
  language: string | null;
  ageRating: string | null;
  posterUrl: string | null;
}

export interface OrderSeat {
  seatId: string;
  label: string;
  price: number;
  type: string | null;
}

export interface OrderTicket {
  id: string;
  seatLabel: string;
  status: string;
  qr: string | null;
  /** Mã in trên vé: <mã đơn>-<thứ tự>. */
  code?: string;
}

export interface OrderView {
  id: string;
  code: string;
  status: OrderStatus;
  channel: string;
  cinemaId: string;
  amount: number;
  paymentMethod: string | null;
  paymentId: string | null;
  payUrl: string | null;
  paymentExpiresAt: string | null;
  createdAt: string;
  paidAt: string | null;
  paymentStatus?: string | null;
  refundedAt?: string | null;
  customerName: string;
  phone: string;
  email: string | null;
  showtime: OrderShowtime;
  seats: OrderSeat[];
  tickets: OrderTicket[];
  qr: string | null;
}

/** Bộ lọc màn Đơn hàng; khóa bỏ trống thì không lọc. */
export interface OrderQuery {
  cinemaId?: string;
  /** Ngày giờ VN dạng YYYY-MM-DD, tính cả hai đầu. */
  from?: string;
  to?: string;
  showtimeId?: string;
  channel?: 'ONLINE' | 'COUNTER';
  status?: OrderStatus[];
  /** true: chỉ đơn trả tiền mà không giữ được ghế; false: bỏ các đơn đó. */
  noSeat?: boolean;
  /** Mã đơn, mã vé hoặc số điện thoại. */
  q?: string;
  /** Từ 0. */
  page: number;
  /** Tối đa 100. */
  size: number;
}

/** total, tickets đếm trên cả bộ lọc, không chỉ trang này; tickets không tính vé đã hủy. */
export interface OrderPage {
  items: OrderView[];
  total: number;
  tickets: number;
}

export interface OrderEvent {
  status: OrderStatus;
  note: string | null;
  at: string;
}

export interface OrderDetail {
  order: OrderView;
  events: OrderEvent[];
}

export interface CreateOrderRequest {
  holdId: string;
  customerName: string;
  phone: string;
  email: string | null;
  returnUrl: string;
}

export type StaffRole = 'PLATFORM_ADMIN' | 'TENANT_OWNER' | 'CINEMA_MANAGER' | 'CASHIER' | 'TICKET_CHECKER';

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  roles: StaffRole[];
  tenantId: string | null;
  cinemaIds: string[];
  /** Đang dùng mật khẩu tạm: `roles` rỗng cho tới khi đổi mật khẩu. */
  mustChangePassword?: boolean;
}

/** Tài khoản ở màn Nhân viên; `roles` là vai trò thật, kể cả khi chưa đổi mật khẩu tạm. */
export interface StaffMember {
  id: string;
  email: string;
  name: string;
  roles: StaffRole[];
  /** Trống là mọi cụm. */
  cinemaIds: string[];
  active: boolean;
  mustChangePassword: boolean;
  tempPasswordExpiresAt: string | null;
  lastSeenAt: string | null;
}

/** Trả về một lần khi tạo tài khoản hoặc cấp lại mật khẩu tạm. */
export interface IssuedStaff extends StaffMember {
  tempPassword: string | null;
}

export interface StaffInput {
  email: string;
  name: string;
  roles: StaffRole[];
  /** Trống là mọi cụm. */
  cinemaIds: string[];
}

/** Trường không gửi thì giữ nguyên. */
export interface StaffPatch {
  name?: string;
  roles?: StaffRole[];
  cinemaIds?: string[];
  active?: boolean;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  /** Số giây access token còn hạn. */
  expiresIn: number;
  user: StaffUser;
}

export type CounterMethod = 'CASH' | 'CARD';

export interface CheckinRequest {
  qr?: string;
  code?: string;
  showtimeIds: string[];
}

export interface CheckinResult {
  result: 'VALID' | 'ALREADY_USED' | 'WRONG_SHOWTIME' | 'WRONG_TENANT' | 'VOID' | 'INVALID';
  seatLabels: string[];
  roomName: string | null;
  startsAt: string | null;
  usedAt: string | null;
  cinemaId: string | null;
  cinemaName: string | null;
  movieTitle: string | null;
  orderCode: string | null;
  /** Số khách của seatLabels (ghế đôi tính 2). */
  guests: number;
}

/** checkedIn/sold đếm vé; guestsIn/guests đếm khách. */
export interface CheckinStats {
  checkedIn: number;
  sold: number;
  guestsIn: number;
  guests: number;
}

export type PriceType = 'NORMAL' | 'VIP' | 'COUPLE';

/** Suất sắp chiếu có giá khác Bảng giá; `prices` chỉ có loại ghế bán được trong phòng. */
export interface DifferentShow {
  id: string;
  movieTitle: string;
  roomName: string;
  startsAt: string;
  format: string;
  status: string;
  prices: Partial<Record<PriceType, number>>;
}

export interface PriceBoard {
  /** Loại chưa đặt giá là 0. */
  prices: Record<PriceType, number>;
  updatedAt: string | null;
  /** Tên người sửa lần cuối. */
  updatedBy: string | null;
  /** Theo giờ chiếu, tối đa 20; differentTotal đếm hết. */
  different: DifferentShow[];
  differentTotal: number;
}

export interface RapSettings {
  logoUrl: string | null;
  brandColor: string | null;
  holdMinutes: number;
  maxSeatsPerHold: number;
  onlineSalesEnabled: boolean;
}

/** Không gửi `onlineSalesEnabled` thì server giữ giá trị cũ. */
export type RapSettingsInput = Omit<RapSettings, 'onlineSalesEnabled'> & { onlineSalesEnabled?: boolean };

export interface RoomSeat {
  row: number;
  col: number;
  span: number;
  type: PriceType;
  label: string;
  /** Ghế hỏng: vẫn nằm trong sơ đồ và seatCounts, không bán. */
  broken: boolean;
}

export interface RoomLayout {
  rows: number;
  cols: number;
  rowLabels: string[];
  seats: RoomSeat[];
}

export interface RoomView {
  id: string;
  cinemaId: string;
  name: string;
  layout: RoomLayout;
  seatCounts: Record<PriceType, number>;
  /** Tăng sau mỗi lần sửa. */
  version: number;
  /** Suất đang mở bán. */
  onSaleShows: number;
}

/** Thân tạo/sửa phòng; `version` như MovieInput. */
export interface RoomInput {
  name: string;
  layout: RoomLayout;
  version?: number;
}

/** Thân tạo/sửa suất. `startsAt` là ISO UTC; loại giá không gửi thì server giữ giá của suất, hoặc lấy Bảng giá khi tạo. */
export interface ShowtimeInput {
  roomId: string;
  movieId: string;
  startsAt: string;
  format: '2D' | '3D';
  language: 'SUB' | 'DUB';
  prices: Partial<Record<PriceType, number>>;
}

/** Một suất trong báo cáo ngày, không có suất đã hủy; total không tính ghế hỏng. */
export interface ReportShowtime {
  showtimeId: string;
  movieTitle: string;
  roomName: string;
  startsAt: string;
  sold: number;
  held: number;
  available: number;
  total: number;
  salesStatus: 'ON_SALE' | 'CLOSED';
  /** Ba trường này null ở suất mở bán trước cinema-be 4b. */
  format: string | null;
  language: string | null;
  ageRating: string | null;
  /** Của cả suất, mọi ngày trả tiền. */
  revenue: number;
}

/** Cùng thứ tuần trước, tính tới cùng giờ. */
export interface PreviousWeek {
  date: string;
  revenue: number;
  soldSeats: number;
  totalSeats: number;
}

/** Đơn đã trả tiền mà không giữ được ghế; pending, pendingAmount là phần chưa hoàn xong (có thể từ hôm trước). */
export interface NoSeatOrders {
  orders: number;
  pending: number;
  amount: number;
  pendingAmount: number;
  latestCode: string | null;
}

export interface ReportSummary {
  revenue: number;
  ticketsOnline: number;
  ticketsCounter: number;
  showtimes: ReportShowtime[];
  previous: PreviousWeek;
  onSale: number;
  onSaleNextDay: number;
  noSeat: NoSeatOrders;
  asOf: string;
}

export interface DayRevenue {
  date: string;
  revenue: number;
  online: number;
  counter: number;
}

export type TenantStatus = 'ACTIVE' | 'LOCKED';

/** Một rạp ở trang quản trị nền tảng. */
export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  logoUrl: string | null;
  brandColor: string | null;
  cinemaCount: number;
  /** 0 khi chưa bán vé nào; null khi dịch vụ đặt vé không trả lời. */
  ticketsThisMonth: number | null;
  createdAt: string;
}

/** Dịch vụ nào không trả lời thì phần của nó là null và cờ ở `services` là false. */
export interface PlatformOverview {
  tenants: PlatformTenant[];
  /** Vé mọi rạp của tháng trước, tính tới cùng thời điểm trong tháng. */
  previousTickets: number | null;
  /** 24 giờ qua, chỉ tính giao dịch đã xong. */
  payments: { failed: number; total: number } | null;
  services: { booking: boolean; payments: boolean };
  /** null cả khi dịch vụ đặt vé vừa khởi động, chưa đo lần nào. */
  stuck: { refunds: number; pendingOrders: number; doubleSold: number; missingTickets: number } | null;
  /** null cả khi nút vặn sự cố đang tắt hẳn. */
  chaos: { url: string; on: boolean } | null;
  asOf: string;
}

export interface PlatformTenantDetail {
  tenant: PlatformTenant;
  owners: StaffMember[];
  /** Tên các cụm. */
  cinemas: string[];
  rooms: number;
  /** Không gồm ghế hỏng; ghế đôi tính một. */
  seats: number;
  /** Tài khoản đang mở. */
  accounts: number;
  revenueThisMonth: number | null;
  merchantCode: string;
  /** Lần gửi webhook trong 24 giờ qua. */
  webhooks: { sent: number; total: number } | null;
}

export interface NewTenant {
  name: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  brandColor: string | null;
}

/** `owner` có mật khẩu tạm, chỉ trả về lần này. */
export interface CreatedTenant extends PlatformTenant {
  owner: IssuedStaff;
}
