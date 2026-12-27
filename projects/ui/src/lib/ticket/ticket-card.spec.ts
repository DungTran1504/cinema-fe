import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Rating } from '../types';
import { TicketCardComponent } from './ticket-card';

@Component({
  imports: [TicketCardComponent],
  template: `
    <cb-ticket-card
      cinema="Rạp Mây Xanh"
      [cluster]="cluster()"
      movie="Hành Tinh Cuối Cùng"
      [rating]="rating()"
      [format]="format()"
      room="Phòng 3"
      [seats]="['F7', 'F8']"
      date="T7 · 12/12/2026"
      time="19:30"
      [total]="190000"
      code="MX-7K3Q9P"
      qrValue="O.x"
      [page]="page()"
      [pages]="pages()"
      (save)="saved = saved + 1"
    />
  `,
})
class Host {
  cluster = signal<string | undefined>('Mây Xanh Quận 1');
  rating = signal<Rating | undefined>('T13');
  format = signal<string | undefined>('2D · Phụ đề');
  page = signal<number | undefined>(undefined);
  pages = signal<number | undefined>(undefined);
  saved = 0;
}

describe('TicketCard', () => {
  const render = () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, card: (f.nativeElement as HTMLElement).querySelector('cb-ticket-card')! };
  };

  it('thẻ vé đủ thông tin', () => {
    const { el, card } = render();
    expect(card.classList).toContain('cb-ticket');
    expect(card.getAttribute('role')).toBe('article');
    expect(card.getAttribute('aria-label')).toBe('Vé Hành Tinh Cuối Cùng, F7, F8');
    const metas = [...el.querySelectorAll('.cb-ticket__meta')].map((m) => m.textContent!.trim());
    expect(metas).toContain('Rạp Mây Xanh · Mây Xanh Quận 1');
    expect(metas).toContain('2D · Phụ đề');
    expect(el.querySelector('.cb-ticket__title')!.textContent).toContain('Hành Tinh Cuối Cùng');
    expect(el.querySelector('.cb-rating')!.textContent!.trim().startsWith('T13')).toBe(true);
    expect(el.querySelector('.cb-ticket__seats dd')!.textContent!.trim()).toBe('F7, F8');
    const text = el.textContent!;
    for (const s of ['T7 · 12/12/2026', '19:30', 'Phòng 3', '190.000\u00a0₫', 'Ngày', 'Giờ', 'Phòng', 'Tổng tiền', 'Mã đơn', 'Lưu vé']) expect(text).toContain(s);
    expect(el.querySelector('.cb-ticket__code')!.textContent!.trim()).toBe('MX-7K3Q9P');
    expect(el.querySelector('.cb-ticket__qr svg')!.getAttribute('aria-label')).toBe('Mã QR vé MX-7K3Q9P. Đưa mã này cho nhân viên soát vé.');
  });

  it('không có trường phụ thì không lộ undefined', () => {
    const { f, el } = render();
    f.componentInstance.cluster.set(undefined);
    f.componentInstance.rating.set(undefined);
    f.componentInstance.format.set(undefined);
    f.detectChanges();
    expect(el.textContent).not.toContain('undefined');
    expect(el.querySelector('.cb-rating')).toBeNull();
    expect(el.querySelectorAll('.cb-ticket__head .cb-ticket__meta').length).toBe(1);
    expect(el.querySelector('.cb-ticket__meta')!.textContent!.trim()).toBe('Rạp Mây Xanh');
  });

  it('chấm khi tách vé', () => {
    const { f, el } = render();
    expect(el.querySelector('.cb-ticket__dots')).toBeNull();
    expect(el.textContent).not.toContain('Mã vé');
    f.componentInstance.page.set(1);
    f.componentInstance.pages.set(2);
    f.detectChanges();
    expect(el.textContent).toContain('Mã vé MX-7K3Q9P');
    expect(el.textContent).not.toContain('Mã đơn');
    f.componentInstance.page.set(1);
    f.componentInstance.pages.set(2);
    f.detectChanges();
    const dots = el.querySelector('.cb-ticket__dots')!;
    expect(dots.getAttribute('aria-label')).toBe('Vé 1 trên 2');
    expect(dots.getAttribute('role')).toBe('img');
    const spans = dots.querySelectorAll('span');
    expect(spans[0].getAttribute('aria-current')).toBe('true');
    expect(spans[1].getAttribute('aria-current')).toBe('false');
  });

  it('Lưu vé', () => {
    const { f, el } = render();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('Lưu vé'))!.click();
    expect(f.componentInstance.saved).toBe(1);
  });
});
