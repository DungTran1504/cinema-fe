import { ClockPipe, DayLabelPipe, DurationPipe, TimePipe, VndPipe } from './format.pipes';

describe('pipe định dạng', () => {
  it('vnd', () => {
    expect(new VndPipe().transform(75000)).toBe('75.000 ₫');
    expect(new VndPipe().transform(null)).toBe('');
  });

  it('time nhận chuỗi ISO từ API', () => {
    expect(new TimePipe().transform('2026-12-12T12:30:00Z')).toBe('19:30');
  });

  it('dayLabel', () => {
    expect(new DayLabelPipe().transform('2026-12-12T12:30:00Z', 'day')).toBe('12/12');
    expect(new DayLabelPipe().transform('2026-12-12T12:30:00Z', 'full')).toBe('T7 · 12/12');
  });

  it('clock', () => expect(new ClockPipe().transform(462)).toBe('07:42'));

  it('duration', () => expect(new DurationPipe().transform(128, 'long')).toBe('2 giờ 8 phút'));
});

describe('pipe ngày an toàn', () => {
  it('ngày rỗng/hỏng không ra NaN', () => {
    expect(new DayLabelPipe().transform('')).toBe('');
    expect(new DayLabelPipe().transform('abc')).toBe('');
    expect(new TimePipe().transform('')).toBe('');
    expect(new TimePipe().transform(NaN)).toBe('');
  });

  it('dayLabel nhận today', () => {
    expect(new DayLabelPipe().transform('2026-12-12T17:30:00Z', 'dow', new Date('2026-12-12T17:00:00Z'))).toBe('Hôm nay');
  });
});
