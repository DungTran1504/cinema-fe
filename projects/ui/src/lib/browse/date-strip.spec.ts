import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { nextDays } from '../format/format';
import { DateStripComponent } from './date-strip';

const TODAY = new Date('2026-12-11T17:00:00Z'); // 12/12/2026 giờ VN, Thứ 7

@Component({
  imports: [DateStripComponent],
  template: `<cb-date-strip [dates]="dates" [today]="today()" [(value)]="value" label="Chọn ngày chiếu" />`,
})
class Host {
  dates = nextDays(7, TODAY);
  today = signal(TODAY);
  value = signal<Date | undefined>(undefined);
}

function render() {
  const f = TestBed.createComponent(Host);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return { f, el, chips: () => [...el.querySelectorAll<HTMLButtonElement>('button.cb-date')] };
}

describe('DateStripComponent', () => {
  it('7 chip, Hôm nay / Ngày mai', () => {
    const { el, chips } = render();
    expect(chips().length).toBe(7);
    const dow = (i: number) => chips()[i].querySelector('.cb-date__dow')!.textContent;
    expect(dow(0)).toBe('Hôm nay');
    expect(dow(1)).toBe('Ngày mai');
    expect(dow(2)).toBe('T2');
    expect(chips()[0].querySelector('.cb-date__day')!.textContent).toBe('12/12');
    expect(chips()[0].getAttribute('aria-label')).toBe('Hôm nay, T7 · 12/12');
    expect(chips()[2].getAttribute('aria-label')).toBe('T2 · 14/12');
    const host = el.querySelector('cb-date-strip')!;
    expect(host.classList.contains('cb-date-strip')).toBe(true);
    expect(host.getAttribute('role')).toBe('group');
    expect(host.getAttribute('aria-label')).toBe('Chọn ngày chiếu');
  });

  it('chọn ngày', () => {
    const { f, chips } = render();
    chips()[2].click();
    f.detectChanges();
    expect(f.componentInstance.value()!.toISOString()).toBe('2026-12-13T17:00:00.000Z');
    expect(chips().map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false', 'false', 'false', 'false']);
    f.componentInstance.value.set(new Date('2026-12-13T17:00:00Z'));
    f.detectChanges();
    expect(chips()[2].getAttribute('aria-pressed')).toBe('true');
  });

  it('đổi today thì nhãn đổi', () => {
    const { f, chips } = render();
    f.componentInstance.today.set(new Date('2026-12-12T17:00:00Z'));
    f.detectChanges();
    expect(chips()[0].querySelector('.cb-date__dow')!.textContent).not.toBe('Hôm nay');
    expect(chips()[1].querySelector('.cb-date__dow')!.textContent).toBe('Hôm nay');
  });
});
