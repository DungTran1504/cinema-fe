import { firstFocusable, moveFocus } from './nav';
import { mergeState, ROOMS } from './room';
import { SeatData } from './model';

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
});
