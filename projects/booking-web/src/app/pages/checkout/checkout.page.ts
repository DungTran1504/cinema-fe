import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, HostListener, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, BookingApi, CatalogApi, createLoader, LoadState, SeatMapSnapshot, ServerClock, ShowtimeDetail, toApiError } from '@cinema/api-client';
import { HoldTimerComponent, SummaryBarComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  ButtonComponent,
  DialogComponent,
  EmptyStateComponent,
  ERROR_KINDS,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  formatDayLabel,
  formatLabel,
  formatTime,
  formatVND,
  IconDirective,
  PosterComponent,
  SkeletonComponent,
  ToastService,
  TodayService,
  toRating,
  VndPipe,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { OfflineStateComponent } from '../../shared/offline-state';
import { orderLink, orderStep } from '../../shared/order-step';
import { latestOrderId, purgeStaleOrders, saveOrder } from '../../shared/order.store';
import { REDIRECT } from '../../shared/redirect';
import { otherShowtimes } from '../../shared/showtimes';
import { clearHold, clearHoldOf, loadHold, StoredHold } from '../seats/hold.store';
import { CustomerErrors, CustomerForm, fieldErrors, isHttpUrl, returnUrlFor, seatLines, validateCustomer } from './checkout.model';

/** Lượt giữ dùng được: ghế + hạn (giờ máy); prefill khi lượt giữ đã thành đơn chờ trả. */
interface HoldInfo {
  seatIds: string[];
  expiresAt: number;
  prefill?: CustomerForm;
  /** Chắc chắn không có đơn chờ trả hay đã trả: đóng bán thì nhả được ghế. */
  unsold?: boolean;
}

type View = { kind: 'loading' } | { kind: 'ready' } | { kind: 'notfound' } | { kind: 'closed' } | { kind: 'error'; offline: boolean };

const FIELDS: (keyof CustomerForm)[] = ['name', 'phone', 'email'];
const INPUT_ID: Record<keyof CustomerForm, string> = { name: 'co-name', phone: 'co-phone', email: 'co-email' };
const LOST = ['HOLD_EXPIRED', 'HOLD_NOT_FOUND', 'HOLD_FORBIDDEN'];

/** Màn 4 — Thông tin & thanh toán: tóm tắt từ lượt giữ đã lưu, form người nhận vé, tạo đơn rồi chuyển sang cổng. */
@Component({
  selector: 'app-checkout-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    DialogComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    OfflineStateComponent,
    FieldComponent,
    FieldInputDirective,
    HoldTimerComponent,
    IconDirective,
    PosterComponent,
    SkeletonComponent,
    SummaryBarComponent,
    VndPipe,
  ],
  templateUrl: './checkout.page.html',
  styleUrl: './checkout.page.css',
})
export class CheckoutPage {
  /** Route param :id — suất chiếu (đơn chỉ có sau khi bấm Thanh toán). */
  readonly id = input.required<string>();

  private readonly catalog = inject(CatalogApi);
  private readonly booking = inject(BookingApi);
  private readonly clock = inject(ServerClock);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly todaySvc = inject(TodayService);
  private readonly redirect = inject(REDIRECT);
  private readonly tenantStore = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly detailL = createLoader<ShowtimeDetail>();
  private readonly seatsL = createLoader<SeatMapSnapshot>();
  private readonly holdL = createLoader<HoldInfo | null>();
  private readonly reload = signal(0);
  private saved?: StoredHold;

  protected readonly form = signal<CustomerForm>({ name: '', phone: '', email: '' });
  private readonly touched = signal<Partial<Record<keyof CustomerForm, boolean>>>({});
  private readonly submitted = signal(false);
  private readonly serverErrors = signal<CustomerErrors>({});
  protected readonly busy = signal(false);
  protected readonly expired = signal(false);
  /** Bấm Thanh toán thì server báo đã đóng bán. */
  protected readonly salesClosed = signal(false);
  /** Đơn đã tạo: server giữ thông tin người nhận như lần đầu nên khoá ô. */
  protected readonly locked = signal(false);
  /** Đang chuyển sang màn của đơn đã xong: giữ khung xương, không vẽ form trống. */
  private readonly leaving = signal(false);

  protected readonly detail = linkedSignal(() => value(this.detailL.state()));
  private readonly snap = computed(() => value(this.seatsL.state()));
  protected readonly hold = computed(() => value(this.holdL.state()) ?? undefined);

  protected readonly errors = computed<CustomerErrors>(() => {
    const v = validateCustomer(this.form());
    const t = this.touched();
    const all = this.submitted();
    const out: CustomerErrors = {};
    for (const k of FIELDS) {
      const e = this.serverErrors()[k] ?? ((all || t[k]) && v[k]);
      if (e) out[k] = e;
    }
    return out;
  });

