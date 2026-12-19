import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SeatComponent } from './seat';
import { SeatLegendComponent } from './seat-legend';
import { HeldBy, SeatData, SeatMapMode, SeatStatus, SeatType } from './model';
import { PRICES } from './room';

const mk = (status: SeatStatus, type: SeatType = 'standard', heldBy?: HeldBy): SeatData => ({
  id: 'F5',
  label: 'F5',
  row: 'F',
  number: 5,
  type,
  status,
  heldBy,
  col: 5,
  span: 1,
});

@Component({
  imports: [SeatComponent],
  template: `<button cbSeat [seat]="seat()" [size]="size()" [mode]="mode()" [price]="95000"></button>`,
})
class SeatHost {
  seat = signal(mk('available', 'vip'));
  size = signal<'sm' | 'md' | 'lg'>('md');
  mode = signal<SeatMapMode>('customer');
}

function seat(s: SeatData, size: 'sm' | 'md' | 'lg' = 'md', mode: SeatMapMode = 'customer') {
  const f = TestBed.createComponent(SeatHost);
  f.componentInstance.seat.set(s);
  f.componentInstance.size.set(size);
  f.componentInstance.mode.set(mode);
  f.detectChanges();
  return f.nativeElement.querySelector('button') as HTMLButtonElement;
}

@Component({
  imports: [SeatLegendComponent],
  template: `<cb-seat-legend mode="cashier" [prices]="prices" />`,
})
class LegendHost {
  prices = PRICES;
}

describe('SeatComponent', () => {
  it('ghế trống VIP', () => {
    const b = seat(mk('available', 'vip'));
    expect(b.getAttribute('type')).toBe('button');
    expect(b.getAttribute('data-seat')).toBe('F5');
    expect(b.classList.contains('cb-seat')).toBe(true);
    expect(b.classList.contains('cb-seat--md')).toBe(true);
    expect(b.classList.contains('cb-seat--vip')).toBe(true);
    expect(b.classList.contains('cb-seat--available')).toBe(true);
    expect(b.querySelector('svg.cb-seat__vip')).not.toBeNull();
    expect(b.querySelector('.cb-seat__num')?.textContent).toBe('5');
    expect(b.getAttribute('aria-pressed')).toBe('false');
    expect(b.hasAttribute('aria-disabled')).toBe(false);
    expect(b.getAttribute('aria-label')).toBe('Ghế F5, VIP, 95.000 đồng, còn trống');
  });

  it('của tôi', () => {
    const md = seat(mk('mine'));
    expect(md.querySelector('svg')).not.toBeNull();
    expect(md.querySelector('.cb-seat__num')).toBeNull();
    expect(md.getAttribute('aria-pressed')).toBe('true');
    expect(md.classList.contains('cb-seat--mine')).toBe(true);
    const lg = seat(mk('mine'), 'lg');
    expect(lg.querySelector('.cb-seat__num')).not.toBeNull();
    expect(lg.querySelector('svg.cb-seat__corner')).not.toBeNull();
  });

  it('người khác giữ', () => {
    const c = seat(mk('held'));
    expect(c.getAttribute('aria-disabled')).toBe('true');
    expect(c.querySelector('svg')).not.toBeNull();
    const k = seat(mk('held', 'standard', 'counter'), 'lg', 'cashier');
    expect(k.getAttribute('aria-label')!.endsWith('quầy khác đang giữ')).toBe(true);
  });

  it('đã bán', () => {
    const b = seat(mk('sold'));
    expect(b.querySelector('.cb-seat__num')).toBeNull();
    expect(b.querySelector('svg')).toBeNull();
    expect(b.classList.contains('cb-seat--sold')).toBe(true);
  });

  it('trình vẽ', () => {
    const blocked = seat(mk('blocked'), 'md', 'editor');
    expect(blocked.classList.contains('cb-seat--editor')).toBe(true);
    expect(blocked.classList.contains('cb-seat--blocked')).toBe(true);
    expect(blocked.hasAttribute('aria-pressed')).toBe(false);
    const sold = seat(mk('sold'), 'md', 'editor');
    expect(sold.querySelector('.cb-seat__num')?.textContent).toBe('5');
    expect(sold.classList.contains('cb-seat--sold')).toBe(false);
  });

  it('chú thích thu ngân', () => {
    const f = TestBed.createComponent(LegendHost);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const legend = el.querySelector('div.cb-legend')!;
    expect(legend.getAttribute('aria-label')).toBe('Chú thích ghế');
    const texts = [...el.querySelectorAll('.cb-legend__item > span')].map((s) => s.textContent!.trim());
    expect(texts).toContain('Khách online giữ');
    expect(texts).toContain('Quầy khác giữ');
    expect(texts).not.toContain('Người khác đang giữ');
    const normal = [...el.querySelectorAll('.cb-legend__item')].find((i) => i.textContent!.includes('Thường'))!;
    expect(normal.querySelector('.cb-legend__price')!.textContent).toBe('75.000\u00a0₫');
    const seats = el.querySelectorAll('button.cb-seat');
    expect([...seats].every((s) => s.getAttribute('tabindex') === '-1')).toBe(true);
    const couple = [...seats].find((s) => s.classList.contains('cb-seat--couple')) as HTMLElement;
    expect(couple.style.getPropertyValue('--seat-gap')).toBe('2px');
    expect(el.querySelector('[aria-label="Quầy khác giữ"] svg')).not.toBeNull();
  });
});
