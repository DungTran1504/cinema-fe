import { CheckinResult } from '@cinema/api-client';
import { DayShow } from '../../shared/day-shows';
import { defaultShow, GateContext, gateView } from './gate.model';

const vn = (hm: string, day = '2026-12-12') => new Date(`${day}T${hm}:00+07:00`);
/** Như CheckinService.result(): vé tìm thấy thì đủ trường, chỉ usedAt có thể null. */
const found = (result: CheckinResult['result'], p: Partial<CheckinResult> = {}): CheckinResult => ({
  result, seatLabels: ['F7', 'F8'], roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', usedAt: null, cinemaId: 'c1', cinemaName: 'Mây Xanh Quận 1',
  movieTitle: 'Hành Tinh Cuối Cùng', orderCode: '9PUUA8UA', guests: 2, ...p,
});
/** Như CheckinResult.of(): chỉ có mã kết quả. */
const bare = (result: CheckinResult['result']): CheckinResult => ({
  result, seatLabels: [], roomName: null, startsAt: null, usedAt: null, cinemaId: null, cinemaName: null, movieTitle: null, orderCode: null, guests: 0,
});
const ctx = (p: Partial<GateContext> = {}): GateContext => ({ now: vn('19:24'), cinemaId: 'c1', tenant: 'Rạp Mây Xanh', manual: false, lostBefore: false, ...p });

const LATE = found('WRONG_SHOWTIME', { seatLabels: ['C5', 'C6'], startsAt: '2026-12-12T14:45:00Z' });
const USED = found('ALREADY_USED', { seatLabels: ['H4'], guests: 1, usedAt: '2026-12-12T12:12:00Z' });

