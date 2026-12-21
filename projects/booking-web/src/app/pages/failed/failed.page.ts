import { ChangeDetectionStrategy, Component, computed, effect, HostListener, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BookingApi, OrderView, ServerClock, toApiError } from '@cinema/api-client';
import { HoldTimerComponent } from '@cinema/seat-map';
import { ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, EmptyStateComponent, ErrorStateComponent, formatTime, formatVND, IconDirective, SkeletonComponent } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { OfflineStateComponent } from '../../shared/offline-state';
import { NO_ACCESS, orderLink, orderStep } from '../../shared/order-step';
import { latestOrderId, loadOrder, saveOrder } from '../../shared/order.store';
import { clearHoldOf, loadHold, saveHold, StoredHold } from '../seats/hold.store';
import { FAIL_TEXT, failReason } from './failed.model';

type View =
  | { kind: 'loading' }
  | { kind: 'noaccess' }
  | { kind: 'error'; offline: boolean }
  /** heldUntil: hạn giữ ghế (giờ máy) khi lượt giữ còn ACTIVE, null khi đã hết/nhả. */
  | { kind: 'ready'; order: OrderView; heldUntil: number | null };

/** Màn 7 — Thanh toán thất bại / đã hủy: còn giữ ghế thì thử lại qua màn 4, hết giờ thì chọn lại ghế. */
@Component({
  selector: 'app-failed-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CinemaLogoComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    OfflineStateComponent,
    HoldTimerComponent,
    IconDirective,
    SkeletonComponent,
  ],
  templateUrl: './failed.page.html',
  styleUrl: './failed.page.css',
})
export class FailedPage {
  /** Route param :id — mã đơn. */
  readonly id = input.required<string>();

  private readonly booking = inject(BookingApi);
  private readonly clock = inject(ServerClock);
  private readonly router = inject(Router);
  protected readonly tenant = inject(TenantStore).tenant;
  protected readonly noAccessText = NO_ACCESS;

  protected readonly view = signal<View>({ kind: 'loading' });
  private seq = 0;

  protected readonly order = computed(() => {
    const v = this.view();
    return v.kind === 'ready' ? v.order : undefined;
  });
  protected readonly held = computed(() => {
    const v = this.view();
    return v.kind === 'ready' ? v.heldUntil : null;
  });
  protected readonly text = computed(() => {
    const o = this.order();
    return o ? FAIL_TEXT[failReason(o)] : undefined;
  });
  protected readonly seatText = computed(() => (this.order()?.seats ?? []).map((s) => s.label).join(', '));
  protected readonly suat = computed(() => {
    const o = this.order();
    return o ? `${o.showtime.movieTitle} · ${formatTime(new Date(o.showtime.startsAt))}` : '';
  });
  protected readonly amount = computed(() => formatVND(this.order()?.amount ?? 0));

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  /** Back từ trang khác về bằng bfcache: trạng thái đơn/lượt giữ có thể đã đổi, tải lại từ đầu. */
  @HostListener('window:pageshow', ['$event'])
  protected onPageShow(e: PageTransitionEvent): void {
    if (e.persisted) void this.load(this.id());
  }

  protected offline(v: View): boolean {
    return v.kind === 'error' && v.offline;
  }

  protected retry(): void {
    void this.load(this.id());
  }

  /** Lượt giữ hết giờ ngay trên trang. */
  protected onExpire(): void {
    const o = this.order();
    if (!o) return;
    clearHoldOf(o.showtime.id, loadOrder(o.id)?.holdId);
    this.view.set({ kind: 'ready', order: o, heldUntil: null });
  }

  private async load(id: string): Promise<void> {
    const my = ++this.seq;
    this.view.set({ kind: 'loading' });
    const stored = loadOrder(id);
    if (!stored) {
      this.view.set({ kind: 'noaccess' });
      return;
    }
    try {
      const o = await firstValueFrom(this.booking.getOrder(id, stored.holdToken));
      if (my !== this.seq) return;
      const step = orderStep(o.status);
      if (step !== 'failed') {
        void this.router.navigate(orderLink(id, step), { replaceUrl: true });
        return;
      }
      const heldUntil = await this.resolveHold(o, stored.holdId, stored.holdToken, stored.startsAt);
      if (my !== this.seq || heldUntil === undefined) return;
      this.view.set({ kind: 'ready', order: o, heldUntil });
    } catch (e) {
      if (my !== this.seq) return;
      const err = toApiError(e);
      this.view.set(err.status === 403 || err.status === 404 ? { kind: 'noaccess' } : { kind: 'error', offline: err.code === 'NETWORK' });
    }
  }

  /** Hạn giữ ghế (giờ máy) nếu lượt giữ còn ACTIVE; null nếu đã hết/nhả; undefined nếu đã chuyển sang màn khác. */
  private async resolveHold(o: OrderView, holdId: string, token: string, startsAt: string): Promise<number | null | undefined> {
    const sid = o.showtime.id;
    let h;
    try {
      h = await firstValueFrom(this.booking.getHold(holdId, token));
    } catch (e) {
      const err = toApiError(e);
      if (err.status !== 403 && err.status !== 404) throw err;
      clearHoldOf(sid, holdId);
      return null;
    }
    if (h.status === 'ACTIVE') {
      this.saveHoldIfFree(sid, { holdId, holdToken: token, expiresAt: h.expiresAt });
      return this.clock.toClientMs(h.expiresAt);
    }
    const newer = h.status === 'CONVERTED' ? latestOrderId(h, holdId) : null;
    if (newer && newer !== o.id) {
      // Lượt giữ đã có đơn mới (Back về trang cũ): không cho tạo thêm đơn, đi theo đơn mới.
      const n = await firstValueFrom(this.booking.getOrder(newer, token));
      saveOrder({ orderId: n.id, holdId, holdToken: token, showtimeId: sid, startsAt });
      const step = orderStep(n.status);
      if (step === 'wait') {
        this.saveHoldIfFree(sid, { holdId, holdToken: token, expiresAt: h.expiresAt });
        void this.router.navigate(['/suat', sid, 'thanh-toan'], { replaceUrl: true });
      } else {
        void this.router.navigate(orderLink(n.id, step), { replaceUrl: true });
      }
      return undefined;
    }
    clearHoldOf(sid, holdId);
    return null;
  }

  /** Không ghi đè lượt giữ khác của suất nếu nó còn hạn. */
  private saveHoldIfFree(sid: string, h: StoredHold): void {
    const cur = loadHold(sid);
    if (cur && cur.holdId !== h.holdId && this.clock.toClientMs(cur.expiresAt) > Date.now()) return;
    saveHold(sid, h);
  }
}
