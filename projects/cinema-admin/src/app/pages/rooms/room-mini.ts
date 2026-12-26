import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RoomLayout } from '@cinema/api-client';

const TYPE_CLASS: Record<string, string> = { VIP: 'is-vip', COUPLE: 'is-couple' };

/** Sơ đồ thu nhỏ để nhận ra phòng bằng mắt; số ghế đã có chữ bên cạnh nên ẩn với trình đọc màn hình. */
@Component({
  selector: 'app-room-mini',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: ':host { display: block; }',
  template: `
    <div class="ad-mini__screen"></div>
    <!-- Khai đủ hàng để hàng không có ghế vẫn chiếm chỗ. -->
    <div class="ad-mini" [style.grid-template-columns]="'repeat(' + layout().cols + ', minmax(0, 1fr))'" [style.grid-template-rows]="'repeat(' + layout().rows + ', 6px)'">
      @for (c of cells(); track c.key) {
        <i [class]="c.cls" [style.grid-row]="c.row" [style.grid-column]="c.col"></i>
      }
    </div>
  `,
})
export class RoomMiniComponent {
  readonly layout = input.required<RoomLayout>();

  protected readonly cells = computed(() =>
    this.layout().seats.map((s) => ({
      key: `${s.row}:${s.col}`,
      row: s.row + 1,
      col: `${s.col + 1} / span ${s.span}`,
      cls: s.broken ? 'is-blocked' : (TYPE_CLASS[s.type] ?? ''),
    })),
  );
}
