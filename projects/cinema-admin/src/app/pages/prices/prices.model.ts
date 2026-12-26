import { DifferentShow, PriceType } from '@cinema/api-client';
import { formatDayLabel, formatTime, formatVND } from '@cinema/ui';
import { moneyText } from '../../shared/money';

export type Prices = Record<PriceType, number>;
/** Giá đang sửa của một cụm; null là ô vừa xóa trống. */
export type Draft = Partial<Record<PriceType, number | null>>;

export const PRICE_ROWS: { type: PriceType; name: string; desc: string }[] = [
  { type: 'NORMAL', name: 'Ghế thường', desc: 'Ô chuẩn, phần lớn phòng chiếu' },
  { type: 'VIP', name: 'Ghế VIP', desc: 'Thường ở các hàng giữa, có biểu tượng ngôi sao' },
  { type: 'COUPLE', name: 'Ghế đôi', desc: 'Một ô rộng gấp đôi, bán như một đơn vị cho 2 người' },
];

const [MIN, MAX] = [1_000, 10_000_000];
const RANGE = `Giá từ ${formatVND(MIN)} đến ${formatVND(MAX)}`;

/** Giá hiện trong ô: 0 là chưa đặt nên để trống. */
export const shown = (n: number) => n || null;

/** Chỉ giữ ô khác giá trên server. */
export function prune(board: Prices, draft: Draft): Draft {
  const types = PRICE_ROWS.map((r) => r.type).filter((t) => draft[t] !== undefined && draft[t] !== shown(board[t]));
  return Object.fromEntries(types.map((t) => [t, draft[t]]));
}

/** Giá cần gửi: chỉ loại đã đổi, ô xóa trống thì không có gì để gửi. */
export const changed = (board: Prices, draft: Draft): Partial<Prices> => Object.fromEntries(Object.entries(prune(board, draft)).filter(([, n]) => n !== null));

/** `current` là giá trên server: giữ nguyên nó, hoặc loại chưa đặt giá mà vẫn trống, thì không lỗi. */
export function priceError(n: number | null, current: number): string | undefined {
  if (n === shown(current)) return undefined;
  return n !== null && n >= MIN && n <= MAX ? undefined : RANGE;
}

export function differentText(s: DifferentShow): { when: string; what: string; prices: string } {
  const at = new Date(s.startsAt);
  return {
    when: `${formatDayLabel(at).full.replace(' · ', ' ')} · ${formatTime(at)} · ${s.roomName}`,
    what: [s.movieTitle, s.format, s.status === 'DRAFT' ? 'Nháp' : ''].filter(Boolean).join(' · '),
    prices: PRICE_ROWS.map(({ type }) => moneyText(s.prices[type]) || '—').join(' / '),
  };
}
