import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { IconDirective } from '@cinema/ui';
import { RapStore } from '../core/rap.store';

/** Dải báo rạp bị chủ nền tảng khóa, đặt sát dưới thanh trên. Soát vé không có vì vẫn làm việc bình thường. */
@Component({
  selector: 'app-locked-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: `
    :host { display: block; flex: none; }
    .ad-banner { border-radius: 0; border-width: 0 0 1px; }
    svg { color: var(--danger); }
  `,
  template: `
    @if (locked()) {
      <div class="ad-banner ad-banner--danger" role="alert">
        <svg cbIcon name="lock" [size]="20"></svg>
        <span><b>Rạp đang bị khóa.</b> Bạn vẫn xem được dữ liệu, soát vé và hoàn tiền cho khách; bán vé và sửa dữ liệu thì chưa được.{{ holding() ? ' Ghế đang giữ vẫn thu tiền và in vé được.' : '' }} Liên hệ chủ nền tảng để mở lại.</span>
      </div>
    }
  `,
})
export class LockedBannerComponent {
  /** Quầy đang giữ ghế từ trước lúc khóa: server vẫn cho thu tiền. */
  readonly holding = input(false);
  protected readonly locked = inject(RapStore).locked;
}
