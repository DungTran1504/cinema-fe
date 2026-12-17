import { applyBrand, BrandTheme, BrandTokens, clearBrand, deriveBrand, themeMode } from './brand';
import { contrast } from './color';

// Giá trị lấy từ tokens.css (đã đối chiếu với color.js gốc).
const cases: [string, BrandTheme, BrandTokens][] = [
  ['#2f80ed', 'dark',  { brand: '#2073df', 'brand-hover': '#0864ce', 'on-brand': '#ffffff', 'brand-soft': '#132b4d', 'brand-ink': '#5a9eff', 'focus-ring': '0 0 0 2px #0c0e13, 0 0 0 4px #5a9eff' }],
  ['#2f80ed', 'light', { brand: '#2073df', 'brand-hover': '#0864ce', 'on-brand': '#ffffff', 'brand-soft': '#e7f1ff', 'brand-ink': '#0f67d2', 'focus-ring': '0 0 0 2px #f4f5f8, 0 0 0 4px #0f67d2' }],
  ['#f2542d', 'dark',  { brand: '#d93b0c', 'brand-hover': '#c22f00', 'on-brand': '#ffffff', 'brand-soft': '#481c12', 'brand-ink': '#ff6742', 'focus-ring': '0 0 0 2px #0c0e13, 0 0 0 4px #ff6742' }],
  ['#f2542d', 'light', { brand: '#d93b0c', 'brand-hover': '#c22f00', 'on-brand': '#ffffff', 'brand-soft': '#ffebe6', 'brand-ink': '#c73100', 'focus-ring': '0 0 0 2px #f4f5f8, 0 0 0 4px #c73100' }],
];

describe('deriveBrand', () => {
  it.each(cases)('deriveBrand(%s, %s) khớp tokens.css', (c, t, want) => {
    expect(deriveBrand(c, t)).toEqual(want);
  });
});

describe('applyBrand', () => {
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('áp lên <html>', () => {
    const t = applyBrand('#f2542d', 'dark');
    const style = document.documentElement.style;
    expect(style.getPropertyValue('--brand')).toBe('#d93b0c');
    expect(style.getPropertyValue('--focus-ring')).toBe('0 0 0 2px #0c0e13, 0 0 0 4px #ff6742');
    expect(t).toEqual(cases[2][2]);
  });

  it('áp lên khối con khai lại bí danh ghế', () => {
    const el = document.createElement('div');
    applyBrand('#2f80ed', 'light', el);
    expect(el.style.getPropertyValue('--brand')).toBe('#2073df');
    expect(el.style.getPropertyValue('--seat-mine')).toBe('var(--brand)');
    expect(el.style.getPropertyValue('--on-seat-mine')).toBe('var(--on-brand)');
    expect(el.style.getPropertyValue('--screen')).toBe('var(--brand)');
  });

  it.each(['red', '', '#12345'])('màu không hợp lệ "%s" thì không ghi gì', (bad) => {
    const el = document.createElement('div');
    expect(applyBrand(bad, 'dark', el)).toBeNull();
    expect(el.getAttribute('style')).toBeNull();
  });
});

describe('deriveBrand với màu sát đen/trắng', () => {
  const HEX = /^#[0-9a-f]{6}$/;
  const extremes = ['#000000', '#ffffff', '#f8f8f8', '#fffff0'];
  const themes: BrandTheme[] = ['dark', 'light'];

  it.each(extremes.flatMap((c) => themes.map((t) => [c, t] as const)))('%s · %s cho đủ màu hợp lệ, đạt AA', (c, t) => {
    const b = deriveBrand(c, t);
    for (const k of ['brand', 'brand-hover', 'on-brand', 'brand-soft', 'brand-ink'] as const) {
      expect(b[k]).toMatch(HEX);
    }
    expect(contrast(b['on-brand'], b.brand)).toBeGreaterThanOrEqual(4.5);
  });

  it('mọi màu trong lưới 216 màu đều cho màu hợp lệ ở cả 2 theme', () => {
    const steps = ['00', '33', '66', '99', 'cc', 'ff'];
    const bad: string[] = [];
    for (const r of steps) for (const g of steps) for (const b of steps) {
      for (const t of themes) {
        const out = deriveBrand(`#${r}${g}${b}`, t);
        if (!HEX.test(out.brand) || !HEX.test(out['brand-hover']) || contrast(out['on-brand'], out.brand) < 4.5) {
          bad.push(`#${r}${g}${b}/${t}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('clearBrand và themeMode', () => {
  it('clearBrand gỡ hết biến', () => {
    const el = document.createElement('div');
    applyBrand('#2f80ed', 'dark', el);
    clearBrand(el);
    expect(el.getAttribute('style') ?? '').toBe('');
  });

  it('themeMode đọc data-theme của html', () => {
    document.documentElement.setAttribute('data-theme', 'light-haidang');
    expect(themeMode()).toBe('light');
    document.documentElement.setAttribute('data-theme', 'dark');
    expect(themeMode()).toBe('dark');
    document.documentElement.removeAttribute('data-theme');
  });
});
