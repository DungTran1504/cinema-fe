import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastRegionComponent } from './toast-region';
import { ToastService } from './toast.service';

@Component({ imports: [ToastRegionComponent], template: `<cb-toast-region />` })
class Host {}

let f: ComponentFixture<Host>;
let svc: ToastService;
const toasts = () => [...f.nativeElement.querySelectorAll('.cb-toast')] as HTMLElement[];

beforeEach(() => {
  vi.useFakeTimers();
  f = TestBed.createComponent(Host);
  svc = TestBed.inject(ToastService);
  f.detectChanges();
});
afterEach(() => vi.useRealTimers());

describe('Toast', () => {
  it('tự ẩn sau 4 giây', () => {
    svc.show({ message: 'Ghế F7 vừa có người khác chọn', tone: 'warning' });
    f.detectChanges();
    expect(f.nativeElement.querySelector('cb-toast-region').classList.contains('cb-toast-region')).toBe(true);
    expect(toasts().length).toBe(1);
    expect(toasts()[0].classList.contains('cb-toast--warning')).toBe(true);
    expect(toasts()[0].getAttribute('role')).toBe('status');
    vi.advanceTimersByTime(3999);
    f.detectChanges();
    expect(toasts().length).toBe(1);
    vi.advanceTimersByTime(1);
    f.detectChanges();
    expect(toasts().length).toBe(0);
  });

  it('duration 0 thì giữ', () => {
    svc.show({ message: 'Đang kết nối lại', duration: 0 });
    vi.advanceTimersByTime(60000);
    f.detectChanges();
    expect(toasts().length).toBe(1);
  });

  it('danger là alert', () => {
    svc.show({ message: 'Lỗi', tone: 'danger' });
    f.detectChanges();
    expect(toasts()[0].getAttribute('role')).toBe('alert');
  });

  it('bấm hành động', () => {
    let n = 0;
    svc.show({ message: 'Đã cập nhật sơ đồ ghế', action: 'Xem', onAction: () => n++ });
    f.detectChanges();
    (toasts()[0].querySelector('.cb-toast__action') as HTMLButtonElement).click();
    f.detectChanges();
    expect(n).toBe(1);
    expect(toasts().length).toBe(0);
  });

  it('nút đóng', () => {
    svc.show({ message: 'A' });
    f.detectChanges();
    (toasts()[0].querySelector('[aria-label="Đóng"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(toasts().length).toBe(0);
  });

  it('xóa hết, kể cả thông báo không tự ẩn; thông báo sau đó vẫn hiện', () => {
    svc.show({ message: 'Một', duration: 0 });
    svc.show({ message: 'Hai' });
    svc.clear();
    svc.show({ message: 'Ba', duration: 0 });
    vi.advanceTimersByTime(4000);
    f.detectChanges();
    expect(toasts().map((t) => t.querySelector('.cb-toast__msg')?.textContent)).toEqual(['Ba']);
  });

  it('nhiều toast xếp theo thứ tự', () => {
    ['Một', 'Hai', 'Ba'].forEach((m) => svc.show({ message: m }));
    f.detectChanges();
    expect(toasts().map((t) => t.querySelector('.cb-toast__msg')?.textContent)).toEqual(['Một', 'Hai', 'Ba']);
  });
});
