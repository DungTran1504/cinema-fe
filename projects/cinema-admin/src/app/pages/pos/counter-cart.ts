import { computed, DestroyRef, inject, Injectable, signal, WritableSignal } from '@angular/core';
import { ApiError, CounterApi, CounterMethod, HoldResult, OrderView, ServerClock, toApiError } from '@cinema/api-client';
import { ToastService, Tone } from '@cinema/ui';
import { firstValueFrom, Observable } from 'rxjs';

export interface CartSeat {
  id: string;
  label: string;
}

const CHANGED = 'Giỏ vừa thay đổi nên chưa thu tiền. Bạn kiểm tra tổng tiền rồi bấm Xác nhận lại nhé.';

/** Server đã từ chối. Còn lại (mất mạng, 5xx, thân hỏng) là không biết server đã làm hay chưa. */
const rejected = (e: ApiError) => e.status >= 400 && e.status < 500;

/** Mã server chỉ trả sau khi đã thấy lượt giữ chưa thành đơn đang có hiệu lực. */
const NOT_SOLD = ['HOLD_EXPIRED', 'HOLD_NOT_FOUND', 'SALES_CLOSED', 'SEAT_UNAVAILABLE', 'VALIDATION_FAILED'];
/** Trong số đó, đơn đã bán rồi bị hủy cũng ra hai mã này. */
const MAYBE_CANCELLED = ['HOLD_EXPIRED', 'SALES_CLOSED'];

/** Một lần bấm hoặc kéo vùng chưa xong. */
interface Op {
  on: boolean;
  ids: WritableSignal<string[]>;
}

/** Giỏ của một suất. Đổi suất, bỏ chọn thì mở giỏ mới; giỏ cũ chạy nốt lời gọi dở mà không đụng tới màn hình. */
class Session {
  /** Mã tự sinh, có trước khi server nhận. */
  holdId?: string;
  /** Lời gọi trước không rõ kết quả: `held` có thể lệch với server. */
  doubt = false;
  readonly held = signal<ReadonlySet<string>>(new Set());
  readonly ops = signal<readonly Op[]>([]);
  readonly expiresAt = signal<number | undefined>(undefined);
  readonly expired = signal(false);
  readonly confirming = signal(false);
  readonly unsure = signal(false);
  readonly jobs = signal(0);
  /** Ghế server đang giữ, cộng trừ các lần bấm chưa xong. Lần bấm lỗi thì bỏ khỏi `ops` là giỏ về đúng như server. */
  readonly mine = computed<ReadonlySet<string>>(() => {
    const out = new Set(this.held());
    for (const op of this.ops())
      for (const id of op.ids()) {
        if (op.on) out.add(id);
        else out.delete(id);
      }
    return out;
  });

  constructor(
    readonly showtimeId: string,
    readonly resync: () => void,
  ) {}

  /** Server đã xác nhận có lượt giữ này. */
  get real(): boolean {
    return this.expiresAt() !== undefined;
  }
}

/** Giỏ giữ ghế của thu ngân: cập nhật ngay, gọi server lần lượt, thu tiền gọi lại được khi mất phản hồi. Cung cấp ở PosPage. */
@Injectable()
export class CounterCart {
  private readonly api = inject(CounterApi);
  private readonly clock = inject(ServerClock);
  private readonly toasts = inject(ToastService);

  private readonly session = signal(new Session('', () => undefined));
  private readonly takenSig = signal<ReadonlySet<string>>(new Set());
  private readonly shakeSig = signal<{ id: string; key: number } | undefined>(undefined);
  private readonly salesClosedSig = signal(false);
  private readonly recoveredSig = signal<OrderView | null>(null);
  private readonly pendingSig = signal(false);

  readonly mine = computed(() => this.session().mine());
  /** Ghế vừa bị 409 mà realtime chưa kịp báo. */
  readonly taken = this.takenSig.asReadonly();
  readonly expiresAt = computed(() => this.session().expiresAt());
  readonly expired = computed(() => this.session().expired());
  readonly salesClosed = this.salesClosedSig.asReadonly();
  readonly busy = computed(() => this.session().jobs() > 0);
  readonly confirming = computed(() => this.session().confirming());
  /** Đã gửi thu tiền nhưng không biết đơn tạo chưa. */
  readonly unsure = computed(() => this.session().unsure());
  /** Đang thu tiền hoặc chưa rõ kết quả: không đổi được giỏ. */
  readonly locked = computed(() => this.confirming() || this.unsure());
  readonly shake = this.shakeSig.asReadonly();
  /** Đơn đã thu tìm thấy muộn: lúc `init` bị mất mạng, chọn ghế tiếp mới kiểm tra được. */
  readonly recovered = this.recoveredSig.asReadonly();

