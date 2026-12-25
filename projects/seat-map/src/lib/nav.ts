import { Room, SeatData } from './model';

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

/** Một ô trong lưới của trình vẽ, theo chữ hàng và cột (từ 0). */
export interface GridPos {
  row: string;
  col: number;
}

/** Ghế đang chiếm cột `col` của một hàng, kể cả nửa sau của ghế đôi. */
export function seatAt(cells: SeatData[], col: number): SeatData | undefined {
  return cells.find((c) => c.col <= col && col < c.col + c.span);
}

/** Trình vẽ: ô kế tiếp khi bấm phím, đi qua cả ô trống; tới mép thì đứng yên. */
export function moveCell(room: Room, from: GridPos, key: NavKey): GridPos {
  let r = room.rows.findIndex((x) => x.label === from.row);
  if (r < 0) return from;
  const seat = seatAt(room.rows[r].cells, from.col);
  const col = seat?.col ?? from.col;
  let c = col;
  if (key === 'ArrowLeft') c = Math.max(0, col - 1);
  else if (key === 'ArrowRight') {
    const next = col + (seat?.span ?? 1);
    if (next < room.cols) c = next;
  } else if (key === 'Home') c = 0;
  else if (key === 'End') c = room.cols - 1;
  else r = clampIndex(r + (key === 'ArrowUp' ? -1 : 1), room.rows.length);
  return cellPos(room, r, c);
}

/** Trình vẽ: chỗ đang đứng sau khi phòng đổi; ô không còn thì về ô gần nhất. `before` là phòng trước khi đổi. */
export function nearestCell(room: Room, at: GridPos | null, before?: Room): GridPos | null {
  if (!room.rows.length || !room.cols) return null;
  if (!at) return cellPos(room, 0, 0);
  const byLabel = (rows: Room['rows'] = []) => rows.findIndex((x) => x.label === at.row);
  const r = byLabel(room.rows);
  return cellPos(room, r < 0 ? clampIndex(byLabel(before?.rows), room.rows.length) : r, clampIndex(at.col, room.cols));
}

const clampIndex = (i: number, length: number) => Math.min(length - 1, Math.max(0, i));

function cellPos(room: Room, r: number, col: number): GridPos {
  const { label, cells } = room.rows[r];
  return { row: label, col: seatAt(cells, col)?.col ?? col };
}
