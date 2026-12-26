import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SeatLegendComponent, SeatStatus, SeatType, SummaryBarComponent } from '@cinema/seat-map';
import { BrandScopeDirective, initials, MovieCardComponent, ShowtimeGroup } from '@cinema/ui';

/** Dữ liệu mẫu của d4-Settings. */
const SHOWTIMES: ShowtimeGroup[] = [
  { label: '2D Phụ đề', times: [{ time: '16:30', status: 'soldout' }, { time: '19:30', seatsLeft: 98, capacity: 207 }, { time: '21:45', seatsLeft: 14, capacity: 207 }] },
];
const STATES: SeatStatus[] = ['available', 'mine', 'held'];

/** Trang bán vé thu nhỏ để xem trước màu và logo; chỉ để nhìn, không bấm được. */
@Component({
  selector: 'app-shop-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandScopeDirective, MovieCardComponent, SeatLegendComponent, SummaryBarComponent],
  styles: `
    :host { display: block; }
    .sp-phone { display: flex; flex-direction: column; gap: 14px; padding: 18px var(--space-4) var(--space-4); border: 6px solid var(--surface-overlay); border-radius: 28px; background: var(--surface); box-shadow: var(--shadow-lg); color: var(--ink); }
    .sp-head { gap: 10px; }
    .sp-head > b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sp-head > .ad-cap { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sp-mark { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: var(--brand); color: var(--on-brand); font-size: 13px; font-weight: 800; }
    .sp-logo { flex: none; height: 32px; max-width: 96px; object-fit: contain; }
    /* Thanh tóm tắt dính đáy màn hình thật; ở đây phải nằm yên trong khung. */
    :host ::ng-deep .cb-summary { position: static; }
  `,
  template: `
    <div class="sp-phone" data-theme="dark" inert [cbBrandScope]="color()" brandMode="dark">
      <div class="ad-row sp-head">
        @if (logoUrl(); as src) {
          <img class="sp-logo" [src]="src" alt="" />
        } @else {
          <span class="sp-mark">{{ mark() }}</span>
        }
        <b>{{ name() }}</b>
        <span class="ad-cap">{{ cluster() }}</span>
      </div>
      <cb-movie-card title="Hành Tinh Cuối Cùng" rating="T13" genre="Khoa học viễn tưởng" [duration]="128" [hue]="205" [art]="0" [showtimes]="showtimes" selectedTime="19:30" />
      <cb-seat-legend [states]="states" [types]="types" />
      <cb-summary-bar [seats]="seats" [total]="190000" actionLabel="Tiếp tục" />
    </div>
  `,
})
export class ShopPreviewComponent {
  readonly name = input.required<string>();
  readonly logoUrl = input<string | null>();
  /** Trống: màu mặc định. */
  readonly color = input.required<string>();
  readonly cluster = input<string>();

  protected readonly mark = computed(() => initials(this.name()));
  protected readonly showtimes = SHOWTIMES;
  protected readonly states = STATES;
  protected readonly types: SeatType[] = [];
  protected readonly seats = ['F7', 'F8'];
}
