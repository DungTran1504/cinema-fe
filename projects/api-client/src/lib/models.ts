// Theo record Java của cinema-be; UUID và Instant là chuỗi.

export interface TenantInfo {
  name: string;
  slug: string;
  logoUrl: string | null;
  brandColor: string | null;
  /** Có từ cinema-be#18; thiếu thì coi như 8. */
  maxSeatsPerHold?: number;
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
}
