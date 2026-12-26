/** Các số trang hiện ở chân bảng: trang đầu, cuối, quanh trang đang xem; đoạn bỏ qua là "…". */
export function pagesOf(page: number, count: number): (number | '…')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const shown = [...new Set([1, page - 1, page, page + 1, count])].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b);
  return shown.flatMap((p, i) => (i > 0 && p - shown[i - 1] > 1 ? ['…' as const, p] : [p]));
}
