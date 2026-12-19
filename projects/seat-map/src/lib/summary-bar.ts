import { ChangeDetectionStrategy, Component, computed, contentChild, input, output } from '@angular/core';
import { ButtonComponent, formatVND } from '@cinema/ui';
import { HoldTimerComponent } from './hold-timer';
import { SeatData } from './model';

/** Thanh tóm tắt: ghế đã chọn, đồng hồ (chiếu cb-hold-timer vào), tổng tiền, nút Tiếp tục. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cb-summary-bar',
  imports: [ButtonComponent],
  styles: ':host { display: contents; }',
  template: `
    <div class="cb-summary" [class.cb-summary--floating]="floating()" role="region" aria-label="Tóm tắt đơn">
      <div class="cb-summary__inner">
        <div class="cb-summary__seats">
          <span class="cb-summary__k">{{ empty() ? 'Ghế' : labels().length + ' ghế' }}</span>
          <span class="cb-summary__v" [class.cb-summary__empty]="empty()">{{ empty() ? emptyText() : labels().join(', ') }}</span>
        </div>
        @if (timer()) {
          <div class="cb-summary__timer"><ng-content select="cb-hold-timer" /></div>
        }
        <div class="cb-summary__total">
          <span class="cb-summary__k">Tổng</span><span class="cb-summary__v" aria-live="polite">{{ totalText() }}</span>
        </div>
        <div class="cb-summary__action">
          @if (link(); as href) {
            <a cbButton variant="primary" size="lg" [block]="true" iconRight="arrow-right" [href]="href">{{ actionLabel() }}</a>
          } @else {
            <button
              cbButton
              variant="primary"
              size="lg"
              [block]="true"
              iconRight="arrow-right"
              [disabled]="empty() || actionDisabled()"
              [loading]="loading()"
              (click)="action.emit()"
            >
              {{ actionLabel() }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
})
export class SummaryBarComponent {
  readonly seats = input<(string | SeatData)[]>([]);
  readonly total = input(0);
  readonly actionLabel = input('Tiếp tục');
  readonly actionHref = input<string>();
  readonly actionDisabled = input(false);
  readonly loading = input(false);
  readonly floating = input(false);
  readonly emptyText = input('Chưa chọn ghế');
  readonly action = output<void>();

  protected readonly timer = contentChild(HoldTimerComponent);
  protected readonly labels = computed(() => this.seats().map((s) => (typeof s === 'string' ? s : s.label)));
  protected readonly empty = computed(() => this.labels().length === 0);
  /** Chưa chọn ghế, bị tắt hoặc đang tải thì vẽ nút tắt thay cho liên kết. */
  protected readonly link = computed(() =>
    this.empty() || this.actionDisabled() || this.loading() ? undefined : this.actionHref(),
  );
  protected readonly totalText = computed(() => formatVND(this.total()));
}
