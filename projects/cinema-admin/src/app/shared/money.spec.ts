import { parseMoney, typeMoney } from './money';

describe('money', () => {
  it('dán số có phần lẻ từ Excel, sao kê: bỏ phần lẻ, không nhân 100 lần', () => {
    expect(['85.000,00', '85,000.00', '1.250.000,50 ₫', '85000,00', '85000.00'].map(parseMoney)).toEqual([85_000, 85_000, 1_250_000, 85_000, 85_000]);
  });

  it('ngăn nghìn bằng dấu cách, nháy đơn; phần lẻ một chữ số', () => {
    const pasted = ['85 000,00', '85\u00a0000,00', '85\u202f000,00', "85'000.00", '85’000.00', '85.000,0', '85000.0', '85,000.5', '1 250 000,50 ₫'];
    expect(pasted.map(parseMoney)).toEqual([85_000, 85_000, 85_000, 85_000, 85_000, 85_000, 85_000, 85_000, 1_250_000]);
  });

  it('số nguyên đủ kiểu viết, và ô đang gõ hay xóa dở', () => {
    expect(['85.000 ₫', '85,000', '85 000', '85000', '', 'abc'].map(parseMoney)).toEqual([85_000, 85_000, 85_000, 85_000, null, null]);
    // xóa hoặc gõ thêm một chữ số ở ô đang có dấu chấm
    expect(['85.00', '1.234.56', '85.0000', '1.23'].map(parseMoney)).toEqual([8_500, 123_456, 850_000, 123]);
  });

  it('dán vào ô: viết lại có dấu chấm, con trỏ ở cuối', () => {
    const el = document.createElement('input');
    el.value = '85.000,00';
    el.setSelectionRange(9, 9);
    expect([typeMoney(el), el.value, el.selectionStart]).toEqual([85_000, '85.000', 6]);
  });
});
