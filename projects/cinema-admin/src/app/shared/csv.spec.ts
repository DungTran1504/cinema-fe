import { toCsvText } from './csv';

describe('toCsvText', () => {
  /** Một ô, bỏ BOM ở đầu và CRLF ở cuối. */
  const cell = (v: string | number) => toCsvText([[v]]).slice(1, -2);

  it('có BOM, ô cách nhau dấu phẩy, mỗi dòng kết thúc bằng CRLF', () => {
    expect(toCsvText([['Mã đơn', 'Tổng tiền'], [], ['MX-7K3Q9P', 190_000]])).toBe('\uFEFFMã đơn,Tổng tiền\r\n\r\nMX-7K3Q9P,190000\r\n');
  });

  it('ô có dấu phẩy, nháy kép, xuống dòng thì bọc nháy', () => {
    expect(['F7, F8', 'Mèo "Mun"', 'một\r\nhai', 'một\nhai'].map(cell)).toEqual(['"F7, F8"', '"Mèo ""Mun"""', '"một\r\nhai"', '"một\nhai"']);
  });

  it('chữ mở đầu như công thức Excel, hoặc bằng tab, xuống dòng, thì thêm dấu nháy đơn', () => {
    expect(['=1+1', '+84901234567', '-1', '@SUM(A1)', '\t=1'].map(cell)).toEqual(["'=1+1", "'+84901234567", "'-1", "'@SUM(A1)", "'\t=1"]);
    expect(['=HYPERLINK("http://x","y")', '\r=1', '\n=1'].map(cell)).toEqual([`"'=HYPERLINK(""http://x"",""y"")"`, `"'\r=1"`, `"'\n=1"`]);
  });

  it('số để nguyên, kể cả số âm; dấu ở giữa chữ không đụng tới', () => {
    expect([-5_000, 0, 'A-1', '0912 345 678'].map(cell)).toEqual(['-5000', '0', 'A-1', '0912 345 678']);
  });
});
