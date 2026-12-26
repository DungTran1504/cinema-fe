import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { StaffApi } from '@cinema/api-client';
import { Prices, SeatLegendComponent, SeatMapComponent } from '@cinema/seat-map';
import { BrandScopeDirective } from '@cinema/ui';
import { RapStore } from '../../core/rap.store';
import { Direction, Sketch, toRoom } from './editor.model';

/** Không truyền giá thì cb-seat-map đọc giá mẫu của bản thiết kế. */
export const NO_PRICES: Prices = { standard: 0, vip: 0, couple: 0 };

/** Sơ đồ đang vẽ như trên trang khách; nền tối và màu rạp chỉ đặt ở vùng này. */
@Component({
  selector: 'app-customer-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandScopeDirective, SeatLegendComponent, SeatMapComponent],
  styles: `
    :host { display: block; }
    .cp { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3); border-radius: var(--radius-md); background: var(--surface); color: var(--ink); }
  `,
  template: `
    <div class="cp" data-theme="dark" [cbBrandScope]="brand()" brandMode="dark">
      <cb-seat-map mode="customer" [room]="room()" [prices]="prices()" [legend]="false" [showLive]="false" [height]="height()"
        [label]="'Sơ đồ ' + name() + ' như khách thấy. Dùng phím mũi tên để di chuyển.'" />
      <cb-seat-legend [prices]="known()" />
    </div>
  `,
})
export class CustomerPreviewComponent {
  readonly name = input.required<string>();
  readonly cinemaId = input.required<string>();
  readonly sketch = input.required<Sketch>();
  readonly dir = input.required<Direction>();
  readonly height = input.required<number>();

  private readonly staff = inject(StaffApi);
  private readonly rap = inject(RapStore);
  protected readonly brand = computed(() => this.rap.tenant()?.brandColor ?? '');
  protected readonly room = computed(() => toRoom(this.name(), this.sketch(), this.dir()));
  /** Chưa tải được, hoặc loại chưa đặt giá (0): không ghi giá. */
  protected readonly prices = signal(NO_PRICES);
  protected readonly known = computed<Partial<Prices>>(() => Object.fromEntries(Object.entries(this.prices()).filter(([, n]) => n)));

  constructor() {
    effect((onCleanup) => {
      const load = this.staff.prices(this.cinemaId()).subscribe({
        next: (p) => this.prices.set({ standard: p.NORMAL, vip: p.VIP, couple: p.COUPLE }),
        error: () => undefined,
      });
      onCleanup(() => load.unsubscribe());
    });
  }
}