  /** Mất mạng nên chưa biết khách trong bản lưu đã trả tiền hay còn giữ ghế. */
  readonly pending = this.pendingSig.asReadonly();

  /** Lượt giữ của đơn đang hiện ở màn đã thanh toán. Bản lưu còn tới khi sang khách khác, để tải lại trang vẫn thấy đơn. */
  private sold?: string;
  /** Lượt giữ còn hạn mà `recover` tìm thấy, chờ mở đúng suất. */
  private found?: HoldResult;
  private queue: Promise<unknown> = Promise.resolve();
  private shakes = 0;
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  /** Mở giỏ cho một suất và khôi phục lượt giữ đã lưu; trả đơn nếu lượt giữ đó đã thu tiền xong và chưa bị hủy. */
  init(showtimeId: string, resync: () => void): Promise<OrderView | null> {
    const s = this.open(showtimeId, resync);
    this.takenSig.set(new Set());
    this.shakeSig.set(undefined);
    this.salesClosedSig.set(false);
    this.recoveredSig.set(null);
    return this.enqueue(s, async () => {
      try {
        return await this.restore(s);
      } catch (e) {
        this.fail(s, toApiError(e));
        return null;
      }
    });
  }

  /** Tìm lại khách đang dở khi chưa mở suất nào: đơn đã thu, hoặc suất phải mở lại vì ghế còn giữ hay chưa hỏi được server. */
  async recover(): Promise<{ order?: OrderView; showtimeId?: string }> {
    this.found = undefined;
    const order = await this.init('', () => undefined);
    if (order) return { order };
    const saved = this.unsettled();
    return saved ? { showtimeId: saved.showtimeId } : {};
  }

  /** Sang khách khác: thôi nhớ đơn vừa thu. Bản lưu chưa hỏi được server thì vẫn giữ. */
  dismiss(): void {
    store.forget(this.sold);
    this.sold = undefined;
    this.recoveredSig.set(null);
  }

  /** Bấm một ghế hoặc kéo một vùng: một lời gọi cho cả vùng. */
  select(seats: CartSeat[]): Promise<void> {
    const s = this.session();
    const mine = s.mine();
    const fresh = seats.filter((x) => !mine.has(x.id));
    if (!s.showtimeId || this.locked() || !fresh.length) return Promise.resolve();
    this.dismiss();
    return this.run(s, true, fresh.map((x) => x.id), (op) => this.take(s, op, fresh));
  }

  unselect(id: string): Promise<void> {
    const s = this.session();
    if (this.locked() || !s.mine().has(id)) return Promise.resolve();
    return this.run(s, false, [id], () => this.giveBack(s, id));
  }

  /** Bỏ hết ghế, nhả lượt giữ, thôi nhớ đơn vừa thu. */
  clear(): Promise<void> {
    const s = this.session();
    if (this.locked()) return Promise.resolve();
    this.dismiss();
    if (s.holdId || s.ops().length) return this.drop(s);
    s.expired.set(false);
    return Promise.resolve();
  }

  /** Đổi suất hoặc rời trang: nhả ghế, không chờ. Đơn vừa thu vẫn nhớ, đổi suất thì gọi thêm `dismiss`. */
  leave(): void {
    const s = this.session();
    if (s.showtimeId && !this.locked()) void this.drop(s);
  }

  /** Đơn mới. */
  restart(): void {
    void this.clear();
  }

  /** Thu tiền. null khi chưa bán được: xem `unsure`, `expired`, `salesClosed` hoặc toast. */
  async confirm(method: CounterMethod): Promise<OrderView | null> {
    const s = this.session();
    const seen = s.mine();
    if (s.confirming() || !seen.size) return null;
    s.confirming.set(true);
    try {
      return await this.enqueue(s, () => this.sell(s, method, seen));
    } finally {
      s.confirming.set(false);
      // HoldTimer chỉ báo hết giờ một lần, mà expire() bị bỏ qua khi đang thu tiền.
      if (!s.unsure() && (s.expiresAt() ?? Infinity) <= Date.now()) s.expired.set(true);
    }
  }

