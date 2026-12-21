import { TestBed } from '@angular/core/testing';
import { OfflineStateComponent } from './offline-state';

describe('OfflineStateComponent', () => {
  it('chữ theo thiết kế, Thử lại là nút chính và phát retry một lần', () => {
    const f = TestBed.createComponent(OfflineStateComponent);
    const retry = vi.fn();
    f.componentInstance.retry.subscribe(retry);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.cb-state__title')?.textContent?.trim()).toBe('Mất kết nối mạng');
    expect(el.querySelector('.cb-state__desc')?.textContent?.trim()).toBe('Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.');
    const btn = el.querySelector<HTMLButtonElement>('.cb-btn--primary.cb-btn--lg')!;
    expect(btn.textContent?.trim()).toBe('Thử lại');
    expect(el.querySelectorAll('.cb-state__actions button')).toHaveLength(1);
    btn.click();
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
