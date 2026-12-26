import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonComponent, formatTime, IconDirective } from '@cinema/ui';

/** Dải mất mạng, đặt đầu trang quản trị: trang giữ dữ liệu cũ (làm mờ) và khóa nút lưu. */
@Component({
  selector: 'app-stale-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, IconDirective],
  styles: `
    /* Tràn ra lề của .ad-page để dính sát thanh trên. */
    :host { display: block; margin: calc(-1 * var(--space-6)) calc(-1 * var(--space-8)) var(--space-1); }
    .ad-banner { border-radius: 0; border-width: 0 0 1px; }
    span { flex: 1; }
  `,
  template: `
    <div class="ad-banner" role="alert">
      <svg cbIcon name="wifi-off" [size]="20"></svg>
      <span><b>Mất kết nối mạng.</b> Số liệu bên dưới là bản lúc {{ time() }} và chưa tự cập nhật. Thao tác lưu tạm khóa cho đến khi có mạng.</span>
      <button cbButton variant="secondary" size="sm" icon="refresh-cw" (click)="retry.emit()">Thử lại</button>
    </div>
  `,
})
export class StaleBannerComponent {
  /** Giờ của bản đang hiện, lấy từ LiveData.at. */
  readonly at = input.required<number>();
  readonly retry = output<void>();

  protected readonly time = computed(() => formatTime(new Date(this.at())));
}
