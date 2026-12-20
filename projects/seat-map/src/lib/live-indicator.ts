import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconDirective, IconName } from '@cinema/ui';
import { Connection } from './model';

const LIVE: Record<Connection, { text: string; banner?: string; icon?: IconName }> = {
  live: { text: 'Trực tiếp' },
  reconnecting: { text: 'Đang kết nối lại…', banner: 'Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất', icon: 'refresh-cw' },
  offline: {
    text: 'Mất kết nối',
    banner: 'Mất kết nối mạng. Kiểm tra kết nối, sơ đồ ghế sẽ tự cập nhật khi có mạng lại.',
    icon: 'wifi-off',
  },
};

/** Chỉ báo kết nối trực tiếp: chấm "Trực tiếp", hoặc dải băng khi mất kết nối. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cb-live-indicator',
  imports: [IconDirective],
  styles: ':host { display: contents; }',
  // Không xuống dòng giữa các nút con để chữ không dính khoảng trắng thừa.
  template: `
    @if (variant() === 'banner') {
      @if (status() !== 'live') {
        <div role="status" class="cb-live-banner" [class.cb-live-banner--offline]="status() === 'offline'"
          ><svg cbIcon [name]="status() === 'offline' ? 'wifi-off' : 'triangle-alert'" [size]="18"></svg>{{ message() || L().banner }}</div
        >
      }
    } @else {
      <span role="status" class="cb-live" [class]="'cb-live--' + status()"
        >@if (status() === 'live') {<span class="cb-live__dot" aria-hidden="true"></span>} @else {<svg
            cbIcon
            [name]="L().icon!"
            [size]="14"
            [strokeWidth]="2.25"
            [class.cb-spin]="status() === 'reconnecting'"
          ></svg>}{{ message() || L().text }}</span
      >
    }
  `,
})
export class LiveIndicatorComponent {
  readonly status = input<Connection>('live');
  readonly variant = input<'pill' | 'banner'>('pill');
  readonly message = input<string>();

  protected readonly L = computed(() => LIVE[this.status()] ?? LIVE.live);
}
