import { applyBrand, BrandTheme, BrandTokens, deriveBrand } from './brand';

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
