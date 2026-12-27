import { TestBed } from '@angular/core/testing';
import { StaleBannerComponent } from './stale-banner';

const text = (e: Element | null) => e!.textContent!.replace(/\s+/g, ' ').trim();

describe('StaleBannerComponent', () => {
  async function setup(iso: string) {
    const f = TestBed.createComponent(StaleBannerComponent);
    f.componentRef.setInput('at', Date.parse(iso));
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    return { f, el };
  }

  it('đúng chữ, giờ Việt Nam của bản đang hiện', async () => {
    const { f, el } = await setup('2026-12-12T12:12:59Z');
    const banner = el.querySelector('.ad-banner[role="alert"]')!;
    expect(banner.querySelector('b')!.textContent).toBe('Mất kết nối mạng.');
    expect(text(banner.querySelector('.ad-banner > span'))).toBe(
      'Mất kết nối mạng. Số liệu bên dưới là bản lúc 19:12 và chưa tự cập nhật. Thao tác lưu tạm khóa cho đến khi có mạng.',
    );
    expect(text(banner.querySelector('button'))).toBe('Thử lại');
    f.componentRef.setInput('at', Date.parse('2026-12-12T17:05:00Z'));
    await f.whenStable();
    expect(text(banner)).toContain('là bản lúc 00:05 và');
  });

  it('Thử lại báo cho trang', async () => {
    const { f, el } = await setup('2026-12-12T12:12:00Z');
    const retry = vi.fn();
    f.componentInstance.retry.subscribe(retry);
    const button = el.querySelector('button')!;
    expect(button.type).toBe('button');
    button.click();
    expect(retry).toHaveBeenCalledOnce();
  });
});
