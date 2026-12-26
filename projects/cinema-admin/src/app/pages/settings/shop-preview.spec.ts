import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { deriveBrand } from '@cinema/ui';
import { media } from './settings.fixture';
import { ShopPreviewComponent } from './shop-preview';

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(over: { color?: string; logoUrl?: string | null; cluster?: string } = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const f = TestBed.createComponent(ShopPreviewComponent);
  const set = async (o: object) => {
    for (const [k, v] of Object.entries(o)) f.componentRef.setInput(k, v);
    await f.whenStable();
  };
  await set({ name: 'Rạp Mây Xanh', color: '#2f80ed', logoUrl: null, cluster: 'Mây Xanh Quận 1', ...over });
  const root = f.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  return { root, $, set, phone: () => $('[data-theme="dark"]') };
}

describe('ShopPreviewComponent', () => {
  const html = document.documentElement;
  beforeEach(() => html.setAttribute('data-theme', 'light'));
  afterEach(() => {
    html.removeAttribute('data-theme');
    html.removeAttribute('style');
  });

  it('nội dung mẫu như bản thiết kế', async () => {
    const { $, root, phone } = await render();
    expect([text($('.sp-mark')), text($('.sp-head b')), text($('.sp-head .ad-cap'))]).toEqual(['MX', 'Rạp Mây Xanh', 'Mây Xanh Quận 1']);
    expect(text($('.cb-movie__title'))).toBe('Hành Tinh Cuối Cùng');
    expect(text($('.cb-movie__meta'))).toMatch(/^T13.*128 phútKhoa học viễn tưởng$/);
    expect(text($('.cb-movie__group-label'))).toBe('2D Phụ đề');
    expect([...root.querySelectorAll('.cb-showtime')].map((b) => [text(b), b.getAttribute('aria-pressed')])).toEqual([
      ['16:30Hết vé', 'false'], ['19:30còn 98 ghế', 'true'], ['21:45Sắp hết', 'false'],
    ]);
    expect([...root.querySelectorAll('.cb-legend__item')].map(text)).toEqual(['Trống', 'Đang chọn', 'Người khác đang giữ']);
    expect(text($('.cb-summary'))).toMatch(/^2 ghếF7, F8Tổng190\.000\s₫\s?Tiếp tục$/);
    expect(phone().contains($('.cb-summary'))).toBe(true);
  });

  it('không nhận Tab, trình đọc màn hình bỏ qua', async () => {
    const { root } = await render();
    const stops = [...root.querySelectorAll(FOCUSABLE)];
    expect(stops.length).toBeGreaterThan(3);
    expect(stops.every((e) => e.closest('[inert]'))).toBe(true);
    expect([...root.querySelectorAll('h1, h2, h3, [role]')].every((e) => e.closest('[inert]'))).toBe(true);
  });

  it('đổi màu, logo thì khung điện thoại đổi, không đụng <html>', async () => {
    html.style.setProperty('--brand', '#8e4ec6');
    const before = html.outerHTML.slice(0, html.outerHTML.indexOf('>'));
    const { phone, set, $ } = await render();
    const brand = () => phone().style.getPropertyValue('--brand');
    expect(brand()).toBe(deriveBrand('#2f80ed', 'dark').brand);
    await set({ color: '#f5d90a', logoUrl: media('moi') });
    // nền tối, dù trang quản trị nền sáng
    expect([brand(), phone().style.getPropertyValue('--brand-ink')]).toEqual([deriveBrand('#f5d90a', 'dark').brand, deriveBrand('#f5d90a', 'dark')['brand-ink']]);
    expect([$('.sp-logo').getAttribute('src'), $('.sp-mark')]).toEqual([media('moi'), null]);
    expect(html.outerHTML.slice(0, html.outerHTML.indexOf('>'))).toBe(before);
  });

  it('rạp chưa có màu: dùng màu mặc định của nền tối', async () => {
    const { phone } = await render({ color: '' });
    expect([phone().style.getPropertyValue('--brand'), phone().getAttribute('data-theme')]).toEqual(['', 'dark']);
  });
});
