export type SeatType = 'standard' | 'vip' | 'couple';
export type SeatStatus = 'available' | 'mine' | 'held' | 'sold' | 'blocked';
export type HeldBy = 'online' | 'counter';
export type SeatMapMode = 'customer' | 'cashier' | 'editor';
export type Connection = 'live' | 'reconnecting' | 'offline';

/** `id` là mã ổn định (UUID ở dữ liệu thật, bằng `label` ở dữ liệu mẫu); `label` là chữ hiển thị "F7". */
export interface SeatData {
  id: string;
  label: string;
  row: string;
  number: number | string;
  type: SeatType;
  status: SeatStatus;
  heldBy?: HeldBy;
  col: number;
  span: 1 | 2;
}

export interface Room {
  name: string;
  cols: number;
  rows: { label: string; cells: SeatData[] }[];
}

export type SeatStateMap = Record<string, SeatStatus | { status: SeatStatus; heldBy?: HeldBy }>;

export interface Prices {
  standard: number;
  vip: number;
  couple: number;
}

/** Ô trình vẽ tô: ô trống (không seatId) hoặc ghế có sẵn. */
export interface PaintCell {
  row: string;
  col: number;
  seatId?: string;
}
