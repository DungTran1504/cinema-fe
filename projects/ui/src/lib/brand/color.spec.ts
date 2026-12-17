import { contrast, isHexColor } from './color';

describe('contrast', () => {
  it('trắng trên đen là 21:1', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
  });

  it('nút Mây Xanh đủ AA với chữ trắng', () => {
    expect(contrast('#2073df', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('hex 3 ký tự và chữ hoa cho cùng kết quả', () => {
    expect(contrast('#F53', '#000')).toBe(contrast('#ff5533', '#000000'));
  });
});

describe('isHexColor', () => {
  it.each(['#2f80ed', '#F53'])('nhận %s', (s) => expect(isHexColor(s)).toBe(true));
  it.each(['', 'red', '#12345', '2f80ed'])('từ chối "%s"', (s) => expect(isHexColor(s)).toBe(false));
});
