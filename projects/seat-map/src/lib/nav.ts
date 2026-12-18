import { SeatData } from './model';

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

/** Ghế đích khi bấm phím; lên/xuống chọn ô có tâm gần cột hiện tại nhất (bỏ qua lối đi, hàng trống). */
export function moveFocus(rows: SeatData[][], from: SeatData, key: NavKey): SeatData | null {
  const ri = rows.findIndex((r) => r.some((c) => c.id === from.id));
  if (ri < 0) return null;
  const row = rows[ri];
  const i = row.findIndex((c) => c.id === from.id);
  const center = from.col + from.span / 2;
  let t: SeatData | undefined;
  if (key === 'ArrowLeft') t = row[i - 1];
  else if (key === 'ArrowRight') t = row[i + 1];
  else if (key === 'Home') t = row[0];
  else if (key === 'End') t = row[row.length - 1];
  else {
    const d = key === 'ArrowUp' ? -1 : 1;
    let r = ri + d;
    while (rows[r] && !rows[r].length) r += d; // bỏ qua hàng không có ghế
    const tr = rows[r];
    if (tr && tr.length)
      t = tr.reduce((b, c) => (Math.abs(c.col + c.span / 2 - center) < Math.abs(b.col + b.span / 2 - center) ? c : b));
  }
  return t ?? null;
}

/** Ghế nhận Tab: ghế của mình đầu tiên, nếu không có thì ghế trống đầu tiên, nếu không có thì ghế đầu tiên. */
export function firstFocusable(rows: SeatData[][]): string | undefined {
  const flat = rows.flat();
  return (flat.find((s) => s.status === 'mine') ?? flat.find((s) => s.status === 'available') ?? flat[0])?.id;
}
