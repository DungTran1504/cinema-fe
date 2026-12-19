import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { formatClock, IconDirective } from '@cinema/ui';

type TimerState = 'normal' | 'warning' | 'critical' | 'expired';

/** Đồng hồ giữ ghế. Tính lại theo expiresAt − Date.now() nên tab bị treo rồi quay lại vẫn đúng. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cb-hold-timer',
  imports: [IconDirective],
  styles: ':host { display: contents; }',
  template: `
    <span class="cb-timer" [class]="stateClass()" [class.cb-timer--lg]="size() === 'lg'">
      <svg cbIcon [name]="st() === 'expired' ? 'hourglass' : 'clock'" [size]="size() === 'lg' ? 20 : 16" [strokeWidth]="2.25"></svg>
      @if (label()) {
        <span class="cb-timer__label">{{ label() }}</span>
      }
      <span role="timer" [attr.aria-label]="spoken()">{{ clock() }}</span>
      <span class="cb-sr" aria-live="polite">{{ say() }}</span>
    </span>
  `,
})
export class HoldTimerComponent {
  readonly expiresAt = input<number>();
  readonly seconds = input<number>();
  readonly warnAt = input(120);
  readonly criticalAt = input(30);
  readonly label = input('Giữ ghế');
  readonly size = input<'md' | 'lg'>('md');
  readonly vibrate = input(true);
  readonly expire = output<void>();

  private readonly now = signal(Date.now());
  protected readonly say = signal('');

  protected readonly left = computed(() => {
    const s = this.seconds();
    if (s !== undefined) return s;
    const at = this.expiresAt();
    return at ? Math.max(0, Math.ceil((at - this.now()) / 1000)) : 0;
  });
  protected readonly st = computed<TimerState>(() => {
    const l = this.left();
    return l <= 0 ? 'expired' : l <= this.criticalAt() ? 'critical' : l <= this.warnAt() ? 'warning' : 'normal';
  });
  protected readonly stateClass = computed(() => (this.st() === 'normal' ? '' : 'cb-timer--' + this.st()));
  protected readonly clock = computed(() => formatClock(this.left()));
  protected readonly spoken = computed(() => `Còn ${Math.floor(this.left() / 60)} phút ${this.left() % 60} giây`);

  private prevSt: TimerState | null = null;
  private expiredFor?: number;

  constructor() {
    effect((onCleanup) => {
      if (!this.expiresAt()) return;
      this.now.set(Date.now());
      const t = setInterval(() => this.now.set(Date.now()), 250);
      onCleanup(() => clearInterval(t));
    });
    // Chỉ báo ở các mốc đổi trạng thái, không đọc mỗi giây.
    effect(() => {
      const st = this.st();
      const at = this.expiresAt();
      const prev = this.prevSt;
      this.prevSt = st;
      // Theo expiresAt: phát expire một lần cho mỗi mốc, kể cả khi mốc đã qua từ trước lúc vẽ.
      if (st === 'expired' && this.seconds() === undefined && at !== undefined) {
        if (at === this.expiredFor) return;
        this.expiredFor = at;
        this.say.set('Hết thời gian giữ ghế');
        this.expire.emit();
        return;
      }
      if (prev === null || prev === st) return;
      if (st === 'warning') this.say.set('Còn 2 phút giữ ghế');
      if (st === 'critical') {
        this.say.set(`Còn ${this.criticalAt()} giây giữ ghế`);
        if (this.vibrate()) navigator.vibrate?.([120, 80, 120]);
      }
      if (st === 'expired') {
        this.say.set('Hết thời gian giữ ghế');
        this.expire.emit();
      }
    });
  }
}
