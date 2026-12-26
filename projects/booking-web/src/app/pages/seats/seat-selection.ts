import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError, BookingApi, HoldResult, ServerClock, toApiError } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { latestOrderId, saveOrder } from '../../shared/order.store';
import { orderStep } from '../../shared/order-step';
import { clearHold, clearHoldOf, loadHold, purgeStaleHolds, saveHold, StoredHold } from './hold.store';

export const maxSeatsText = (max: number) => `Bạn chỉ chọn được tối đa ${max} ghế mỗi lượt`;

/** Đơn chờ thanh toán của lượt giữ đã lưu. */
export interface PendingOrder {
  orderId: string;
  code: string;
  labels: string[];
}

interface Seat {
  id: string;
  label: string;
}

/** Lượt giữ của một suất. Đổi suất / Chọn lại thì mở phiên mới; phiên cũ chạy nốt lời gọi đang dở nhưng không đụng signal. */
interface Session {
  showtimeId: string;
  resync: () => void;
  hold?: StoredHold;
  /** Ghế server đang giữ trong lượt giữ này. */
  held: ReadonlySet<string>;
  /** Lượt bấm cuối của từng ghế: lỗi của lượt bấm cũ hơn thì không hoàn tác. */
  last: Map<string, number>;
}

/** Ghế "của tôi" và lượt giữ: cập nhật ngay, gọi API nối đuôi nhau, xử lý 409/410/422. Cung cấp ở SeatsPage. */
@Injectable()
export class SeatSelection {
  private readonly api = inject(BookingApi);
  private readonly clock = inject(ServerClock);
  private readonly toast = inject(ToastService);

  private readonly mineSig = signal<ReadonlySet<string>>(new Set());
  private readonly takenSig = signal<ReadonlySet<string>>(new Set());
  private readonly expiresAtSig = signal<number | undefined>(undefined);
  private readonly expiredSig = signal(false);
  private readonly shakeSig = signal<{ id: string; key: number } | undefined>(undefined);
  private readonly salesClosedSig = signal(false);
  private readonly pausedSig = signal(false);
  private readonly pending = signal(0);
  private readonly pendingOrderSig = signal<PendingOrder | undefined>(undefined);
  private readonly cancellingSig = signal(false);

  readonly mine = this.mineSig.asReadonly();
  readonly taken = this.takenSig.asReadonly();
  readonly expiresAt = this.expiresAtSig.asReadonly();
  readonly expired = this.expiredSig.asReadonly();
  readonly shake = this.shakeSig.asReadonly();
  /** Server trả SALES_CLOSED khi giữ ghế. */
  readonly salesClosed = this.salesClosedSig.asReadonly();
  /** Server trả ONLINE_SALES_PAUSED: rạp vừa tắt bán online. */
  readonly paused = this.pausedSig.asReadonly();
  /** Lượt giữ đã thành đơn chờ trả: chưa cho chọn ghế cho tới khi hủy đơn. */
  readonly pendingOrder = this.pendingOrderSig.asReadonly();
  readonly cancelling = this.cancellingSig.asReadonly();
  readonly busy = computed(() => this.pending() > 0);

  private session?: Session;
  private queue: Promise<void> = Promise.resolve();
  private seq = 0;

  init(showtimeId: string, resync: () => void): Promise<void> {
    purgeStaleHolds((iso) => this.clock.toClientMs(iso));
    const s = this.open(showtimeId, resync);
    this.mineSig.set(new Set());
    this.takenSig.set(new Set());
    this.expiresAtSig.set(undefined);
    this.expiredSig.set(false);
    this.shakeSig.set(undefined);
    this.salesClosedSig.set(false);
    this.pausedSig.set(false);
    this.pendingOrderSig.set(undefined);
    return this.enqueue(s, () => this.restore(s));
  }

  toggle(seat: Seat, on: boolean): Promise<void> {
    const s = this.session;
    if (!s || this.mineSig().has(seat.id) === on || (on && this.pendingOrderSig())) return Promise.resolve();
    this.mark(seat.id, on);
    const n = ++this.seq;
    s.last.set(seat.id, n);
    return this.enqueue(s, async () => {
      if (s !== this.session) return;
      try {
        await this.apply(s, seat.id, on);
      } catch (e) {
        if (s !== this.session) return;
        if (s.last.get(seat.id) === n) this.mark(seat.id, !on);
        this.fail(s, seat, toApiError(e));
      }
    });
  }

  expire(): void {
    this.expiredSig.set(true);
  }

  /** Realtime đã báo các ghế 409 này: bỏ khỏi taken để lần về AVAILABLE sau hiện đúng. */
  forgetTaken(ids: Iterable<string>): void {
    const t = this.takenSig();
    const drop = [...ids].filter((id) => t.has(id));
    if (drop.length) this.takenSig.set(new Set([...t].filter((id) => !drop.includes(id))));
  }