  protected readonly lines = computed(() => seatLines(this.snap()?.seats ?? [], this.hold()?.seatIds ?? []));
  protected readonly labels = computed(() => this.lines().map((l) => l.seat));
  protected readonly total = computed(() => this.lines().reduce((n, l) => n + l.price, 0));
  protected readonly totalText = computed(() => formatVND(this.total()));
  protected readonly rating = computed(() => toRating(this.detail()?.movie.ageRating));
  protected readonly fmt = computed(() => {
    const d = this.detail();
    return d ? formatLabel(d.format, d.language) : '';
  });
  protected readonly when = computed(() => {
    const d = this.detail();
    if (!d) return '';
    const t = new Date(d.startsAt);
    return `${formatTime(t)} · ${formatDayLabel(t, this.todaySvc.today()).full}`;
  });
  protected readonly closedDesc = computed(() => {
    const d = this.detail();
    return d
      ? `Suất ${formatTime(new Date(d.startsAt))} · ${d.movie.title} đã đóng bán trên trang này. Bạn chọn suất khác, hoặc hỏi quầy của rạp nếu còn ghế.`
      : '';
  });
  protected readonly other = computed(() => otherShowtimes(this.detail()));

  /** Quá giờ bán, hoặc phim ngừng chiếu (khi đó chỉ suất báo CLOSED, sơ đồ vẫn ON_SALE). */
  private readonly offSale = computed(() => this.detail()?.status === 'CLOSED' || this.snap()?.salesStatus === 'CLOSED');

  protected readonly view = computed<View>(() => {
    if (this.leaving()) return { kind: 'loading' };
    const states = [this.detailL.state(), this.seatsL.state(), this.holdL.state()];
    const err = states.find((s) => s.status === 'error');
    if (err?.status === 'error') {
      if ([400, 404].includes(err.error.status) && err !== this.holdL.state()) return { kind: 'notfound' };
      if (err.error.code === 'SALES_CLOSED') return { kind: 'closed' };
      return { kind: 'error', offline: err.error.code === 'NETWORK' };
    }
    if (states.some((s) => s.status === 'loading')) return { kind: 'loading' };
    if (this.salesClosed() || !['ON_SALE', 'CLOSED'].includes(this.snap()?.salesStatus ?? '')) return { kind: 'closed' };
    // Đơn chờ trả thì server vẫn nhận tiền và ra vé.
    if (this.offSale() && !this.locked()) return { kind: 'closed' };
    return { kind: 'ready' };
  });
  /** Đóng bán: thôi đếm giờ, không mời chọn lại ghế. */
  protected readonly ended = computed(() => this.view().kind === 'closed');
  private readonly releasable = computed(() => this.ended() && !!this.hold()?.unsold);

  constructor() {
    effect(() => {
      const id = this.id();
      this.reload();
      untracked(() => this.start(id));
    });
    effect(() => {
      if (this.releasable()) untracked(() => void this.releaseHold());
    });
  }

  /** Bấm Back từ cổng thanh toán: trang về từ bfcache vẫn đang "gửi" — tải lại lượt giữ để trả tiếp. */
  @HostListener('window:pageshow', ['$event'])
  protected onPageShow(e: PageTransitionEvent): void {
    if (!e.persisted) return;
    this.busy.set(false);
    this.reload.update((n) => n + 1);
  }

  protected set(field: keyof CustomerForm, e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    this.form.update((f) => ({ ...f, [field]: v }));
    if (this.serverErrors()[field]) this.serverErrors.update((s) => ({ ...s, [field]: undefined }));
  }

  protected touch(field: keyof CustomerForm): void {
    this.touched.update((t) => ({ ...t, [field]: true }));
  }

  protected async pay(): Promise<void> {
    const saved = this.saved;
    if (this.busy() || !saved) return;
    this.submitted.set(true);
    if (this.focusFirstError(validateCustomer(this.form()))) return;
    this.busy.set(true);
    const f = this.form();
    try {
      const o = await firstValueFrom(
        this.booking.createOrder(
          { holdId: saved.holdId, customerName: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() || null, returnUrl: returnUrlFor(location.origin) },
          saved.holdToken,
        ),
      );
      saveOrder({ orderId: o.id, holdId: saved.holdId, holdToken: saved.holdToken, showtimeId: this.id(), startsAt: o.showtime.startsAt });
      if (!o.payUrl || !isHttpUrl(o.payUrl)) {
        this.busy.set(false);
        this.toast.show({ tone: 'danger', message: ERROR_KINDS.error.description });
        return;
      }
      // Giữ trạng thái đang gửi tới khi trình duyệt rời trang.
      this.redirect(o.payUrl);
    } catch (e) {
      this.busy.set(false);
      this.fail(toApiError(e));
    }
  }

  protected chooseAgain(): void {
    clearHold(this.id());
    void this.router.navigate(['/suat', this.id(), 'chon-ghe']);
  }

  protected onExpire(): void {
    // Suất đã đóng bán: đơn chờ hết giờ là hết, không mời chọn lại ghế.
    if (this.offSale()) this.locked.set(false);
    this.expired.set(true);
  }

  protected offline(v: View): boolean {
    return v.kind === 'error' && v.offline;
  }

  protected retry(): void {
    this.reload.update((n) => n + 1);
  }

