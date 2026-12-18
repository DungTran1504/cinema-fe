import { mergeState, PRICES, roomFromSnapshot, ROOMS, sampleState, seatAriaLabel, toSeatStatus } from './room';
import { SeatData } from './model';

const find = (rows: SeatData[][], label: string) => rows.flat().find((s) => s.label === label)!;
const cellsOf = (room: ReturnType<typeof ROOMS.p3>) => room.rows.map((r) => r.cells);

describe('room', () => {
  it('Phòng 3 đúng bố cục', () => {
    const room = ROOMS.p3();
    expect(room.cols).toBe(20);
    expect(room.rows.length).toBe(12);
    const rows = cellsOf(room);
    expect(find(rows, 'F5').type).toBe('vip');
    expect(find(rows, 'F4').type).toBe('standard');
    const l = room.rows.find((r) => r.label === 'L')!.cells;
    expect(l.every((c) => c.type === 'couple' && c.span === 2)).toBe(true);
    expect(find(rows, 'A5').col).toBe(5);
    expect(find(rows, 'A5').status).toBe('available');
  });

  it('sampleState §12', () => {
    const st = sampleState(ROOMS.p3());
    const status = (v: (typeof st)[string]) => (typeof v === 'string' ? v : v.status);
    expect(status(st['F7'])).toBe('mine');
    expect(status(st['F8'])).toBe('mine');
    expect(Object.values(st).filter((v) => status(v) === 'held').length).toBe(6);
    expect(Object.values(st).filter((v) => status(v) === 'blocked').length).toBe(2);
  });

  it('nhãn đọc', () => {
    const f5 = find(cellsOf(ROOMS.p3()), 'F5');
    expect(seatAriaLabel(f5, PRICES.vip, 'customer')).toBe('Ghế F5, VIP, 95.000 đồng, còn trống');
    const held = { ...f5, status: 'held' as const, heldBy: 'counter' as const };
    expect(seatAriaLabel(held, PRICES.vip, 'cashier').endsWith('quầy khác đang giữ')).toBe(true);
    expect(seatAriaLabel(held, PRICES.vip, 'customer').endsWith('người khác đang giữ')).toBe(true);
  });

  it('roomFromSnapshot', () => {
    const room = roomFromSnapshot({
      roomName: 'Phòng 1',
      cols: 2,
      rowLabels: ['A', 'B'],
      seats: [
        { seatId: 'u2', label: 'A2', type: 'NORMAL', status: 'AVAILABLE', heldBy: null, row: 0, col: 1, span: 1 },
        { seatId: 'u1', label: 'A1', type: 'VIP', status: 'PENDING_PAYMENT', heldBy: 'ONLINE', row: 0, col: 0, span: 1 },
        { seatId: 'u3', label: 'B1', type: 'COUPLE', status: 'SOLD', heldBy: null, row: 1, col: 0, span: 2 },
      ],
    });
    expect(room.name).toBe('Phòng 1');
    expect(room.cols).toBe(2);
    expect(room.rows[0].label).toBe('A');
    const a1 = room.rows[0].cells[0];
    expect(a1).toMatchObject({ id: 'u1', label: 'A1', row: 'A', number: 1, type: 'vip', status: 'held', heldBy: 'online', col: 0, span: 1 });
    expect(room.rows[0].cells[1].id).toBe('u2');
    expect(room.rows[1].cells[0]).toMatchObject({ id: 'u3', row: 'B', type: 'couple', status: 'sold', span: 2 });
  });

  it('trạng thái lạ', () => {
    expect(toSeatStatus('XYZ')).toBe('blocked');
    expect(toSeatStatus('HELD')).toBe('held');
    expect(toSeatStatus('BLOCKED')).toBe('blocked');
    expect(toSeatStatus('AVAILABLE')).toBe('available');
  });

  it('mergeState', () => {
    const rows = mergeState(ROOMS.p1(), { A1: 'sold', A2: { status: 'held', heldBy: 'counter' } });
    expect(find(rows, 'A1').status).toBe('sold');
    expect(find(rows, 'A2')).toMatchObject({ status: 'held', heldBy: 'counter' });
    expect(find(rows, 'A3').status).toBe('available');
  });
});
