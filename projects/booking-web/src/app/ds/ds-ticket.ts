import { Component } from '@angular/core';
import { TicketCardComponent } from '@cinema/ui';

/** Mẫu vé điện tử trên /_ds (dữ liệu theo d2-Ticket): cả đơn và một trang khi tách vé. */
@Component({
  selector: 'app-ds-ticket',
  imports: [TicketCardComponent],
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
  `,
})
export class DsTicket {}
