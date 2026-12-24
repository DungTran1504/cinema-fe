import { formatVND } from '@cinema/ui';

const MAX_MONEY_DIGITS = 9;

/** Số tiền gõ vào, đơn vị đồng; trống ⇒ null. */
export function parseMoney(text: string): number | null {
  const digits = text.replace(/\D/g, '').slice(0, MAX_MONEY_DIGITS);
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
