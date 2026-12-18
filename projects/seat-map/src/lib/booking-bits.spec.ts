import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Connection, SeatData } from './model';
import { LiveIndicatorComponent } from './live-indicator';
import { HoldTimerComponent } from './hold-timer';
import { SummaryBarComponent } from './summary-bar';

@Component({
  imports: [LiveIndicatorComponent],
  template: `<cb-live-indicator variant="banner" [status]="status()" /><cb-live-indicator [status]="status()" />`,
})
class LiveHost {
  status = signal<Connection>('live');
}

@Component({
  imports: [HoldTimerComponent],
  template: `<cb-hold-timer [expiresAt]="expiresAt" (expire)="expired = expired + 1" />`,
})
class TimerHost {
  expiresAt = Date.now() + 600_000;
  expired = 0;
}

@Component({
  imports: [HoldTimerComponent],
  template: `<cb-hold-timer [expiresAt]="expiresAt()" (expire)="expired = expired + 1" />`,
})
class LateTimerHost {
  expiresAt = signal<number | undefined>(undefined);
  expired = 0;
}

const seatOf = (label: string): SeatData => ({ id: 'u-' + label, label, row: label[0], number: 7, type: 'vip', status: 'mine', col: 0, span: 1 });

@Component({
  imports: [SummaryBarComponent, HoldTimerComponent],
  template: `
    <div id="s1"><cb-summary-bar /></div>
    <div id="s2">
      <cb-summary-bar [seats]="seats" [total]="190000" (action)="clicked = clicked + 1">
        <cb-hold-timer [seconds]="300" />
      </cb-summary-bar>
    </div>
    <div id="s3"><cb-summary-bar [seats]="['A1']" actionHref="/thanh-toan" /></div>
    <div id="s4"><cb-summary-bar actionHref="/thanh-toan" /></div>
    <div id="s5"><cb-summary-bar [seats]="['A1']" actionHref="/thanh-toan" [loading]="true" /></div>
  `,
})
class SummaryHost {
  seats = [seatOf('F7'), seatOf('F8')];
  clicked = 0;
}

describe('LiveIndicator', () => {
  it('banner chỉ hiện khi không live', () => {
    const f = TestBed.createComponent(LiveHost);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.cb-live-banner')).toBeNull();
    expect(el.querySelector('.cb-live.cb-live--live .cb-live__dot')).not.toBeNull();
    expect(el.querySelector('.cb-live')!.textContent).toBe('Trực tiếp');

    f.componentInstance.status.set('reconnecting');
    f.detectChanges();
    const b = el.querySelector('.cb-live-banner')!;
    expect(b.getAttribute('role')).toBe('status');
    expect(b.textContent).toBe('Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất');
    expect(el.querySelector('.cb-live')!.textContent).toBe('Đang kết nối lại…');
    expect(el.querySelector('.cb-live--reconnecting svg.cb-spin')).not.toBeNull();

    f.componentInstance.status.set('offline');
    f.detectChanges();
    expect(el.querySelector('.cb-live-banner')!.classList.contains('cb-live-banner--offline')).toBe(true);
    expect(el.querySelector('.cb-live')!.textContent!.trim()).toBe('Mất kết nối');
  });
});

