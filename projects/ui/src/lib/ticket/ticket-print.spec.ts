import { TestBed } from '@angular/core/testing';
import { qrPath } from './qr';
import { PrintTicket, TicketPrintComponent } from './ticket-print';

const TICKET: PrintTicket = {
  cinema: 'Rạp Mây Xanh',
  cluster: 'Mây Xanh Quận 1',
  address: 'Quận 1, TP Hồ Chí Minh',
  movie: 'Hành Tinh Cuối Cùng',
  rating: 'T13',
  format: '2D · Phụ đề',
  room: 'Phòng 3',
  seats: ['G9'],
  date: 'T7 · 12/12/2026',
  time: '19:30',
  total: 95000,
  code: '9PUUA8UA-1',
  qrValue: 'tkt:9PUUA8UA-1.sig-3f9a1c',
  printedAt: '19:13',
};

describe('TicketPrint', () => {
  const render = (ticket: PrintTicket) => {
    const f = TestBed.createComponent(TicketPrintComponent);
    f.componentRef.setInput('ticket', ticket);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };
  const text = (el: HTMLElement, s: string) => el.querySelector(s)?.textContent?.trim();

  it('vé in đủ thông tin', () => {
    const el = render(TICKET);
    expect(el.classList).toContain('cb-ticket');
    expect(el.classList).toContain('cb-ticket--print');
    expect(el.getAttribute('aria-label')).toBe('Vé in 9PUUA8UA-1');
    expect(text(el, '.cb-print__brand')).toBe('Rạp Mây Xanh');
    const head = el.querySelector('.cb-print__center .cb-print__sub')!;
    expect(head.textContent).toContain('Mây Xanh Quận 1');
    expect(head.textContent).toContain('Quận 1, TP Hồ Chí Minh');
    expect(head.querySelector('br')).not.toBeNull();
    expect(text(el, '.cb-print__movie')).toContain('Hành Tinh Cuối Cùng');
    expect(text(el, '.cb-print__rating')).toBe('T13');
    // Không có khoảng trắng giữa tên phim và nhãn tuổi: khoảng cách chỉ do margin như thiết kế.
    expect(text(el, '.cb-print__movie')).toBe('Hành Tinh Cuối CùngT13');
    expect(el.textContent).toContain('2D · Phụ đề');
    const rows = [...el.querySelectorAll('.cb-print__row')].map((r) => [...r.children].map((c) => c.textContent!.trim()));
    expect(rows).toEqual([['Phòng 3', 'T7 · 12/12/2026 · 19:30'], ['Giá vé', '95.000\u00a0₫']]);
    expect(text(el, '.cb-print__seat')).toBe('G9');
    expect(text(el, '.cb-ticket__code')).toBe('9PUUA8UA-1');
    expect(el.querySelectorAll('.cb-print__rule').length).toBe(3);
    expect(el.textContent).toContain('In lúc 19:13 · Vui lòng giữ vé đến hết suất chiếu');
  });

  it('QR vẽ từ qrValue, cỡ 180', () => {
    const svg = render(TICKET).querySelector('.cb-ticket__qr svg')!;
    expect(svg.querySelector('path')!.getAttribute('d')).toBe(qrPath(TICKET.qrValue).d);
    expect(svg.querySelector('path')!.getAttribute('d')).not.toBe(qrPath(TICKET.code).d);
    expect(svg.getAttribute('width')).toBe('180');
  });

  it('không địa chỉ, không định dạng, không tuổi thì không lộ null', () => {
    const el = render({ ...TICKET, address: null, format: undefined, rating: undefined });
    expect(text(el, '.cb-print__center .cb-print__sub')).toBe('Mây Xanh Quận 1');
    expect(el.querySelector('br')).toBeNull();
    expect(el.querySelector('.cb-print__rating')).toBeNull();
    expect(el.textContent).not.toMatch(/null|undefined/);
  });
});
