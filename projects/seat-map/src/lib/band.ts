import { PaintCell, SeatData } from './model';
import { Rect, View } from './viewport';

/** Các ô giao với khung chọn (toạ độ khung nhìn), đổi về toạ độ canvas. */
export function hitIds(pos: Record<string, Rect>, band: Rect, view: View): string[] {
  const bx = (band.x - view.x) / view.k;
  const by = (band.y - view.y) / view.k;
  const bw = band.w / view.k;
  const bh = band.h / view.k;
  return Object.entries(pos)
    .filter(([, q]) => q.x < bx + bw && q.x + q.w > bx && q.y < by + bh && q.y + q.h > by)
    .map(([id]) => id);
}

/** Thu ngân kéo vùng: chỉ lấy ghế trống, tối đa phần còn được chọn. */
export function pickForCounter(hit: SeatData[], mineCount: number, maxSeats: number): { pick: SeatData[]; overLimit: boolean } {
  const pickable = hit.filter((s) => s.status === 'available');
  const room = Math.max(0, maxSeats - mineCount);
  return { pick: pickable.slice(0, room), overLimit: pickable.length > room };
}

/** Trình vẽ: khoá `cell:<hàng>:<cột>` là ô trống, còn lại là mã ghế. */
export function paintCells(ids: string[], byId: ReadonlyMap<string, SeatData>): PaintCell[] {
  return ids.flatMap((id): PaintCell[] => {
    if (id.startsWith('cell:')) {
      const [row, col] = id.slice(5).split(':');
      return [{ row, col: +col }];
    }
    const s = byId.get(id);
    return s ? [{ row: s.row, col: s.col, seatId: s.id }] : [];
  });
}