describe('gateView', () => {
  it('hợp lệ', () => {
    expect(gateView(found('VALID'), ctx())).toEqual({
      ok: true, main: 'Phòng 3 · 19:30', seat: 'Ghế F7, F8', sub: 'Hành Tinh Cuối Cùng · 2 khách', log: 'Ghế F7, F8 · Phòng 3 · 2 khách',
    });
  });

  it('hợp lệ một khách, ghế đôi', () => {
    const one = gateView(found('VALID', { seatLabels: ['E12'], guests: 1 }), ctx());
    expect([one.seat, one.sub, one.log]).toEqual(['Ghế E12', 'Hành Tinh Cuối Cùng · 1 khách', 'Ghế E12 · Phòng 3']);
    const couple = gateView(found('VALID', { seatLabels: ['L5'], guests: 2 }), ctx());
    expect([couple.sub, couple.log]).toEqual(['Hành Tinh Cuối Cùng · 2 khách', 'Ghế L5 · Phòng 3 · 2 khách']);
  });

  it('đã dùng', () => {
    expect(gateView(USED, ctx())).toEqual({
      ok: false, main: 'Vé đã dùng lúc 19:12', sub: 'Ghế H4 · Phòng 3 · suất 19:30', log: 'Vé đã dùng lúc 19:12 · Ghế H4',
    });
  });

  it('đã dùng khác ngày', () => {
    // 23:50 ngày 11/12 giờ VN vẫn là 11/12 giờ UTC; so theo giờ VN mới ra khác ngày với 00:20 ngày 12/12
    const r = found('ALREADY_USED', { seatLabels: ['H4'], startsAt: '2026-12-11T17:10:00Z', usedAt: '2026-12-11T16:50:00Z' });
    const v = gateView(r, ctx({ now: vn('00:20') }));
    expect([v.main, v.sub]).toEqual(['Vé đã dùng lúc 23:50 · 11/12', 'Ghế H4 · Phòng 3 · suất 00:10']);
    expect(v.log).toBe('Vé đã dùng lúc 23:50 · 11/12 · Ghế H4');
  });

  it('từng mất mạng', () => {
    const v = gateView(USED, ctx({ lostBefore: true }));
    expect(v.main).toBe('Vé đã dùng lúc 19:12');
    expect(v.sub).toBe('Ghế H4 · Phòng 3 · suất 19:30. Lần quét trước của máy này bị mất mạng, vé có thể vừa được ghi nhận lúc đó.');
    // chỉ vé đã dùng mới cần lời này
    expect(gateView(found('VALID'), ctx({ lostBefore: true }))).toEqual(gateView(found('VALID'), ctx()));
  });

  it('sai suất cùng ngày', () => {
    const main = 'Sai suất chiếu — vé suất 21:45';
    expect(gateView(LATE, ctx())).toEqual({ ok: false, main, sub: 'Hành Tinh Cuối Cùng · Phòng 3 · Ghế C5, C6. Mời khách quay lại lúc 21:30.', log: main });
  });

  it('giờ mời quay lại đã qua thì bỏ câu mời', () => {
    expect(gateView(LATE, ctx({ now: vn('21:29') })).sub).toContain('Mời khách quay lại lúc 21:30.');
    expect(gateView(LATE, ctx({ now: vn('21:30') })).sub).toBe('Hành Tinh Cuối Cùng · Phòng 3 · Ghế C5, C6');
    expect(gateView(LATE, ctx({ now: vn('22:10') })).sub).toBe('Hành Tinh Cuối Cùng · Phòng 3 · Ghế C5, C6');
  });

  it('sai suất khác ngày', () => {
    const v = gateView(found('WRONG_SHOWTIME', { startsAt: '2026-12-13T12:30:00Z' }), ctx());
    expect([v.main, v.sub]).toEqual(['Sai suất chiếu — vé suất 19:30 · CN · 13/12', 'Hành Tinh Cuối Cùng · Phòng 3 · Ghế F7, F8']);
  });

  it('suất ngay sau nửa đêm: ngày mai, nhưng giờ mời vẫn là tối nay', () => {
    const v = gateView(found('WRONG_SHOWTIME', { startsAt: '2026-12-12T17:10:00Z' }), ctx());
    expect([v.main, v.sub]).toEqual(['Sai suất chiếu — vé suất 00:10 · CN · 13/12', 'Hành Tinh Cuối Cùng · Phòng 3 · Ghế F7, F8. Mời khách quay lại lúc 23:55.']);
  });

  it('khác cụm', () => {
    const v = gateView(found('WRONG_SHOWTIME', { cinemaId: 'c2', cinemaName: 'Mây Xanh Thủ Đức', startsAt: '2026-12-12T14:45:00Z' }), ctx());
    const main = 'Sai cụm rạp — vé ở Mây Xanh Thủ Đức';
    expect(v).toEqual({ ok: false, main, sub: 'Hành Tinh Cuối Cùng · Phòng 3 · Ghế F7, F8 · suất 21:45', log: main });
  });

  it('vé rạp khác', () => {
    const main = 'Vé không thuộc rạp này';
    expect(gateView(bare('WRONG_TENANT'), ctx())).toEqual({ ok: false, main, sub: 'Mã vé không có trong hệ thống của Rạp Mây Xanh.', log: main });
  });

  it('nhập tay không thấy', () => {
    const v = gateView(bare('INVALID'), ctx({ manual: true }));
    expect([v.ok, v.main, v.sub]).toEqual([false, 'Vé không thuộc rạp này', 'Mã vé không có trong hệ thống của Rạp Mây Xanh.']);
  });

  it('quét phải QR lạ', () => {
    const v = gateView(bare('INVALID'), ctx());
    expect([v.ok, v.main, v.log]).toEqual([false, 'Mã QR không phải vé xem phim', 'Mã QR không phải vé xem phim']);
    expect(v.sub).toBe('Mời khách mở mã QR trên vé đã mua.');
  });

  it('vé đã hủy', () => {
    const main = 'Vé đã bị hủy';
    expect(gateView(found('VOID'), ctx())).toEqual({ ok: false, main, sub: 'Đơn 9PUUA8UA đã hủy.', log: main });
  });

  it('thiếu dữ liệu thì bỏ phần đó, không hiện null', () => {
    for (const result of ['VALID', 'ALREADY_USED', 'WRONG_SHOWTIME', 'WRONG_TENANT', 'VOID', 'INVALID'] as const)
      for (const manual of [true, false]) {
        const text = Object.values(gateView(bare(result), ctx({ manual }))).join('|');
        expect(text, result).not.toMatch(/null|undefined|NaN|Invalid/);
      }
  });
});

describe('defaultShow', () => {
  const show = (id: string, time: string, minutes = 128): DayShow =>
    ({ id, startMs: vn(time).getTime(), endMs: vn(time).getTime() + minutes * 60_000, time }) as DayShow;
  const shows = [show('chieu', '17:00'), show('toi', '19:30'), show('ke', '20:00'), show('khuya', '22:30')];
  const at = (hm: string) => defaultShow(shows, vn(hm).getTime());

  it('đang giờ vào cửa', () => {
    expect(at('19:20')).toBe('toi');
    expect(at('19:40')).toBe('toi');
  });

  it('giữa hai suất thì theo suất gần hơn, cách đều thì suất sắp chiếu', () => {
    expect(at('19:44')).toBe('toi');
    expect(at('19:45')).toBe('ke');
    expect(at('19:46')).toBe('ke');
  });

  it('suất gần nhất đã hết phim thì bỏ qua', () => {
    const short = [show('ngan', '19:00', 20), show('sau', '20:30')];
    expect(defaultShow(short, vn('19:19').getTime())).toBe('ngan');
    expect(defaultShow(short, vn('19:20').getTime())).toBe('sau');
  });

  it('hết suất', () => {
    expect(defaultShow(shows, vn('23:59').getTime() + 60 * 60_000)).toBe('all');
    expect(defaultShow([], vn('10:00').getTime())).toBe('all');
  });
});
