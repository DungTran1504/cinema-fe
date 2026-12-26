/** `tiep` lấy từ địa chỉ: chỉ nhận đường dẫn trong trang (trình duyệt coi "\" là "/" và bỏ qua ký tự điều khiển). */
export function internalPath(v: unknown): string | null {
  return typeof v === 'string' && /^\/(?!\/)[^\\\p{Cc}]*$/u.test(v) && !/^\/(dang-nhap|doi-mat-khau)\b/.test(v) ? v : null;
}