  /** Đồng hồ về 0. Đang thu tiền thì chỉ server biết đơn đã tạo chưa. */
  expire(): void {
    if (!this.locked()) this.session().expired.set(true);
  }

  /** Realtime đã báo các ghế này: thôi giữ trong `taken` để lúc ghế trống lại hiện đúng. */
  forgetTaken(ids: Iterable<string>): void {
    const next = new Set(this.takenSig());
    for (const id of ids) next.delete(id);
    if (next.size !== this.takenSig().size) this.takenSig.set(next);
  }

  private open(showtimeId: string, resync: () => void): Session {
    const s = new Session(showtimeId, resync);
    this.session.set(s);
    return s;
  }

  private current(s: Session): boolean {
    return s === this.session() && !this.gone;
  }

  /** Mọi lời gọi chạy lần lượt, kể cả của giỏ cũ. */
  private enqueue<T>(s: Session, job: () => Promise<T>): Promise<T> {
    s.jobs.update((n) => n + 1);
    const run = this.queue.then(job).finally(() => s.jobs.update((n) => n - 1));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private run(s: Session, on: boolean, ids: string[], job: (op: Op) => Promise<void>): Promise<void> {
    const op: Op = { on, ids: signal(ids) };
    s.ops.update((all) => [...all, op]);
    return this.enqueue(s, async () => {
      try {
        if (this.current(s)) await job(op);
      } catch (e) {
        this.fail(s, toApiError(e));
      } finally {
        s.ops.update((all) => all.filter((x) => x !== op));
      }
    });
  }

  private async take(s: Session, op: Op, seats: CartSeat[]): Promise<void> {
    if (!s.holdId) {
      const order = await this.restore(s);
      if (order) this.recoveredSig.set(order);
      // Vừa tìm lại được đơn sau lúc bấm ghế: màn hình đang hiện đơn đó, không giữ ghế ngầm phía sau.
      if (this.sold) return;
    }
    await this.refresh(s);
    let asked = false;
    let retried = false;
    while (this.current(s)) {
      const want = seats.filter((x) => op.ids().includes(x.id) && s.mine().has(x.id) && !s.held().has(x.id));
      if (!want.length) return;
      const ids = want.map((x) => x.id);
      const adding = s.real;
      try {
        if (adding) return this.adopt(s, await this.send(s, this.api.addSeats(s.holdId!, ids)));
        // Gọi lại cùng mã thì server trả ghế của lần đầu: vòng sau xin thêm ghế còn thiếu.
        this.adopt(s, await this.send(s, this.api.createHold(s.showtimeId, ids, this.mint(s))));
      } catch (e) {
        const err = toApiError(e);
        if (!adding && rejected(err)) this.empty(s);
        if (!this.current(s)) throw err;
        if (!adding && !rejected(err) && !asked) {
          asked = true;
          await this.refresh(s);
          continue;
        }
        if (err.code !== 'SEAT_UNAVAILABLE') throw err;
        const lost = this.lost(s, err, want);
        // Ghế vừa mất thì gửi lại phần còn lại đúng một lần.
        if (!lost.length || retried) return;
        retried = true;
        op.ids.update((all) => all.filter((id) => !lost.includes(id)));
      }
    }
  }

  /** Mã của lượt giữ sắp tạo, lưu trước khi gửi: mất phản hồi hay tải lại trang vẫn hỏi lại được. */
  private mint(s: Session): string {
    if (!s.holdId) {
      s.holdId = crypto.randomUUID();
      store.save({ showtimeId: s.showtimeId, holdId: s.holdId });
    }
    return s.holdId;
  }

  /** Báo ghế vừa mất. Trả mã các ghế đó; rỗng khi server không nói rõ ghế nào. */
  private lost(s: Session, e: ApiError, want: CartSeat[]): string[] {
    const raw = e.details['seatIds'];
    const named = Array.isArray(raw) ? want.filter((x) => raw.includes(x.id)) : [];
    const gone = named.length || want.length > 1 ? named : want;
    const ids = gone.map((x) => x.id);
    this.takenSig.update((t) => new Set([...t, ...ids]));
    this.shakeSig.set({ id: (gone[0] ?? want[0]).id, key: ++this.shakes });
    this.toast('warning', gone.length ? `Ghế ${gone.map((x) => x.label).join(', ')} vừa có người khác chọn` : e.message);
    s.resync();
    return ids;
  }

  private async giveBack(s: Session, id: string): Promise<void> {
    await this.refresh(s);
    // Đã chọn lại trong lúc chờ thì thôi.
    if (!s.holdId || !s.held().has(id) || s.mine().has(id)) return;
    if (s.held().size > 1) return this.adopt(s, await this.send(s, this.api.removeSeat(s.holdId, id)));
    await this.send(s, this.api.releaseHold(s.holdId));
    this.empty(s);
  }

  private async sell(s: Session, method: CounterMethod, seen: ReadonlySet<string>): Promise<OrderView | null> {
    try {
      await this.refresh(s);
    } catch (e) {
      this.fail(s, toApiError(e));
      return null;
    }
    const held = s.held();
    if (!this.current(s) || !s.holdId || !held.size) return null;
    // Thu ngân thu theo số ghế đã thấy lúc bấm: giỏ khác đi thì để họ xem lại.
    if (held.size !== seen.size || [...held].some((id) => !seen.has(id))) {
      if (!s.expired()) this.toast('warning', CHANGED);
      return null;
    }
    try {
      const order = await firstValueFrom(this.api.confirm(s.holdId, method));
      // Trang đã đóng thì giữ bản lưu để lần sau vào còn thấy đơn.
      if (this.current(s)) {
        this.sold = s.holdId;
        this.open(s.showtimeId, s.resync);
      }
      return order;
    } catch (e) {
      const err = toApiError(e);
      if (!s.unsure() || !MAYBE_CANCELLED.includes(err.code) || !(await this.cancelledSale(s, s.holdId))) this.notSold(s, err);
      return null;
    }
  }

  /** Lần gửi trước mất phản hồi có thể đã thành đơn rồi bị hủy. false: chắc là chưa thành đơn. Không hỏi được thì vẫn là chưa rõ. */
  private async cancelledSale(s: Session, holdId: string): Promise<boolean> {
    try {
      const { orderId } = await firstValueFrom(this.api.getHold(holdId));
      if (!orderId) return false;
      const order = await firstValueFrom(this.api.order(orderId));
      if (order.status === 'PAID') return true;
      s.unsure.set(false);
      store.forget(holdId);
      if (!this.current(s)) return true;
      this.sayCancelled(order);
      this.open(s.showtimeId, s.resync);
    } catch {
      // còn unsure, bấm lại sẽ hỏi lại
    }
    return true;
  }

  private sayCancelled(o: OrderView): void {
    this.toast('warning', `Đơn ${o.code} đã bị hủy, vé không còn hiệu lực. Bạn xem ở Đơn hàng trước khi trả hay thu thêm tiền nhé.`, 10_000);
  }

  private notSold(s: Session, e: ApiError): void {
    // Đang chưa rõ mà bị 401, 403…: lời từ chối này không cho biết lần gửi trước đã thành đơn chưa.
    const known = rejected(e) && (!s.unsure() || NOT_SOLD.includes(e.code));
    s.unsure.set(!known);
    if (rejected(e)) this.fail(s, e);
    if (known && e.code === 'SEAT_UNAVAILABLE' && this.current(s)) void this.drop(s);
  }

  /** Bản lưu, trừ khi là đơn đang hiện. */
  private unsettled(): Saved | null {
    const saved = store.read();
    return saved?.holdId === this.sold ? null : saved;
  }

  /** Lượt giữ đã lưu: còn hạn thì nhận lại, đã thu tiền thì trả đơn. Lỗi mạng thì ném ra và giữ bản lưu. */
  private async restore(s: Session): Promise<OrderView | null> {
    if (!this.current(s)) return null;
    const saved = this.unsettled();
    try {
      const order = saved && (await this.ask(s, saved));
      if (this.current(s)) this.pendingSig.set(false);
      return order;
    } catch (e) {
      if (this.current(s)) this.pendingSig.set(true);
      throw e;
    }
  }

  private async ask(s: Session, saved: Saved): Promise<OrderView | null> {
    try {
      const r = this.found?.holdId === saved.holdId ? this.found : await firstValueFrom(this.api.getHold(saved.holdId));
      this.found = undefined;
      if (r.status === 'ACTIVE' && saved.showtimeId === s.showtimeId) {
        this.adopt(s, r);
        return null;
      }
      const order = r.status === 'CONVERTED' && r.orderId ? await firstValueFrom(this.api.order(r.orderId)) : null;
      // Đã đổi suất trong lúc chờ: để giỏ sau tự đọc lại bản lưu.
      if (!this.current(s)) return null;
      if (order?.status === 'PAID') {
        this.sold = saved.holdId;
        return order;
      }
      if (order) this.sayCancelled(order);
      if (r.status === 'ACTIVE' && !s.showtimeId) {
        this.found = r;
        return null;
      }
      store.forget(saved.holdId);
      if (r.status === 'ACTIVE') await this.release(saved.holdId);
      return null;
    } catch (e) {
      const err = toApiError(e);
      if (err.status !== 403 && err.status !== 404) throw err;
      store.forget(saved.holdId);
      return null;
    }
  }

  /** Lời gọi trước không rõ kết quả thì đọc lại ghế server đang giữ rồi mới làm tiếp. */
  private async refresh(s: Session): Promise<void> {
    if (!s.doubt || !s.holdId) return;
    let r: HoldResult;
    try {
      r = await firstValueFrom(this.api.getHold(s.holdId));
    } catch (e) {
      const err = toApiError(e);
      if (s.real || (err.status !== 403 && err.status !== 404)) throw err;
      // 404: server chưa nhận, dùng tiếp mã này. 403: mã của người khác.
      if (err.status === 404) s.doubt = false;
      else this.empty(s);
      return;
    }
    if (r.status === 'ACTIVE') this.adopt(s, r);
    // Lượt giữ thật đã hết hạn thì để nguyên: lời gọi kế tiếp sẽ nhận HOLD_EXPIRED.
    else if (!s.real || r.status === 'RELEASED') this.empty(s);
  }

  private async send<T>(s: Session, call: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(call);
    } catch (e) {
      const err = toApiError(e);
      if (!rejected(err)) s.doubt = true;
      throw err;
    }
  }

