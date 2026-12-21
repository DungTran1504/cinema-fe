// Theo record Java của cinema-be; UUID và Instant là chuỗi.

export interface TenantInfo {
  name: string;
  slug: string;
  logoUrl: string | null;
  brandColor: string | null;
  /** Có từ cinema-be#18; thiếu thì coi như 8. */
  maxSeatsPerHold?: number;
  /** Thiếu thì coi như true. */
  onlineSalesEnabled?: boolean;
}

export interface CinemaView {
  id: string;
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

export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'PAID_NO_SEAT' | 'REFUNDED';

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

export interface CreateOrderRequest {
  holdId: string;
  customerName: string;
  phone: string;
  email: string | null;
  returnUrl: string;
}
