import { Component } from '@angular/core';
import { OccupancyBarComponent, PrintTicket, TicketCardComponent, TicketPrintComponent } from '@cinema/ui';

const PRINT: Omit<PrintTicket, 'seats' | 'code' | 'qrValue'> = {
  cinema: 'Rạp Mây Xanh',
  cluster: 'Mây Xanh Quận 1',
  address: 'Quận 1, TP Hồ Chí Minh',
  movie: 'Hành Tinh Cuối Cùng',
  rating: 'T13',
  format: '2D · Phụ đề',
  room: 'Phòng 3',
  date: 'T7 · 12/12/2026',
  time: '19:30',
  total: 95000,
  printedAt: '19:13',
};

/** Mẫu vé điện tử trên /_ds (dữ liệu theo d2-Ticket): cả đơn và một trang khi tách vé; kèm vé in và thanh lấp đầy. */
@Component({
  selector: 'app-ds-ticket',
  imports: [OccupancyBarComponent, TicketCardComponent, TicketPrintComponent],
  template: `
    <section class="cbd-col">
      <h2 class="cbd-label">Vé điện tử</h2>
      <div class="cbd-row" style="align-items: flex-start">
        <cb-ticket-card
          cinema="Rạp Mây Xanh"
          cluster="Mây Xanh Quận 1"
          movie="Hành Tinh Cuối Cùng"
          rating="T13"
          format="2D · Phụ đề"
          room="Phòng 3"
          [seats]="['F7', 'F8']"
          date="T7 · 12/12/2026"
          time="19:30"
          [total]="190000"
          code="MX-7K3Q9P"
          qrValue="tkt:MX-7K3Q9P.sig-3f9a1c"
        />
        <cb-ticket-card
          cinema="Rạp Mây Xanh"
          cluster="Mây Xanh Quận 1"
          movie="Hành Tinh Cuối Cùng"
          rating="T13"
          format="2D · Phụ đề"
          room="Phòng 3"
          [seats]="['F7']"
          date="T7 · 12/12/2026"
          time="19:30"
          [total]="95000"
          code="MX-7K3Q9P"
          qrValue="tkt:MX-7K3Q9P-F7.sig-7c21d0"
          [page]="1"
          [pages]="2"
        />
      </div>
    </section>

    <section class="cbd-col">
      <h2 class="cbd-label">Vé in 80 mm</h2>
      <div class="cbd-row" style="align-items: flex-start">
        @for (t of prints; track t.code) {
          <cb-ticket-print [ticket]="t" />
        }
      </div>
    </section>

    <section class="cbd-col">
      <h2 class="cbd-label">Thanh lấp đầy</h2>
      <div class="cbd-col" style="max-width: 320px">
        <cb-occupancy-bar [sold]="99" [held]="8" [capacity]="207" />
        <cb-occupancy-bar [sold]="150" [capacity]="207" size="lg" />
        <cb-occupancy-bar [sold]="0" [capacity]="0" />
      </div>
    </section>
  `,
})
export class DsTicket {
  protected readonly prints: PrintTicket[] = [
    { ...PRINT, seats: ['G9'], code: '9PUUA8UA-1', qrValue: 'tkt:9PUUA8UA-1.sig-3f9a1c' },
    { ...PRINT, seats: ['G10'], code: '9PUUA8UA-2', qrValue: 'tkt:9PUUA8UA-2.sig-7c21d0' },
  ];
}
