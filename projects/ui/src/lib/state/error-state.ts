import { Component, computed, contentChild, input, output } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';
import { ActionsSlotDirective } from '../slots';
import { Tone } from '../types';

export const ERROR_KINDS: Record<'error' | 'offline' | 'forbidden' | 'session' | 'notfound', { tone: Tone; icon: IconName; title: string; description: string }> = {
  error: { tone: 'danger', icon: 'circle-alert', title: 'Không tải được dữ liệu', description: 'Có lỗi xảy ra phía chúng tôi. Bạn thử lại sau ít phút nhé.' },
  offline: { tone: 'warning', icon: 'wifi-off', title: 'Mất kết nối mạng', description: 'Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.' },
  forbidden: { tone: 'neutral', icon: 'lock', title: 'Bạn không có quyền xem trang này', description: 'Liên hệ chủ rạp hoặc quản lý cụm để được cấp quyền.' },
  session: { tone: 'neutral', icon: 'log-out', title: 'Phiên đăng nhập đã hết hạn', description: 'Vì an toàn, bạn cần đăng nhập lại để tiếp tục.' },
  notfound: { tone: 'neutral', icon: 'map-pin', title: 'Không tìm thấy rạp', description: 'Địa chỉ trang có thể bị gõ sai. Kiểm tra lại tên rạp trong đường dẫn.' },
};

/** Trạng thái lỗi theo loại; showRetry hiện nút Thử lại. */
@Component({
  selector: 'cb-error-state',
  imports: [IconDirective],
  host: {
    class: 'cb-state',
    role: 'alert',
    '[class]': 'k().tone === "neutral" ? "" : "cb-state--" + k().tone',
    '[class.cb-state--compact]': 'compact()',
  },
  template: `
    <span class="cb-state__icon"><svg cbIcon [name]="icon() ?? k().icon" [size]="26"></svg></span>
    <h3 class="cb-state__title">{{ title() ?? k().title }}</h3>
    <p class="cb-state__desc">{{ description() ?? k().description }}</p>
    @if (actions() || showRetry()) {
      <div class="cb-state__actions">
        <ng-content select="[cbActions]" />
        @if (showRetry()) {
          <button type="button" class="cb-btn cb-btn--secondary cb-btn--md" (click)="retry.emit()">
            <svg cbIcon name="refresh-cw" [size]="18"></svg><span>{{ retryLabel() }}</span>
          </button>
        }
      </div>
    }
  `,
})
export class ErrorStateComponent {
  readonly kind = input<keyof typeof ERROR_KINDS>('error');
  readonly icon = input<IconName>();
  readonly title = input<string>();
  readonly description = input<string>();
  readonly showRetry = input(false);
  readonly retryLabel = input('Thử lại');
  readonly compact = input(false);
  readonly retry = output<void>();

  protected readonly k = computed(() => ERROR_KINDS[this.kind()] ?? ERROR_KINDS.error);
  protected readonly actions = contentChild(ActionsSlotDirective);
}
