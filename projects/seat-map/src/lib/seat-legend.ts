import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatVND } from '@cinema/ui';
import { HeldBy, Prices, SeatData, SeatStatus, SeatType } from './model';
import { SEAT_TYPES } from './room';
import { SeatComponent } from './seat';

const STATE_LABEL: Record<SeatStatus, string> = {
  available: 'Trống',
  mine: 'Đang chọn',
  held: 'Người khác đang giữ',
  sold: 'Đã bán',
  blocked: 'Không bán',
};

const demo = (type: SeatType, status: SeatStatus, heldBy?: HeldBy): SeatData => ({
  id: 'x',
  label: '',
  row: '',
  number: '',
  type,
  status,
  heldBy,
  col: 0,
  span: 1,
});

/** Chú thích sơ đồ ghế: loại ghế kèm giá và các trạng thái; ô mẫu là chính Seat. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cb-seat-legend',
  imports: [SeatComponent],
  styles: ':host { display: contents; }',
  template: `
    <div class="cb-legend" [class.cb-legend--stack]="stack()" aria-label="Chú thích ghế">
      <div class="cb-legend__group">
        @for (t of typeItems(); track t.type) {
          <span class="cb-legend__item">
            <button cbSeat [seat]="t.seat" [label]="t.text" tabindex="-1" [style.--seat-gap]="t.type === 'couple' ? '2px' : null"></button>
            <span
              >{{ t.text }}@if (t.price !== null) {
                · <span class="cb-legend__price">{{ t.price }}</span>
              }</span
            >
          </span>
        }
      </div>
      <div class="cb-legend__group">
        @for (s of stateItems(); track s.key) {
          <span class="cb-legend__item">
            <button cbSeat [seat]="s.seat" [mode]="mode()" [label]="s.text" tabindex="-1"></button>
            <span>{{ s.text }}</span>
          </span>
        }
      </div>
    </div>
  `,
})
export class SeatLegendComponent {
  /** Loại nào không có giá thì chỉ ghi tên. */
  readonly prices = input<Partial<Prices>>();
  readonly types = input<SeatType[]>(['standard', 'vip', 'couple']);
  readonly states = input<SeatStatus[]>(['available', 'mine', 'held', 'sold', 'blocked']);
  readonly mode = input<'customer' | 'cashier'>('customer');
  readonly stack = input(false);

  protected readonly typeItems = computed(() =>
    this.types().map((type) => {
      const p = this.prices()?.[type];
      return { type, text: SEAT_TYPES[type], seat: demo(type, 'available'), price: p != null ? formatVND(p) : null };
    }),
  );
  protected readonly stateItems = computed(() =>
    this.states().flatMap((s) =>
      s === 'held' && this.mode() === 'cashier'
        ? [
            { key: 'held-online', text: 'Khách online giữ', seat: demo('standard', 'held', 'online') },
            { key: 'held-counter', text: 'Quầy khác giữ', seat: demo('standard', 'held', 'counter') },
          ]
        : [{ key: s, text: STATE_LABEL[s], seat: demo('standard', s) }],
    ),
  );
}
