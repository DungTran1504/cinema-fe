import { firstFocusable, GridPos, moveCell, moveFocus, nearestCell, NavKey } from './nav';
import { mergeState, roomFromSnapshot, ROOMS } from './room';
import { Room, SeatData } from './model';

const rows = mergeState(ROOMS.p3(), {});
const seat = (rs: SeatData[][], label: string) => rs.flat().find((s) => s.label === label)!;

describe('nav', () => {
  it('ArrowRight qua lối đi', () => {
    expect(moveFocus(rows, seat(rows, 'A4'), 'ArrowRight')?.label).toBe('A5');
  });

  it('ArrowDown sang ghế đôi gần cột nhất', () => {
    // K10 ở cột 10 (tâm 10,5); ghế đôi L5 ở cột 9–10 (tâm 10)
    expect(moveFocus(rows, seat(rows, 'K10'), 'ArrowDown')?.label).toBe('L5');
  });

  it('ArrowUp từ hàng A thì không đi', () => {
    expect(moveFocus(rows, seat(rows, 'A3'), 'ArrowUp')).toBeNull();
  });

  it('Home/End đầu cuối hàng', () => {
    expect(moveFocus(rows, seat(rows, 'F9'), 'Home')?.label).toBe('F1');
    expect(moveFocus(rows, seat(rows, 'F9'), 'End')?.label).toBe('F18');
  });

  it('ArrowLeft ở đầu hàng thì không đi', () => {
    expect(moveFocus(rows, seat(rows, 'F1'), 'ArrowLeft')).toBeNull();
  });

  it('firstFocusable', () => {
    expect(firstFocusable(mergeState(ROOMS.p3(), { C3: 'mine', A1: 'sold' }))).toBe('C3');
    expect(firstFocusable(mergeState(ROOMS.p3(), { A1: 'sold' }))).toBe('A2');
  });

  it('hàng trống ở giữa không kẹt', () => {
    const room = roomFromSnapshot({
      roomName: 'P',
      cols: 2,
      rowLabels: ['A', 'B', 'C'],
      seats: [
        { seatId: 'a1', label: 'A1', type: 'NORMAL', status: 'AVAILABLE', heldBy: null, row: 0, col: 0, span: 1 },
        { seatId: 'c1', label: 'C1', type: 'NORMAL', status: 'AVAILABLE', heldBy: null, row: 2, col: 0, span: 1 },
      ],
    });
    const rs = mergeState(room, {});
    expect(moveFocus(rs, seat(rs, 'A1'), 'ArrowDown')?.label).toBe('C1');
    expect(moveFocus(rs, seat(rs, 'C1'), 'ArrowUp')?.label).toBe('A1');
    expect(moveFocus(rs, seat(rs, 'C1'), 'ArrowDown')).toBeNull();
  });
});

/** Mỗi chuỗi là một hàng: `s` ghế đơn, `cc` ghế đôi, `.` ô trống. */
function sketch(...lines: string[]): Room {
  const rows = lines.map((line, i) => {
    const row = 'ABCDEFGH'[i];
    const cells = [...line.matchAll(/s|cc/g)].map(({ index: col, 0: t }): SeatData => {
      const id = `${row}:${col}`;
      return { id, label: id, row, number: col, type: t === 'cc' ? 'couple' : 'standard', status: 'available', col, span: t === 'cc' ? 2 : 1 };
    });
    return { label: row, cells };
  });
  return { name: 'P', cols: lines[0]?.length ?? 0, rows };
}
const pos = (p: string): GridPos => ({ row: p[0], col: +p[1] });

describe('moveCell', () => {
  const room = sketch(
    '.....', // A
    's.ccs', // B
    'cc.cc', // C
  );

  it.each<[string, string, NavKey, string]>([
    ['sang trái', 'A1', 'ArrowLeft', 'A0'],
    ['sang phải', 'A1', 'ArrowRight', 'A2'],
    ['đi lên', 'B1', 'ArrowUp', 'A1'],
    ['đi xuống', 'A1', 'ArrowDown', 'B1'],
    ['ghế đơn sang ô trống', 'B0', 'ArrowRight', 'B1'],
    ['mép trái đứng yên', 'A0', 'ArrowLeft', 'A0'],
    ['mép phải đứng yên', 'A4', 'ArrowRight', 'A4'],
    ['hàng đầu đứng yên', 'A3', 'ArrowUp', 'A3'],
    ['hàng cuối đứng yên', 'C2', 'ArrowDown', 'C2'],
    ['ghế đôi sát mép phải đứng yên', 'C3', 'ArrowRight', 'C3'],
    ['vào ghế đôi từ bên trái', 'B1', 'ArrowRight', 'B2'],
    ['vào ghế đôi từ bên phải thì về cột đầu của ghế', 'B4', 'ArrowLeft', 'B2'],
    ['rời ghế đôi sang phải thì nhảy 2 cột', 'B2', 'ArrowRight', 'B4'],
    ['rời ghế đôi sang trái', 'B2', 'ArrowLeft', 'B1'],
    ['đang ở nửa sau của ghế đôi, sang phải', 'B3', 'ArrowRight', 'B4'],
    ['đang ở nửa sau của ghế đôi, sang trái', 'B3', 'ArrowLeft', 'B1'],
    ['xuống nửa sau của ghế đôi thì về cột đầu', 'A3', 'ArrowDown', 'B2'],
    ['ghế đơn xuống ghế đôi', 'B4', 'ArrowDown', 'C3'],
    ['ghế đôi lên ghế đơn', 'C0', 'ArrowUp', 'B0'],
    ['ghế đôi lên ghế đôi', 'C3', 'ArrowUp', 'B2'],
    ['ghế đôi xuống ô trống', 'B2', 'ArrowDown', 'C2'],
    ['Home', 'B4', 'Home', 'B0'],
    ['End', 'B0', 'End', 'B4'],
    ['Home ở hàng trống', 'A3', 'Home', 'A0'],
    ['End ở hàng kết thúc bằng ghế đôi', 'C0', 'End', 'C3'],
  ])('%s: %s %s ⇒ %s', (_, from, key, to) => {
    expect(moveCell(room, pos(from), key)).toEqual(pos(to));
  });
});

describe('nearestCell', () => {
  it('chưa đứng ở đâu thì là ô đầu của hàng đầu; phòng không có ô thì không có', () => {
    expect(nearestCell(sketch('.s', 's.'), null)).toEqual(pos('A0'));
    expect(nearestCell(sketch(), null)).toBeNull();
    expect(nearestCell({ name: 'P', cols: 0, rows: [{ label: 'A', cells: [] }] }, pos('A0'))).toBeNull();
  });

  it('ô còn đó thì ở nguyên, thành nửa sau của ghế đôi thì về đầu ghế', () => {
    expect(nearestCell(sketch('...', 's.s'), pos('B1'))).toEqual(pos('B1'));
    expect(nearestCell(sketch('...', 'cc.'), pos('B1'))).toEqual(pos('B0'));
  });

  it('hàng hoặc cột bị bớt thì về ô gần nhất còn lại', () => {
    const before = sketch('.....', '.....', '.....', '.....');
    const after = sketch('...', '.cc');
    expect(nearestCell(after, pos('A4'), before)).toEqual(pos('A2'));
    expect(nearestCell(after, pos('D0'), before)).toEqual(pos('B0'));
    expect(nearestCell(after, pos('D4'), before)).toEqual(pos('B1'));
  });
});