describe('HoldTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  const render = () => {
    const f = TestBed.createComponent(TimerHost);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, clock: () => el.querySelector('[role=timer]')!.textContent!.trim() };
  };

  it('đồng hồ theo expiresAt', () => {
    const { f, el, clock } = render();
    expect(clock()).toBe('10:00');
    expect(el.querySelector('.cb-timer__label')!.textContent).toBe('Giữ ghế');
    vi.advanceTimersByTime(480_000);
    f.detectChanges();
    expect(clock()).toBe('02:00');
    expect(el.querySelector('.cb-timer')!.classList.contains('cb-timer--warning')).toBe(true);
    expect(el.querySelector('.cb-timer .cb-sr')!.textContent).toBe('Còn 2 phút giữ ghế');
    expect(el.querySelector('[role=timer]')!.getAttribute('aria-label')).toBe('Còn 2 phút 0 giây');
  });

  it('tab treo rồi quay lại', () => {
    const { f, el, clock } = render();
    vi.setSystemTime(Date.now() + 700_000);
    vi.advanceTimersByTime(250);
    f.detectChanges();
    expect(clock()).toBe('00:00');
    expect(el.querySelector('.cb-timer')!.classList.contains('cb-timer--expired')).toBe(true);
    expect(el.querySelector('.cb-timer .cb-sr')!.textContent).toBe('Hết thời gian giữ ghế');
    vi.advanceTimersByTime(5000);
    f.detectChanges();
    expect(f.componentInstance.expired).toBe(1);
  });

  it('tạo khi đã quá giờ thì expire ngay, một lần', () => {
    TestBed.overrideTemplate(TimerHost, `<cb-hold-timer [expiresAt]="expiresAt - 700000" (expire)="expired = expired + 1" />`);
    const { f, clock } = render();
    expect(clock()).toBe('00:00');
    vi.advanceTimersByTime(2000);
    f.detectChanges();
    expect(f.componentInstance.expired).toBe(1);
  });

  it('expiresAt đến muộn mà đã quá giờ', () => {
    const f = TestBed.createComponent(LateTimerHost);
    f.detectChanges();
    expect(f.componentInstance.expired).toBe(0);
    f.componentInstance.expiresAt.set(Date.now() - 1000);
    f.detectChanges();
    vi.advanceTimersByTime(500);
    f.detectChanges();
    expect(f.componentInstance.expired).toBe(1);
  });

  it('vào critical thì rung', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { f, el } = render();
    vi.advanceTimersByTime(575_000);
    f.detectChanges();
    expect(el.querySelector('.cb-timer')!.classList.contains('cb-timer--critical')).toBe(true);
    expect(el.querySelector('.cb-timer .cb-sr')!.textContent).toBe('Còn 30 giây giữ ghế');
    expect(vibrate).toHaveBeenCalledWith([120, 80, 120]);
    delete (navigator as { vibrate?: unknown }).vibrate;
  });
});

describe('SummaryBar', () => {
  const render = () => {
    const f = TestBed.createComponent(SummaryHost);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  };

  it('summary rỗng', () => {
    const { el } = render();
    const s = el.querySelector('#s1 .cb-summary')!;
    expect(s.getAttribute('role')).toBe('region');
    expect(s.querySelector('.cb-summary__empty')!.textContent).toBe('Chưa chọn ghế');
    expect(s.querySelector('.cb-summary__k')!.textContent).toBe('Ghế');
    expect(s.querySelector('button')!.hasAttribute('disabled')).toBe(true);
    expect(s.querySelector('.cb-summary__timer')).toBeNull();
  });

  it('summary có ghế', () => {
    const { f, el } = render();
    const s = el.querySelector('#s2 .cb-summary')!;
    expect(s.querySelector('.cb-summary__k')!.textContent).toBe('2 ghế');
    expect(s.querySelector('.cb-summary__seats .cb-summary__v')!.textContent).toBe('F7, F8');
    expect(s.querySelector('.cb-summary__total .cb-summary__v')!.textContent).toBe('190.000\u00a0₫');
    expect(s.querySelector('.cb-summary__timer .cb-timer')).not.toBeNull();
    const btn = s.querySelector('button.cb-btn') as HTMLButtonElement;
    expect(btn.hasAttribute('disabled')).toBe(false);
    expect(btn.textContent).toContain('Tiếp tục');
    btn.click();
    expect(f.componentInstance.clicked).toBe(1);
  });

  it('summary actionHref', () => {
    const { el } = render();
    const a = el.querySelector('#s3 a.cb-btn[href]')!;
    expect(a.getAttribute('href')).toBe('/thanh-toan');
    expect(el.querySelector('#s3 button.cb-btn')).toBeNull();
  });

  it('actionHref khi chưa chọn ghế hoặc đang tải vẫn là nút tắt', () => {
    const { el } = render();
    expect(el.querySelector('#s4 a')).toBeNull();
    expect(el.querySelector('#s4 button.cb-btn')!.hasAttribute('disabled')).toBe(true);
    expect(el.querySelector('#s5 a')).toBeNull();
    expect(el.querySelector('#s5 button.cb-btn')!.getAttribute('aria-busy')).toBe('true');
  });
});
