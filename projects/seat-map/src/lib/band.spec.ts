import { hitIds, paintCells, pickForCounter } from './band';
import { SeatData, SeatStatus } from './model';
import { mergeState, ROOMS } from './room';

const seat = (id: string, status: SeatStatus): SeatData => ({
  id,
  label: id,
  row: id[0],
  number: Number(id.slice(1)),
  type: 'standard',
  status,
  col: 0,
  span: 1,
});

describe('band', () => {
  it('hitIds đổi khung chọn về toạ độ canvas', () => {
    const pos = {
      A1: { x: 60, y: 0, w: 28, h: 28 },
      A2: { x: 100, y: 0, w: 28, h: 28 },
      'cell:A:4': { x: 70, y: 0, w: 28, h: 28 },
      B1: { x: 60, y: 40, w: 28, h: 28 },
    };
    // khung màn hình x 0..60 ⇒ canvas x 50..80 khi k=2, x=-100
    expect(hitIds(pos, { x: 0, y: 0, w: 60, h: 60 }, { k: 2, x: -100, y: 0 })).toEqual(['A1', 'cell:A:4']);
  });

  it('pickForCounter chỉ lấy ghế trống, đủ phần còn được chọn', () => {
    const hit = [seat('A1', 'available'), seat('A2', 'sold'), seat('A3', 'available'), seat('A4', 'available'), seat('A5', 'available')];
    const r = pickForCounter(hit, 6, 8);
    expect(r.pick.map((s) => s.id)).toEqual(['A1', 'A3']);
    expect(r.overLimit).toBe(true);
  });

  it('pickForCounter trong giới hạn', () => {
    const r = pickForCounter([seat('A1', 'available'), seat('A2', 'held')], 0, 8);
    expect(r.pick.map((s) => s.id)).toEqual(['A1']);
    expect(r.overLimit).toBe(false);
  });

  it('pickForCounter đã đủ ghế', () => {
    const r = pickForCounter([seat('A1', 'available')], 8, 8);
    expect(r.pick).toEqual([]);
    expect(r.overLimit).toBe(true);
  });

  it('paintCells', () => {
    const byId = new Map(mergeState(ROOMS.p1(), {}).flat().map((s) => [s.id, s]));
    expect(paintCells(['cell:A:4', 'A1', 'khong-co'], byId)).toEqual([
      { row: 'A', col: 4 },
      { row: 'A', col: 0, seatId: 'A1' },
    ]);
  });
});
