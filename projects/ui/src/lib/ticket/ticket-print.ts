import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatVND } from '../format/format';
import { Rating } from '../types';
import { QrCodeComponent } from './qr';

export interface PrintTicket {
  cinema: string;
  cluster: string;
  address: string | null;
  movie: string;
  rating?: Rating;
  format?: string;
  room: string;
  seats: string[];
  date: string;
  time: string;
  total: number;
  code: string;
  qrValue: string;
  printedAt: string;
}

/** Vé in nhiệt 80 mm (nhánh print của TicketCard bản React): đen trắng, không thao tác. */
@Component({
  selector: 'cb-ticket-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [QrCodeComponent],
  host: { class: 'cb-ticket cb-ticket--print', '[attr.aria-label]': "'Vé in ' + ticket().code" },
  styles: ':host { display: block; }',
  template: `
    <div class="cb-print__center">
      <div class="cb-print__brand">{{ ticket().cinema }}</div>
      <div class="cb-print__sub">
        {{ ticket().cluster }}
        @if (ticket().address; as address) {
          <br />{{ address }}
        }
      </div>
    </div>
    <hr class="cb-print__rule" />
    <p class="cb-print__movie">{{ ticket().movie }}@if (ticket().rating; as rating) {<span class="cb-print__rating">{{ rating }}</span>}</p>
    <div class="cb-print__sub">{{ ticket().format }}</div>
    <hr class="cb-print__rule" />
    <div class="cb-print__row"><span>{{ ticket().room }}</span><span>{{ ticket().date }} · {{ ticket().time }}</span></div>
    <div class="cb-print__seat">{{ seatText() }}</div>
    <div class="cb-print__row"><span>Giá vé</span><span class="cb-num">{{ totalText() }}</span></div>
    <hr class="cb-print__rule" />
    <div class="cb-ticket__qr">
      <cb-qr-code [value]="ticket().qrValue" [size]="180" />
      <span class="cb-ticket__code">{{ ticket().code }}</span>
    </div>
    <div class="cb-print__center cb-print__sub">In lúc {{ ticket().printedAt }} · Vui lòng giữ vé đến hết suất chiếu</div>
  `,
})
export class TicketPrintComponent {
  readonly ticket = input.required<PrintTicket>();

  protected readonly seatText = computed(() => this.ticket().seats.join(', '));
  protected readonly totalText = computed(() => formatVND(this.ticket().total));
}
