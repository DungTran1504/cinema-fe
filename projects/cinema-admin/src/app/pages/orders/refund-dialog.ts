import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { ApiError, OrderAdminApi, OrderDetail, OrderView } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective, ToastService } from '@cinema/ui';
import { attempt, unsure, why } from '../../shared/unsure';
import { isCancelled, Notice, refundNotice, refundQuestion, refundUnsure, STARTED_TEXT, usedText } from './orders.model';
import { RefundTries } from './refund-tries';

const REASON_MIN = 3;
const REASON_MAX = 200;
const REASON_RANGE = `từ ${REASON_MIN} đến ${REASON_MAX} ký tự`;
/** Server xét tới đơn rồi mới trả các mã này: chắc chắn đơn chưa hủy, và bấm lại cũng vô ích. */
const REFUSED = ['TICKET_USED', 'SHOWTIME_STARTED', 'ORDER_NOT_PAID'];

/** Hỏi lý do rồi hủy cả đơn. Nơi mở phải cung cấp `RefundTries`. */
@Component({
  selector: 'app-refund-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective],
  styles: `
    :host { display: contents; }
    .rf-form { display: flex; flex-direction: column; gap: var(--space-3); }
    .rf-bad { color: var(--danger); }
  `,
  template: `
    <cb-dialog tone="danger" [title]="'Hủy đơn ' + order().code + ' và hoàn tiền?'" [description]="question()" [dismissible]="!sending()" [backdropDismiss]="false" (dismiss)="close()">
      <form id="rf-form" class="rf-form" novalidate (submit)="$event.preventDefault(); send()">
        <cb-text-field label="Lý do" [required]="true" [error]="error()">
          <textarea #box cbInput data-autofocus rows="2" [attr.maxlength]="max" [readOnly]="sending()" [value]="reason()" (input)="type(box.value)"></textarea>
        </cb-text-field>
        @if (alert(); as text) {
          <div class="ad-banner ad-banner--danger" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="rf-bad"></svg>
            <span>{{ text }}</span>
          </div>
        }
      </form>
      <ng-container cbActions>
        <button cbButton [disabled]="sending()" (click)="close()">Để sau</button>
        <button #submit cbButton variant="danger" type="submit" form="rf-form" [disabled]="locked()" [loading]="sending()">Hủy và hoàn tiền</button>
      </ng-container>
    </cb-dialog>
  `,
})
export class RefundDialogComponent {
  readonly order = input.required<OrderView>();
  /** Đơn vừa đổi nên không hủy được nữa, kèm lý do. */
  readonly block = input<string>();
  readonly offline = input(false);
  /** Đơn đã hủy, do lần gửi này hoặc do người khác hủy trước. */
  readonly done = output<OrderDetail>();
  /** Đơn có thể đã khác bản đang hiện: nơi mở nên đọc lại. */
  readonly recheck = output<void>();
  readonly dismiss = output<void>();

  private readonly api = inject(OrderAdminApi);
  private readonly tries = inject(RefundTries);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly submit = viewChild.required('submit', { read: ElementRef<HTMLElement> });
  private gone = false;
  private outdated = false;

  protected readonly max = REASON_MAX;
  protected readonly question = computed(() => refundQuestion(this.order()));
  protected readonly reason = signal('');
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly sending = signal(false);
  private readonly refused = signal(false);
  private readonly failure = signal<string | undefined>(undefined);
  protected readonly locked = computed(() => !!this.block() || this.refused() || this.offline());
  protected readonly alert = computed(() => {
    if (this.sending()) return undefined;
    const known = this.tries.unsure() ? refundUnsure(this.order()) : (this.block() ?? this.failure());
    return known ?? (this.offline() ? 'Mất kết nối mạng. Nút hủy mở lại khi có mạng.' : undefined);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected type(text: string): void {
    this.reason.set(text);
    this.error.set(undefined);
  }

  /** Kiểm lại ở đây: phím Esc có thể tới trước khi hộp kịp vẽ lại. */
  protected close(): void {
    if (!this.sending()) this.dismiss.emit();
  }

  protected async send(): Promise<void> {
    if (this.sending() || this.locked()) return;
    // Server cũng dồn khoảng trắng như vậy trước khi đếm và ghi lại.
    const reason = this.reason().replace(/[\p{Z}\p{Cc}]+/gu, ' ').trim();
    this.error.set(!reason ? 'Bạn nhập lý do nhé' : reason.length < REASON_MIN || reason.length > REASON_MAX ? `Lý do ${REASON_RANGE}` : undefined);
    if (this.error()) return this.box().nativeElement.focus();
    const order = this.order();
    this.failure.set(undefined);
    this.outdated = false;
    this.sending.set(true);
    this.tries.add(reason);
    const { ok, error } = await attempt(this.api.refund(order.id, reason));
    const cancelled = error ? await this.settle(order, error) : ok;
    this.sending.set(false);
    if (cancelled) this.finish(cancelled);
    else this.fail(order, error?.status);
  }

  /** Trả đơn nếu lần gửi báo lỗi mà đơn vẫn đã hủy. */
  private async settle(order: OrderView, e: ApiError): Promise<OrderDetail | undefined> {
    if (unsure(e)) {
      this.outdated = true;
      const now = await attempt(this.api.detail(order.id));
      if (now.ok && isCancelled(now.ok.order)) return now.ok;
      this.failure.set(`${why(e)} nên chưa hủy được. Bạn bấm lại nhé.`);
      this.tries.unsure.set(!now.ok);
      return undefined;
    }
    this.tries.drop();
    if (REFUSED.includes(e.code)) {
      this.outdated = true;
      this.tries.unsure.set(false);
      this.refused.set(true);
    }
    const labels = e.details['seatLabels'];
    if (e.code === 'TICKET_USED' && Array.isArray(labels) && labels.length) this.failure.set(usedText(labels as string[]));
    else if (e.code === 'SHOWTIME_STARTED') this.failure.set(STARTED_TEXT);
    else if ((e.details['fields'] as Record<string, unknown> | undefined)?.['reason']) this.error.set(`Lý do ${REASON_RANGE}`);
    // 401: đã có hộp thoại hết phiên.
    else if (e.status !== 401) this.failure.set(e.message);
    return undefined;
  }

  private finish(d: OrderDetail): void {
    this.tries.unsure.set(false);
    if (!this.gone) this.done.emit(d);
    else this.sayOutside(d.order, refundNotice(d.order, this.tries.mine(d)));
  }

  private fail(order: OrderView, status?: number): void {
    if (this.gone) return this.sayOutside(order, { tone: 'danger', text: this.alert() ?? 'Chưa hủy được.' });
    if (this.outdated) this.recheck.emit();
    // Khóa nút lúc gửi làm rơi focus; hết phiên thì focus đang ở hộp Đăng nhập lại.
    if (status !== 401) afterNextRender(() => (this.error() ? this.box() : this.submit()).nativeElement.focus(), { injector: this.injector });
  }

  /** Rời đơn lúc đang gửi: vẫn phải nói kết quả, và giữ tới khi người bấm đọc. Ngăn kéo còn mở thì nó đã tự nói rồi. */
  private sayOutside(o: OrderView, { tone, text }: Notice): void {
    if (this.tries.closed) this.toast.show({ tone, message: `Đơn ${o.code}: ${text}`, duration: 0 });
  }
}