  private start(id: string): void {
    purgeStaleOrders();
    this.expired.set(false);
    this.salesClosed.set(false);
    this.locked.set(false);
    this.leaving.set(false);
    const saved = loadHold(id) ?? undefined;
    this.saved = saved;
    if (!saved) {
      void this.router.navigate(['/suat', id, 'chon-ghe'], { replaceUrl: true });
      return;
    }
    void this.detailL.run(() => firstValueFrom(this.catalog.showtime(id)));
    void this.seatsL.run(() => firstValueFrom(this.booking.seats(id)));
    void this.holdL.run(() => this.resolveHold(id, saved));
  }

  /** ACTIVE ⇒ dùng tiếp (điền sẵn nếu từng có đơn thất bại); đã thành đơn chờ trả ⇒ điền sẵn, hạn theo đơn; đơn đã xong ⇒ sang màn của đơn; còn lại ⇒ hết giờ. */
  private async resolveHold(id: string, saved: StoredHold): Promise<HoldInfo | null> {
    let h;
    try {
      h = await firstValueFrom(this.booking.getHold(saved.holdId, saved.holdToken));
    } catch (e) {
      const err = toApiError(e);
      if (err.status !== 403 && err.status !== 404) throw err;
      return this.lose(id);
    }
    const orderId = latestOrderId(h, saved.holdId);
    if (h.status === 'ACTIVE') {
      const unsold = !orderId || (await this.prefillFromOrder(orderId, saved.holdToken));
      return { seatIds: h.seatIds, expiresAt: this.clock.toClientMs(h.expiresAt), unsold };
    }
    if (h.status !== 'CONVERTED' || !orderId) return this.lose(id);
    const o = await firstValueFrom(this.booking.getOrder(orderId, saved.holdToken));
    // Khôi phục bản lưu khi trình duyệt mất khoá cb-order.
    saveOrder({ orderId: o.id, holdId: saved.holdId, holdToken: saved.holdToken, showtimeId: id, startsAt: o.showtime.startsAt });
    const step = orderStep(o.status);
    if (step !== 'wait') {
      this.leaving.set(true);
      void this.router.navigate(orderLink(o.id, step), { replaceUrl: true });
      return null;
    }
    this.form.set({ name: o.customerName ?? '', phone: o.phone ?? '', email: o.email ?? '' });
    this.locked.set(true);
    return { seatIds: o.seats.map((s) => s.seatId), expiresAt: this.clock.toClientMs(o.paymentExpiresAt ?? h.expiresAt) };
  }

  /** Đơn trước đã thất bại/hủy (true): điền sẵn người nhận, vẫn cho sửa (đơn mới sẽ tạo lại). Lỗi thì bỏ qua. */
  private async prefillFromOrder(orderId: string, token: string): Promise<boolean> {
    try {
      const o = await firstValueFrom(this.booking.getOrder(orderId, token));
      if (orderStep(o.status) !== 'failed') return false;
      this.form.set({ name: o.customerName ?? '', phone: o.phone ?? '', email: o.email ?? '' });
      return true;
    } catch {
      return false; // form để trống
    }
  }

  /** Đóng bán khi chưa có đơn: nhả ghế ngay cho quầy bán; lỗi thì server tự nhả khi hết hạn. */
  private async releaseHold(): Promise<void> {
    const id = this.id();
    const h = this.saved;
    if (!h) return;
    try {
      await firstValueFrom(this.booking.releaseHold(h.holdId, h.holdToken), { defaultValue: undefined });
    } catch {
      // bỏ qua
    }
    clearHoldOf(id, h.holdId);
  }

  private lose(id: string): null {
    clearHold(id);
    this.expired.set(true);
    return null;
  }

  private fail(e: ApiError): void {
    if (LOST.includes(e.code)) {
      this.lose(this.id());
      return;
    }
    if (e.code === 'VALIDATION_FAILED') {
      this.serverErrors.set(fieldErrors(e));
      if (this.focusFirstError(this.serverErrors())) return;
    }
    if (e.code === 'ONLINE_SALES_PAUSED') {
      this.tenantStore.pauseOnlineSales();
      void this.tenantStore.showPaused();
      return;
    }
    if (e.code === 'SALES_CLOSED') {
      this.salesClosed.set(true);
      // Server chỉ báo mã này khi không còn đơn chờ trả.
      this.locked.set(false);
      void this.refreshDetail();
      return;
    }
    this.toast.show({ tone: 'danger', message: e.message });
  }

  /** Bị đóng bán lúc tạo đơn: phim vừa ngừng chiếu thì link phải đổi. Lỗi thì giữ bản đang có. */
  private async refreshDetail(): Promise<void> {
    const id = this.id();
    try {
      const d = await firstValueFrom(this.catalog.showtime(id));
      if (id === this.id()) this.detail.set(d);
    } catch {
      // vẫn là màn đóng bán
    }
  }

  /** Focus ô lỗi đầu tiên; trả về true nếu có lỗi. */
  private focusFirstError(errs: CustomerErrors): boolean {
    const first = FIELDS.find((k) => errs[k]);
    if (!first) return false;
    this.host.querySelector<HTMLInputElement>('#' + INPUT_ID[first])?.focus();
    return true;
  }
}

function value<T>(s: LoadState<T>): T | undefined {
  return s.status === 'ready' ? s.value : undefined;
}
