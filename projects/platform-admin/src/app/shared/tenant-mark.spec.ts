import { TestBed } from '@angular/core/testing';
import { contrast } from '@cinema/ui';
import { TenantMarkComponent } from './tenant-mark';

/** --ink của nền sáng. */
const INK = '#12141a';

function render(name: string, color: string | null = null, size?: 'sm' | 'lg') {
  const f = TestBed.createComponent(TenantMarkComponent);
  f.componentRef.setInput('name', name);
  f.componentRef.setInput('color', color);
  if (size) f.componentRef.setInput('size', size);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return { f, el, text: el.textContent!.trim() };
}

describe('TenantMark', () => {
  it.each([
    ['Rạp Mây Xanh', 'MX'],
    ['Rạp Hải Đăng', 'HĐ'],
    ['Rạp Rạng Đông Quận 7', 'RĐ'],
    ['Galaxy', 'GA'],
    ['Thử 7 rạp', 'T7'],
    ['Rạp Ánh Sáng'.normalize('NFD'), 'ÁS'],
    ['  Rạp   Phù   Sa ', 'PS'],
    ['“Sao” & Trăng', 'ST'],
    ['Rạp (Mới)', 'MỚ'],
    ['🎬 Rạp Phim', 'PH'],
    ['Rạp 🎬 Đêm Trắng', 'ĐT'],
    ['A', 'A'],
  ])('%s ⇒ %s', (name, want) => {
    expect(render(name).text).toBe(want);
  });

  it('tên không có chữ hay số nào thì hiện hình rạp', () => {
    const { el, text } = render('🎬 …');
    expect([text, el.querySelector('svg.cb-icon') !== null]).toEqual(['', true]);
    expect(render('Rạp Mây Xanh').el.querySelector('svg')).toBeNull();
  });

  it('trình đọc màn hình bỏ qua, vì tên rạp luôn đứng cạnh', () => {
    expect(render('Rạp Mây Xanh').el.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['vàng chanh', '#f5d90a', true],
    ['trắng', '#ffffff', true],
    ['trắng viết tắt', '#fff', true],
    ['đen', '#000000', false],
    ['tím', '#8e4ec6', false],
    ['đỏ đậm', '#8B0000', false],
    ['xám giữa', '#808080', true],
  ])('nền %s: chữ theo bên tương phản hơn, đọc được', (_name, color, dark) => {
    const { el } = render('Rạp Mây Xanh', color);
    const sample = document.createElement('i');
    sample.style.background = color;
    expect(el.style.background).toBe(sample.style.background);
    expect(el.classList.contains('is-ink')).toBe(dark);
    expect(contrast(color, dark ? INK : '#ffffff')).toBeGreaterThanOrEqual(Math.max(4.2, contrast(color, dark ? '#ffffff' : INK)));
  });

  it.each([[null], [''], ['2f80ed'], ['#12'], ['đỏ'], ['#2f80ed;display:none'], ['url(https://x.y/a.png)'], ['transparent']])('màu %j: nền trung tính, không vỡ', (color) => {
    const { el, text } = render('Rạp Mây Xanh', color);
    expect([text, el.style.background, el.classList.contains('is-plain')]).toEqual(['MX', '', true]);
  });

  it('đổi rạp thì đổi cả chữ lẫn màu', () => {
    const { f, el } = render('Rạp Mây Xanh', '#f5d90a');
    f.componentRef.setInput('name', 'Rạp Hải Đăng');
    f.componentRef.setInput('color', null);
    f.detectChanges();
    expect([el.textContent!.trim(), el.style.background, el.classList.contains('is-ink')]).toEqual(['HĐ', '', false]);
  });

  it('hai cỡ', () => {
    expect([render('A').el.classList.contains('is-lg'), render('A', null, 'lg').el.classList.contains('is-lg')]).toEqual([false, true]);
  });
});