  /** Hủy đơn chờ trả để đổi ghế: lượt giữ ACTIVE trở lại (ghế của tôi + đồng hồ). `rechoose` false (suất đã đóng bán): nhả ghế luôn cho quầy bán. */
  async cancelPending(rechoose = true): Promise<'cancelled' | 'paid' | 'failed'> {
    const s = this.session;
    const p = this.pendingOrderSig();
    const h = s?.hold ?? (s ? loadHold(s.showtimeId) : null);
    if (!s || !p || !h) return 'failed';
    this.cancellingSig.set(true);
    try {
      await firstValueFrom(this.api.cancelOrder(p.orderId, h.holdToken));
      if (s === this.session) this.toast.show({ tone: 'success', message: `Đã hủy đơn ${p.code}.${rechoose ? ' Bạn chọn lại ghế nhé.' : ''}` });
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'ORDER_ALREADY_PAID') return 'paid';
      if (err.code !== 'ORDER_NOT_PENDING') {
        if (s === this.session) this.toast.show({ tone: 'danger', message: err.message });
        return 'failed';
      }
      // Không còn chờ trả: có thể webhook đã áp SUCCESS; đã trả thì để màn sang xác nhận, đừng báo như đã hủy.
      if (await this.isPaid(p.orderId, h.holdToken)) return 'paid';
    } finally {
      this.cancellingSig.set(false);
    }
    if (s !== this.session) return 'cancelled';
    this.pendingOrderSig.set(undefined);
    if (!rechoose) {
      await this.drop();
      return 'cancelled';
    }
    // Bỏ lượt giữ cũ trong phiên: nếu restore thấy nó đã hết hạn thì ghế bấm đầu tiên phải tạo lượt mới.
    s.hold = undefined;
    s.held = new Set();
    await this.enqueue(s, () => this.restore(s));
    return 'cancelled';
  }

  private async isPaid(orderId: string, token: string): Promise<boolean> {
    try {
      return orderStep((await firstValueFrom(this.api.getOrder(orderId, token))).status) === 'ticket';
    } catch {
      return false;
    }
  }

  reset(): Promise<void> {
    this.expiredSig.set(false);
    return this.drop();
  }

  release(): Promise<void> {
    return this.drop();
  }

  /** Suất đóng bán hoặc rạp tắt bán online: tab khác có thể vừa tạo đơn từ lượt giữ này nên hỏi lại, chắc còn ACTIVE mới nhả. Lỗi thì để server tự nhả khi hết hạn. */
  releaseIfActive(): Promise<void> {
    const s = this.session;
    const h = s?.hold;
    if (!s || !h || this.pendingOrderSig()) return Promise.resolve();
    s.hold = undefined;
    s.held = new Set();
    this.mineSig.set(new Set());
    this.expiresAtSig.set(undefined);
    return this.enqueue(s, async () => {
      const r = await firstValueFrom(this.api.getHold(h.holdId, h.holdToken));
      if (r.status === 'CONVERTED') {
        await this.reconcileOrder(s, h, r);
        return;
      }
      clearHoldOf(s.showtimeId, h.holdId);
      if (r.status === 'ACTIVE') await firstValueFrom(this.api.releaseHold(h.holdId, h.holdToken), { defaultValue: undefined });
    });
  }

  holdId(): string | undefined {
    return this.session?.hold?.holdId;
  }

  private open(showtimeId: string, resync: () => void): Session {
    this.session = { showtimeId, resync, held: new Set(), last: new Map() };
    this.pending.set(0);
    return this.session;
  }

  private enqueue(s: Session, job: () => Promise<void>): Promise<void> {
    this.pending.update((n) => n + 1);
    const run = this.queue
      .then(job)
      .catch(() => undefined) // giữ hàng đợi sống
      .finally(() => {
        if (s === this.session) this.pending.update((n) => n - 1);
      });
    this.queue = run;
    return run;
  }

  private async restore(s: Session): Promise<void> {
    if (s !== this.session) return;
    const saved = loadHold(s.showtimeId);
    if (!saved) return;
    try {
      await this.reconcileStoredHold(s, saved);
    } catch (e) {
      if (s === this.session) this.toast.show({ tone: 'danger', message: toApiError(e).message });
    }
  }

  /** Lượt giữ đã lưu còn ACTIVE thì nhận lại (true); không còn thì xoá (false); lỗi khác (mạng…) ném ra, giữ bản lưu. */
  private async reconcileStoredHold(s: Session, saved: StoredHold): Promise<boolean> {
    try {
      const r = await firstValueFrom(this.api.getHold(saved.holdId, saved.holdToken));
      // Server tự trả EXPIRED khi quá hạn; không so với đồng hồ máy (có thể lệch).
      if (r.status === 'CONVERTED') return await this.reconcileOrder(s, saved, r);
      if (r.status !== 'ACTIVE') {
        clearHold(s.showtimeId);
        return false;
      }
      s.hold = { ...saved, expiresAt: r.expiresAt };
      s.held = new Set(r.seatIds);
      saveHold(s.showtimeId, s.hold);
      if (s === this.session) {
        // giữ cả ghế khách vừa bấm trong lúc chờ khôi phục
        this.mineSig.update((m) => new Set([...r.seatIds, ...m]));
        this.expiresAtSig.set(this.clock.toClientMs(r.expiresAt));
      }
      return true;
    } catch (e) {
      const err = toApiError(e);
      if (err.status !== 403 && err.status !== 404) throw err;
      clearHold(s.showtimeId);
      return false;
    }
  }

  /** Lượt giữ đã thành đơn: chờ trả thì giữ bản lưu + báo cho màn; đơn khác hoặc không có thì xoá bản lưu. Luôn false. */
  private async reconcileOrder(s: Session, saved: StoredHold, r: HoldResult): Promise<false> {
    const orderId = latestOrderId(r, saved.holdId);
    const o = orderId ? await firstValueFrom(this.api.getOrder(orderId, saved.holdToken)) : null;
    if (!o || orderStep(o.status) !== 'wait') {
      clearHoldOf(s.showtimeId, saved.holdId);
      return false;
    }
    saveOrder({ orderId: o.id, holdId: saved.holdId, holdToken: saved.holdToken, showtimeId: s.showtimeId, startsAt: o.showtime.startsAt });
    s.hold = saved;
    if (s === this.session) this.pendingOrderSig.set({ orderId: o.id, code: o.code, labels: o.seats.map((x) => x.label) });
    return false;
  }

  private async apply(s: Session, id: string, on: boolean): Promise<void> {
    const h = s.hold;
    if (on && !h) {
      // Còn bản lưu (khôi phục lỗi mạng): đối soát trước, đừng tạo lượt mới đè lên lượt cũ.
      const saved = loadHold(s.showtimeId);
      if (saved && (await this.reconcileStoredHold(s, saved))) {
        if (!s.held.has(id)) await this.apply(s, id, on);
        return;
      }
      if (this.pendingOrderSig()) {
        this.mark(id, false);
        return;
      }
      const r = await firstValueFrom(this.api.createHold(s.showtimeId, [id]));
      s.hold = { holdId: r.holdId, holdToken: r.holdToken ?? '', expiresAt: r.expiresAt };
      s.held = new Set(r.seatIds);
      saveHold(s.showtimeId, s.hold);
      if (s === this.session) this.expiresAtSig.set(this.clock.toClientMs(r.expiresAt));
    } else if (on && h) {
      s.held = new Set((await firstValueFrom(this.api.addSeats(h.holdId, h.holdToken, [id]))).seatIds);
    } else if (h && s.held.has(id)) {
      if (s.held.size > 1) {
        s.held = new Set((await firstValueFrom(this.api.removeSeat(h.holdId, h.holdToken, id))).seatIds);
        return;
      }
      // bỏ ghế cuối = nhả cả lượt giữ
      await firstValueFrom(this.api.releaseHold(h.holdId, h.holdToken), { defaultValue: undefined });
      s.hold = undefined;
      s.held = new Set();
      clearHold(s.showtimeId);
      if (s === this.session) this.expiresAtSig.set(undefined);
    }
  }

  /** Nhả lượt giữ hiện tại sau các lời gọi đang dở; lỗi thì bỏ qua (server tự nhả khi hết hạn). */
  private drop(): Promise<void> {
    const old = this.session;
    if (!old) return Promise.resolve();
    const s = this.open(old.showtimeId, old.resync);
    this.mineSig.set(new Set());
    this.expiresAtSig.set(undefined);
    return this.enqueue(s, async () => {
      const h = old.hold ?? loadHold(old.showtimeId);
      old.hold = undefined;
      clearHold(old.showtimeId);
      if (!h) return;
      try {
        await firstValueFrom(this.api.releaseHold(h.holdId, h.holdToken), { defaultValue: undefined });
      } catch {
        // đã hết hạn / không còn
      }
    });
  }

  private fail(s: Session, seat: Seat, e: ApiError): void {
    switch (e.code) {
      case 'SEAT_UNAVAILABLE': {
        const raw = e.details['seatIds'];
        const ids = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
        this.takenSig.update((t) => new Set([...t, ...(ids.length ? ids : [seat.id])]));
        this.shakeSig.set({ id: seat.id, key: Date.now() });
        this.toast.show({ tone: 'warning', message: `Ghế ${seat.label} vừa có người khác chọn` });
        s.resync();
        return;
      }
      case 'HOLD_EXPIRED':
      case 'HOLD_NOT_FOUND':
        this.expiredSig.set(true);
        return;
      case 'MAX_SEATS_EXCEEDED': {
        const max = e.details['max'];
        this.toast.show({ tone: 'warning', message: typeof max === 'number' ? maxSeatsText(max) : e.message });
        return;
      }
      case 'ONLINE_SALES_PAUSED':
        this.pausedSig.set(true);
        return;
      case 'SALES_CLOSED':
        this.salesClosedSig.set(true);
        break;
    }
    this.toast.show({ tone: 'danger', message: e.message });
  }

  private mark(id: string, on: boolean): void {
    this.mineSig.update((m) => {
      const next = new Set(m);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
