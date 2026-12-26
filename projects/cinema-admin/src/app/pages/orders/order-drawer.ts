import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, output, signal, untracked, viewChild } from '@angular/core';
import { OrderAdminApi, OrderDetail, OrderView, ServerClock } from '@cinema/api-client';
import { SEAT_TYPES, toSeatType } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  ButtonComponent,
  DrawerComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FooterSlotDirective,
  formatDayLabel,
  formatLabel,
  formatTime,
  formatVND,
  IconDirective,
  SkeletonComponent,
  StatusBadgeComponent,
  ticketDate,
  ToastService,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { hasRole, MANAGERS } from '../../core/staff.guard';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { pollWhileVisible } from '../../shared/poll';
import { printTickets } from '../../shared/print-tickets';
import { PrintService } from '../../shared/print.service';
import { isCancelled, isCounter, Notice, orderBadge, orderSteps, payerText, phoneText, refundBlock, refundNotice, refundUnsure, sortedSeats } from './orders.model';
import { RefundDialogComponent } from './refund-dialog';
import { RefundTries } from './refund-tries';

const POLL_MS = 30_000;
const TICKET_BADGES: Record<string, string> = { VALID: 'not_checked', USED: 'checked_in', VOID: 'cancelled' };

/** Chi tiết một đơn: in lại vé, hủy và hoàn tiền. Mỗi đơn mở một ngăn kéo mới, vì lời dặn trả tiền chỉ thuộc lần mở này. */
@Component({
  selector: 'app-order-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PrintService, RefundTries],
  imports: [
    ActionsSlotDirective,
    ButtonComponent,
    DrawerComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FooterSlotDirective,
    IconDirective,
    RefundDialogComponent,
    SkeletonComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './order-drawer.html',
  styles: `
    :host { display: contents; }
    /* Phần viết thẳng trong d4-Orders. */
    .od-body { display: flex; flex-direction: column; gap: 20px; overflow-wrap: anywhere; }
    .od-badges, .od-part { gap: 8px; }
    .od-steps { gap: 10px; }
    h3 { margin: 0; }
    .od-dl { grid-template-columns: 110px minmax(0, 1fr); }
    .od-code { font-size: 13px; }
    .od-show { color: var(--ink); }
    .od-seat { min-width: 44px; }
    .od-price { flex: 1; }
    .od-step { gap: 0; }
    .ad-steps__dot.is-bad { background: var(--danger); border-color: var(--danger); color: var(--on-danger); }
    .od-notice { font-weight: 600; }
    .od-notice:focus { outline: none; }
    .od-foot { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-3); }
  `,
})
export class OrderDrawerComponent {
  readonly orderId = input.required<string>();
  /** Đơn vừa đổi trạng thái: danh sách và số đếm nên tải lại. */
  readonly changed = output<void>();
  readonly dismiss = output<void>();

  private readonly api = inject(OrderAdminApi);
  private readonly clock = inject(ServerClock);
  private readonly rap = inject(RapStore);
  private readonly session = inject(SessionStore);
  private readonly printer = inject(PrintService);
  private readonly toast = inject(ToastService);
  private readonly tries = inject(RefundTries);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly live = new LiveData<OrderDetail>(async (id) => {
    // Chỉ lượt đọc bắt đầu sau khi mất phản hồi mới cho biết đơn đã hủy chưa.
    const unsure = this.tries.unsure();
    const d = await firstValueFrom(this.api.detail(id));
    if (unsure) this.tries.unsure.set(false);
    return d;
  }, POLL_MS);
  /** Lịch sử chỉ dài thêm: bản ít bước hơn là lượt đọc từ trước khi hủy, về muộn. */
  protected readonly detail = linkedSignal<OrderDetail | undefined, OrderDetail | undefined>({
    source: this.live.data,
    computation: (d, prev) => (d && prev?.value && prev.value.events.length > d.events.length ? prev.value : d),
  });
  protected readonly failure = computed(() => {
    const e = this.live.error();
    return e?.status === 404 || e?.status === 400 ? undefined : loadFailure(e, 'đơn hàng');
  });
  protected readonly retryable = computed(() => this.failure()?.kind !== 'forbidden');
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly staleAt = computed(() => (this.offline() && this.live.at() ? formatTime(new Date(this.live.at()!)) : ''));

  protected readonly title = computed(() => (this.detail() ? `Đơn ${this.detail()!.order.code}` : 'Đơn hàng'));
  protected readonly sub = computed(() => {
    const o = this.detail()?.order;
    return o && `${isCounter(o) ? 'Tại quầy' : 'Online'} · tạo lúc ${formatTime(new Date(o.createdAt))}, ${ticketDate(o.createdAt).replace(' · ', ' ')}`;
  });
  protected readonly view = computed(() => {
    const d = this.detail();
    if (!d) return undefined;
    const o = d.order;
    const counter = isCounter(o);
    return {
      badge: orderBadge(o),
      channel: counter ? 'counter' : 'online',
      customer: counter ? [] : rows([['Họ tên', o.customerName], ['Số điện thoại', phoneText(o.phone ?? '')], ['Email', o.email]]),
      movie: o.showtime.movieTitle,
      rating: o.showtime.ageRating,
      show: this.showText(o),
      seats: sortedSeats(o).map((s) => {
        const ticket = o.tickets.find((t) => t.seatLabel === s.label);
        return { label: s.label, text: [s.type ? SEAT_TYPES[toSeatType(s.type)] : '', formatVND(s.price)].filter(Boolean).join(' · '), badge: ticket && TICKET_BADGES[ticket.status] };
      }),
      amount: formatVND(o.amount),
      payment: counter ? rows([['Hình thức', o.paymentMethod === 'CARD' ? 'Thẻ tại quầy' : 'Tiền mặt']]) : rows([['Cổng', 'Cổng thanh toán thử nghiệm']]),
      transaction: counter ? null : o.paymentId,
      steps: orderSteps(d),
    };
  });

  // Hủy và hoàn tiền
  private readonly now = signal(this.serverNow());
  private readonly paid = computed(() => this.detail()?.order.status === 'PAID');
  protected readonly printable = this.paid;
  protected readonly refundable = computed(() => this.paid() && hasRole(this.session.user()?.roles, MANAGERS));
  protected readonly block = computed(() => {
    const o = this.detail()?.order;
    return o && this.refundable() ? refundBlock(o, this.session.owner(), this.now()) : undefined;
  });
  protected readonly asking = signal(false);
  private readonly settled = signal<Notice | undefined>(undefined);
  protected readonly notice = computed<Notice | undefined>(() => {
    const o = this.detail()?.order;
    // Đang mở hộp hủy thì hộp đã nói câu này.
    const unsure = this.tries.unsure() && !this.asking() && o;
    return this.settled() ?? (unsure ? { tone: 'danger', text: refundUnsure(unsure) } : undefined);
  });
  /** Mở lại đơn quầy đã hủy: lời dặn lần trước đã hết, phải nói rõ ai trả tiền. */
  protected readonly payer = computed(() => (this.detail() && !this.notice() ? payerText(this.detail()!) : ''));
  private readonly noticeBox = viewChild<ElementRef<HTMLElement>>('noticeBox');
  /** Bản gần nhất đã xem, để biết đơn vừa đổi trạng thái. */
  private seen?: OrderView;
  private printing = false;

  constructor() {
    const stop = pollWhileVisible(() => this.now.set(this.serverNow()), 1000);
    inject(DestroyRef).onDestroy(stop);
    effect(() => {
      const id = this.orderId();
      untracked(() => this.live.open(id));
    });
    effect(() => {
      const d = this.detail();
      if (d) untracked(() => this.follow(d));
    });
    // Lời dặn trả tiền nằm đầu ngăn kéo: đang cuộn xuống dưới cũng phải thấy.
    effect(() => {
      if (this.notice()) untracked(() => this.afterDraw((drawer) => (drawer.querySelector('.cb-drawer__body')!.scrollTop = 0)));
    });
  }

  /** Đơn vừa hủy theo phản hồi: hiện ngay, không chờ nhịp hỏi. */
  protected onDone(d: OrderDetail): void {
    this.detail.set(d);
  }

  protected async print(): Promise<void> {
    const o = this.detail()?.order;
    if (!o || this.printing) return;
    this.printing = true;
    try {
      // Địa chỉ theo cụm của đơn, không phải cụm đang xem.
      const address = this.rap.cinemas().find((c) => c.id === o.cinemaId)?.address ?? null;
      const tickets = printTickets(o, { tenant: this.rap.tenant()?.name ?? '', address, printedAt: new Date(this.serverNow()) });
      await this.printer.print(tickets);
      if (!this.tries.closed) this.toast.show({ tone: 'success', message: `Đã gửi ${tickets.length} vé tới máy in` });
    } catch {
      this.toast.show({ tone: 'danger', message: 'Chưa in được vé. Bạn bấm In vé lại nhé.' });
    } finally {
      this.printing = false;
    }
  }

  private follow(d: OrderDetail): void {
    const before = this.seen;
    this.seen = d.order;
    if (!before || before.status === d.order.status) return;
    this.changed.emit();
    if (before.status === 'PAID' && isCancelled(d.order)) this.settle(d);
  }

  /** Đơn vừa bị hủy trong lúc ngăn kéo mở, do mình hoặc do người khác. */
  private settle(d: OrderDetail): void {
    const [mine, asking] = [this.tries.mine(d), this.asking()];
    const notice = refundNotice(d.order, mine);
    this.asking.set(false);
    if (isCounter(d.order)) this.settled.set(notice);
    else if (mine || asking) this.toast.show({ tone: notice.tone, message: notice.text, duration: 8000 });
    // Nút vừa bấm không còn thì mất focus: đưa về lời báo, hoặc về nút đóng.
    this.afterDraw((drawer) => {
      if (!drawer.contains(document.activeElement)) (this.noticeBox()?.nativeElement ?? drawer.querySelector('button'))?.focus();
    });
  }

  private afterDraw(act: (drawer: HTMLElement) => void): void {
    const run = () => {
      const drawer = this.host.querySelector<HTMLElement>('.cb-drawer');
      if (drawer) act(drawer);
    };
    afterNextRender(run, { injector: this.injector });
  }

  private showText(o: OrderView): string {
    const at = new Date(o.showtime.startsAt);
    const year = vnDateKey(at).slice(0, 4);
    const day = formatDayLabel(at).full.replace(' · ', ' ') + (year === vnDateKey(new Date(this.serverNow())).slice(0, 4) ? '' : `/${year}`);
    const format = o.showtime.format && formatLabel(o.showtime.format, o.showtime.language ?? '', ' ');
    return [formatTime(at), day, o.showtime.roomName, format, o.cinemaId === this.rap.cinema()?.id ? '' : o.showtime.cinemaName].filter(Boolean).join(' · ');
  }

  private serverNow(): number {
    return Date.now() + this.clock.offsetMs;
  }
}

const rows = (list: [string, string | null][]) => list.filter((r): r is [string, string] => !!r[1]);
