import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { SpecialPage } from './special.page';

function render(kind: 'notfound' | 'paused', tenant: Provider) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), tenant] });
  const f = TestBed.createComponent(SpecialPage);
  f.componentRef.setInput('kind', kind);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}

describe('SpecialPage', () => {
  it('không tìm thấy rạp', () => {
    const el = render('notfound', provideFakeTenant({}, 'notfound'));
    expect(el.querySelector('.fl')!.hasAttribute('data-theme')).toBe(false);
    expect(el.querySelector('.fl-head')!.textContent).toContain('«Tên nền tảng»');
    expect(el.querySelector('.cb-logo')).toBeNull();
    expect(el.textContent).toContain('Không tìm thấy rạp');
    expect(el.textContent).toContain('Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền».');
  });

  it('tạm ngưng', () => {
    const el = render('paused', provideFakeTenant({ onlineSalesEnabled: false }));
    expect(el.querySelector('.fl-head .cb-logo')).not.toBeNull();
    expect(el.textContent).toContain('Rạp tạm ngưng bán vé online');
    expect(el.textContent).toContain('Rạp Mây Xanh đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.');
    const link = [...el.querySelectorAll('a')].find((a) => a.textContent!.includes('Tra cứu vé đã mua'))!;
    expect(link.getAttribute('href')).toBe('/tra-cuu');
    expect(el.querySelector('a[aria-label="Về trang chủ rạp"]')).toBeNull();
  });

  it('rạp bị khóa: như tắt bán online, có logo và lối tra cứu', () => {
    const el = render('paused', provideFakeTenant({ onlineSalesEnabled: false, locked: true }));
    expect(el.querySelector('.fl-head .cb-logo')).not.toBeNull();
    expect(el.textContent).toContain('Rạp Mây Xanh đang tạm dừng bán vé trên trang này.');
    expect(el.textContent).not.toContain('tại quầy');
    expect(el.querySelector('a[href="/tra-cuu"]')).not.toBeNull();
  });

  it('chưa tải được rạp (backend cũ trả 403): chữ chung, khung nền tảng, vẫn có lối tra cứu', () => {
    const el = render('paused', provideFakeTenant(null, 'error'));
    expect(el.textContent).toContain('Rạp đang tạm dừng bán vé trên trang này.');
    expect(el.textContent).not.toContain('tại quầy');
    expect(el.querySelector('.fl-head')!.textContent).toContain('«Tên nền tảng»');
    expect(el.querySelector('a[href="/tra-cuu"]')).not.toBeNull();
  });
});