  private adopt(s: Session, r: HoldResult): void {
    s.doubt = false;
    s.held.set(new Set(r.seatIds));
    if (s.real) return;
    s.holdId = r.holdId;
    s.expiresAt.set(this.clock.toClientMs(r.expiresAt));
    store.save({ showtimeId: s.showtimeId, holdId: r.holdId });
  }

  private empty(s: Session): void {
    store.forget(s.holdId);
    s.holdId = undefined;
    s.doubt = false;
    s.held.set(new Set());
    s.expiresAt.set(undefined);
  }

  private drop(old: Session): Promise<void> {
    store.forget(old.holdId);
    const s = this.open(old.showtimeId, old.resync);
    return this.enqueue(s, async () => {
      // Lượt giữ có thể vừa về trong lúc chờ.
      if (!old.holdId) return;
      store.forget(old.holdId);
      await this.release(old.holdId);
    });
  }

  /** Lỗi thì thôi: hết hạn server tự nhả. */
  private async release(holdId: string): Promise<void> {
    await firstValueFrom(this.api.releaseHold(holdId)).catch(() => undefined);
  }

  private fail(s: Session, e: ApiError): void {
    if (!this.current(s)) return;
    if (e.code === 'HOLD_EXPIRED' || e.code === 'HOLD_NOT_FOUND') return s.expired.set(true);
    if (e.code === 'SALES_CLOSED') this.salesClosedSig.set(true);
    this.toast(e.code === 'MAX_SEATS_EXCEEDED' ? 'warning' : 'danger', e.message);
  }

  private toast(tone: Tone, message: string, duration?: number): void {
    this.toasts.show({ tone, message, duration });
  }
}

interface Saved {
  showtimeId: string;
  holdId: string;
}

const KEY = 'cb-pos-hold';

/** Lượt giữ của tab này. Trình duyệt chặn storage thì chỉ mất khả năng khôi phục sau khi tải lại. */
const store = {
  read(): Saved | null {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
      return typeof v?.showtimeId === 'string' && typeof v.holdId === 'string' ? { showtimeId: v.showtimeId, holdId: v.holdId } : null;
    } catch {
      return null;
    }
  },
  save(v: Saved): void {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // không lưu được
    }
  },
  /** Chỉ xoá khi bản lưu đúng là lượt giữ này. */
  forget(holdId: string | undefined): void {
    if (!holdId || store.read()?.holdId !== holdId) return;
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // không xoá được
    }
  },
};
