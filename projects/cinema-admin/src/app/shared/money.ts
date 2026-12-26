import { formatVND } from '@cinema/ui';

const MAX_MONEY_DIGITS = 9;

/** Phần lẻ của số dán từ nơi khác: "85.000,00", "85 000,0", "85'000.00", "85000,00". Ô đang gõ chỉ có dấu chấm nên không khớp. */
const DECIMALS = /(\d{1,3}(?:([.,\s'’])\d{3})+(?!\2)|\d{4,})[.,]\d{1,2}(?=\D*$)/;

const [MIN_PRICE, MAX_PRICE] = [1_000, 10_000_000];
/** Giá vé ngoài khoảng này gần như chắc là gõ nhầm, vd. 85 thay cho 85.000. */
export const priceOk = (n: number) => n >= MIN_PRICE && n <= MAX_PRICE;
export const PRICE_RANGE = `Giá từ ${formatVND(MIN_PRICE)} đến ${formatVND(MAX_PRICE)}`;

/** Số tiền gõ vào, đơn vị đồng; trống ⇒ null. */
export function parseMoney(text: string): number | null {
  const digits = text.replace(DECIMALS, '$1').replace(/\D/g, '').slice(0, MAX_MONEY_DIGITS);
  return digits ? Number(digits) : null;
}

/** 75000 ⇒ "75.000", null ⇒ "" */
export const moneyText = (n: number | null | undefined) => (n == null ? '' : formatVND(n, { unit: false }));

/** Đọc ô tiền đang gõ, viết lại có dấu chấm mà giữ chỗ con trỏ. */
export function typeMoney(el: HTMLInputElement): number | null {
  let after = el.value.slice(el.selectionEnd ?? el.value.length).replace(/\D/g, '').length;
  const value = parseMoney(el.value);
  const text = moneyText(value);
  let at = text.length;
  while (at > 0 && (after > 0 || text[at - 1] === '.')) if (text[--at] !== '.') after--;
  el.value = text;
  el.setSelectionRange(at, at);
  return value;
}
