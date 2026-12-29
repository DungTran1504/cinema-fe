import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PLATFORM_MARK, PLATFORM_NAME } from '@cinema/ui';
import { STAFF_APP } from '../staff-app';

/** Hình ghế trang trí: 6 hàng × 14 cột, chừa 2 lối đi. */
const SEATS = Array.from({ length: 84 }, (_, i) => {
  const [r, c] = [Math.floor(i / 14), i % 14];
  const k = (r * 7 + c * 3) % 11;
  if (c === 3 || c === 10) return 'aisle';
  if (r === 2 && c > 4 && c < 7) return 'mine';
  return k === 1 ? 'held' : k % 3 === 0 ? 'sold' : 'free';
});

/** Cột trái của màn Đăng nhập và Đổi mật khẩu. */
@Component({
  selector: 'app-login-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lg-art" data-theme="dark" aria-hidden="true">
      <div class="ad-row">
        <span class="lg-mark">{{ mark }}</span>
        <b class="lg-platform">{{ platform }}</b>
      </div>
      <div class="lg-seats">
        @for (s of seats; track $index) {
          <i class="lg-seat" [class]="'lg-seat--' + s"></i>
        }
      </div>
      <div class="ad-col lg-pitch">
        <p class="lg-pitch__title">Lịch chiếu, quầy vé và cửa phòng chiếu trên cùng một sơ đồ ghế.</p>
        <p class="lg-pitch__sub">{{ about }}</p>
      </div>
    </section>
  `,
  styleUrl: './login-art.css',
})
export class LoginArtComponent {
  protected readonly platform = PLATFORM_NAME;
  protected readonly mark = PLATFORM_MARK;
  protected readonly about = inject(STAFF_APP).loginAbout;
  protected readonly seats = SEATS;
}
