import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RapStore } from '../core/rap.store';
import { LockedBannerComponent } from './locked-banner';

describe('LockedBannerComponent', () => {
  it('chỉ hiện khi rạp bị khóa, trình đọc màn hình đọc ngay, tự mất khi mở khóa', async () => {
    const locked = signal(false);
    TestBed.configureTestingModule({ providers: [{ provide: RapStore, useValue: { locked } }] });
    const f = TestBed.createComponent(LockedBannerComponent);
    const el = f.nativeElement as HTMLElement;
    await f.whenStable();
    expect(el.children).toHaveLength(0);
    locked.set(true);
    await f.whenStable();
    expect([el.querySelector('[role="alert"]')?.textContent?.trim(), el.querySelector('b')?.textContent]).toEqual([
      'Rạp đang bị khóa. Bạn vẫn xem được dữ liệu, soát vé và hoàn tiền cho khách; bán vé và sửa dữ liệu thì chưa được. Liên hệ chủ nền tảng để mở lại.',
      'Rạp đang bị khóa.',
    ]);
    locked.set(false);
    await f.whenStable();
    expect(el.children).toHaveLength(0);
  });

  it('quầy còn giỏ thu tiền được thì nói thêm', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: RapStore, useValue: { locked: signal(true) } }] });
    const f = TestBed.createComponent(LockedBannerComponent);
    f.componentRef.setInput('holding', true);
    await f.whenStable();
    expect((f.nativeElement as HTMLElement).textContent?.trim()).toBe(
      'Rạp đang bị khóa. Bạn vẫn xem được dữ liệu, soát vé và hoàn tiền cho khách; bán vé và sửa dữ liệu thì chưa được. Ghế đang giữ vẫn thu tiền và in vé được. Liên hệ chủ nền tảng để mở lại.',
    );
  });
});
