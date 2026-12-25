import { PriceType, RoomSeat } from '@cinema/api-client';
import { LAYOUTS } from '../editor/editor.fixture';
import { Q1, roomOf } from './rooms.fixture';
import { cinemaLine, roomMix } from './rooms.model';

const seats = (type: PriceType, n: number, broken = 0): RoomSeat[] =>
  Array.from({ length: n }, (_, i) => ({ row: 0, col: i, span: 1, type, label: `A${i + 1}`, broken: i < broken }));
const hall = (list: RoomSeat[]) => roomOf('Phòng 9', { rows: 1, cols: 20, rowLabels: ['A'], seats: list });

describe('roomMix', () => {
  it('đủ loại, tổng gồm cả ghế hỏng', () => {
    expect(roomMix(roomOf('Phòng 3', LAYOUTS.p3))).toEqual({ total: '207 ghế', mix: '158\u00a0thường · 40\u00a0VIP · 9\u00a0đôi · 2\u00a0hỏng' });
  });

  it('chỉ một loại; không có ghế hỏng thì không nhắc', () => {
    expect(roomMix(hall(seats('NORMAL', 12)))).toEqual({ total: '12 ghế', mix: '12\u00a0thường' });
    expect(roomMix(hall(seats('COUPLE', 6, 1)))).toEqual({ total: '6 ghế', mix: '6\u00a0đôi · 1\u00a0hỏng' });
  });

  it('phòng chưa có ghế', () => {
    expect(roomMix(hall([]))).toEqual({ total: '0 ghế', mix: '' });
  });
});

describe('cinemaLine', () => {
  it('địa chỉ, giờ mở cửa; thiếu phần nào thì bỏ cả chữ và dấu chấm', () => {
    expect(cinemaLine(Q1)).toBe('Tầng 5, 88 đường Mây Xanh, Quận 1, TP Hồ Chí Minh · mở cửa 08:00 – 24:00');
    expect(cinemaLine({ ...Q1, openingHours: null })).toBe('Tầng 5, 88 đường Mây Xanh, Quận 1, TP Hồ Chí Minh');
    expect(cinemaLine({ ...Q1, address: ' ' })).toBe('Mở cửa 08:00 – 24:00');
    expect(cinemaLine({ ...Q1, address: null, openingHours: '' })).toBe('');
  });
});
