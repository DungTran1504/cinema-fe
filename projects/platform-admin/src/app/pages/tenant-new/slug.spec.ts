import { cleanSlug, slugProblem, typable } from './slug';

const FORM = 'Chỉ dùng chữ thường không dấu, số và dấu gạch ngang, 3–32 ký tự';
const reserved = (x: string) => `“${x}” là tên dành riêng của hệ thống. Chọn tên khác.`;

describe('slugProblem', () => {
  it.each([
    ['', 'Nhập tên miền con'],
    ['ab', FORM],
    ['a'.repeat(33), FORM],
    ['-ab', FORM],
    ['ab-', FORM],
    ['Rap_A', FORM],
    ['rạp-sen', FORM],
    ['sen.hong', FORM],
    // hai ký tự nên sai dạng trước khi xét tới tên dành riêng
    ['ws', FORM],
    ...['admin', 'platform', 'pay', 'api', 'www', 'grafana', 'mail'].map((x) => [x, reserved(x)]),
    ['may-xanh', '“may-xanh” đã có rạp dùng.'],
  ])('%s ⇒ %s', (slug, want) => {
    expect(slugProblem(slug, ['hai-dang', 'may-xanh'])).toBe(want);
  });

  it.each(['abc', 'a'.repeat(32), 'rap-hai-dang', '123', 'a--b', 'admin2'])('%s dùng được', (slug) => {
    expect(slugProblem(slug, ['hai-dang', 'may-xanh'])).toBeUndefined();
    // cùng danh sách đó phải chặn được chính tên này
    expect(slugProblem(slug, [slug])).toBe(`“${slug}” đã có rạp dùng.`);
  });
});

describe('cleanSlug', () => {
  const LOCAL = '.localhost:4200';
  it.each([
    ['Sen Hong', LOCAL, 'senhong'],
    ['  sen-hong\n', LOCAL, 'sen-hong'],
    ['Sen Hồng', LOCAL, 'senhồng'],
    ['http://Sen-Hong.localhost:4200/phim?x=1', LOCAL, 'sen-hong'],
    ['sen-hong.localhost:4200', LOCAL, 'sen-hong'],
    ['https://sen-hong.rapphim.vn', '.rapphim.vn', 'sen-hong'],
    // địa chỉ ở tên miền khác: để nguyên cho ô báo sai, không đoán
    ['https://sen-hong.example.com', '.rapphim.vn', 'https://sen-hong.example.com'],
    // đang gõ dở, chưa phải địa chỉ của mình
    ['sen/', LOCAL, 'sen/'],
    // không suy được tên miền của trang bán vé
    ['Sen-Hong.x.vn', '', 'sen-hong.x.vn'],
  ])('%j với %j ⇒ %s', (text, domain, want) => {
    expect(cleanSlug(text, domain)).toBe(want);
  });
});

describe('typable', () => {
  it.each(['', 's', 'sen', 'sen-', 'admin', 'a'.repeat(32)])('%j: gõ tiếp là có thể đúng', (slug) => expect(typable(slug)).toBe(true));
  it.each(['-sen', 'rạp', 'sen_', 'sen.', 'a'.repeat(33)])('%j: gõ tiếp cũng sai', (slug) => expect(typable(slug)).toBe(false));
});
