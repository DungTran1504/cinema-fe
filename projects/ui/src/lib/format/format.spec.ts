import { formatClock, formatDayLabel, formatDuration, formatTime, formatVND, nextDays, speakVND } from './format';

describe('formatVND', () => {
  it('chấm phân cách nghìn, khoảng trắng không ngắt trước ₫', () => {
    expect(formatVND(75000)).toBe('75.000 ₫');
    expect(formatVND(1234567)).toBe('1.234.567 ₫');
  });

  it('bỏ đơn vị khi unit=false', () => {
    expect(formatVND(75000, { unit: false })).toBe('75.000');
  });

  it('đọc cho trình đọc màn hình', () => {
    expect(speakVND(95000)).toBe('95.000 đồng');
  });
});

describe('formatDuration', () => {
  it('kiểu ngắn', () => expect(formatDuration(128)).toBe('128 phút'));
  it('kiểu dài', () => {
    expect(formatDuration(128, 'long')).toBe('2 giờ 8 phút');
    expect(formatDuration(120, 'long')).toBe('2 giờ');
    expect(formatDuration(45, 'long')).toBe('45 phút');
  });
});

describe('formatClock', () => {
  it('mm:ss', () => {
    expect(formatClock(462)).toBe('07:42');
    expect(formatClock(600)).toBe('10:00');
  });
  it('làm tròn lên số giây lẻ', () => expect(formatClock(599.2)).toBe('10:00'));
  it('âm thì 00:00', () => expect(formatClock(-3)).toBe('00:00'));
});

describe('giờ Việt Nam, không theo múi giờ máy', () => {
  it('formatTime', () => {
    expect(formatTime(new Date('2026-12-12T12:30:00Z'))).toBe('19:30');
    expect(formatTime(new Date('2026-12-12T17:05:00Z'))).toBe('00:05');
  });

  it('Hôm nay', () => {
    expect(formatDayLabel(new Date('2026-12-12T12:30:00Z'), new Date('2026-12-12T01:00:00Z'))).toEqual({
      dow: 'Hôm nay',
      day: '12/12',
      full: 'T7 · 12/12',
    });
  });

  it('qua nửa đêm giờ VN là Ngày mai', () => {
    expect(formatDayLabel(new Date('2026-12-12T17:30:00Z'), new Date('2026-12-12T10:00:00Z'))).toEqual({
      dow: 'Ngày mai',
      day: '13/12',
      full: 'CN · 13/12',
    });
  });

  it('ngày xa hơn hiện thứ', () => {
    expect(formatDayLabel(new Date('2026-12-15T05:00:00Z'), new Date('2026-12-12T05:00:00Z')).dow).toBe('T3');
  });

  it('nextDays bắt đầu từ 00:00 giờ VN', () => {
    expect(nextDays(3, new Date('2026-12-12T20:00:00Z')).map((d) => d.toISOString())).toEqual([
      '2026-12-12T17:00:00.000Z',
      '2026-12-13T17:00:00.000Z',
      '2026-12-14T17:00:00.000Z',
    ]);
  });
});
