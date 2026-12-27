import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button';
import { formatVND } from '../format/format';
import { AgeRatingComponent } from '../rating/age-rating';
import { Rating } from '../types';
import { QrCodeComponent } from './qr';

export interface TicketCardData {
  cinema: string;
  cluster?: string;
  movie: string;
  rating?: Rating;
  format?: string;
  room: string;
  seats: string[];
  date: string;
  time: string;
  total: number;
  code: string;
  qrValue?: string;
  page?: number;
  pages?: number;
}

/** Vé điện tử: QR lớn nền trắng, thông tin suất, chấm trang khi tách vé. Bản in 80 mm làm ở bước 5. */
@Component({
  selector: 'cb-ticket-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgeRatingComponent, ButtonComponent, QrCodeComponent],
  host: { class: 'cb-ticket', role: 'article', '[attr.aria-label]': 'ariaLabel()' },
  template: `
    <div class="cb-ticket__head">
      <span class="cb-ticket__meta">{{ cinema() }}@if (cluster()) { · {{ cluster() }}}</span>
      <h3 class="cb-ticket__title">
        {{ movie() }}
        @if (rating(); as r) {
          <cb-age-rating [rating]="r" />
        }
      </h3>
      @if (format()) {
        <span class="cb-ticket__meta">{{ format() }}</span>
      }
    </div>
    <div class="cb-ticket__qr">
      <cb-qr-code [value]="qrValue() || code()" [size]="220" [label]="'Mã QR vé ' + code() + '. Đưa mã này cho nhân viên soát vé.'" />
      <span class="cb-ticket__code">{{ code() }}</span>
    </div>
    <div class="cb-ticket__perf" aria-hidden="true"><span class="cb-ticket__notch cb-ticket__notch--l"></span><span class="cb-ticket__notch cb-ticket__notch--r"></span></div>
    <dl class="cb-ticket__grid">
      <div class="cb-ticket__seats"><dt>Ghế</dt><dd>{{ seatText() }}</dd></div>
      <div><dt>Ngày</dt><dd>{{ date() }}</dd></div>
      <div><dt>Giờ</dt><dd>{{ time() }}</dd></div>
      <div><dt>Phòng</dt><dd>{{ room() }}</dd></div>
      <div><dt>Tổng tiền</dt><dd>{{ totalText() }}</dd></div>
    </dl>
    @if ((pages() ?? 0) > 1) {
      <div class="cb-ticket__dots" role="img" [attr.aria-label]="'Vé ' + page() + ' trên ' + pages()">
        @for (i of dots(); track i) {
          <span [attr.aria-current]="i === page() ? 'true' : 'false'"></span>
        }
      </div>
    }
    <div class="cb-ticket__foot">
      <span class="cb-ticket__meta">{{ (pages() ?? 0) > 1 ? 'Mã vé' : 'Mã đơn' }} <b class="cb-mono">{{ code() }}</b></span>
      <button cbButton variant="secondary" size="sm" icon="download" (click)="save.emit()">Lưu vé</button>
    </div>
  `,
})
export class TicketCardComponent {
  readonly cinema = input.required<string>();
  readonly cluster = input<string>();
  readonly movie = input.required<string>();
  readonly rating = input<Rating>();
  readonly format = input<string>();
  readonly room = input.required<string>();
  readonly seats = input.required<string[]>();
  readonly date = input.required<string>();
  readonly time = input.required<string>();
  readonly total = input.required<number>();
  readonly code = input.required<string>();
  readonly qrValue = input<string>();
  readonly page = input<number>();
  readonly pages = input<number>();
  readonly save = output<void>();

  protected readonly seatText = computed(() => this.seats().join(', '));
  protected readonly ariaLabel = computed(() => `Vé ${this.movie()}, ${this.seatText()}`);
  protected readonly totalText = computed(() => formatVND(this.total()));
  protected readonly dots = computed(() => Array.from({ length: this.pages() ?? 0 }, (_, i) => i + 1));
}
