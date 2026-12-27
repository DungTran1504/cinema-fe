import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Availability, BookingApi, CounterMethod, createLoader, LoadState, OrderView, SeatMapSnapshot, ServerClock } from '@cinema/api-client';
import { SeatFeed, SeatsLive, SeatSocket } from '@cinema/realtime';
import {
  HoldTimerComponent,
  liveFromSnapshot,
  roomFromSnapshot,
  SEAT_TYPES,
  SeatData,
  SeatLegendComponent,
  SeatMapComponent,
  seatState,
  shownConnection,
  toSeatType,
} from '@cinema/seat-map';
import { pollWhileVisible, SessionStore } from '@cinema/staff';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  ButtonComponent,
  CinemaLogoComponent,
  DialogComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FieldSuffixDirective,
  formatDayLabel,
  formatLabel,
  formatTime,
  formatVND,
  IconDirective,
  initials,
  OccupancyBarComponent,
  SkeletonComponent,
  TicketPrintComponent,
  ToastService,
  VndPipe,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { CHECKERS, hasRole, MANAGERS, roleName } from '../../core/staff.guard';
import { DayShow, DayShowsLoader } from '../../shared/day-shows';
import { LockedBannerComponent } from '../../shared/locked-banner';
import { moneyText, typeMoney } from '../../shared/money';
import { printTickets } from '../../shared/print-tickets';
import { PrintService } from '../../shared/print.service';
import { savedShow } from '../../shared/saved-hold';
import { CounterCart } from './counter-cart';
import { DONE_GUARD_MS, enterAction, enterTarget } from './pos-keys';
import { changeOf, COUNTER_MAX_SEATS, PosShow, posShows, QUICK, UNSURE_TEXT, withNote } from './pos.model';

const MINUTE = 60_000;
const OCCUPANCY_MS = 15_000;
const DAY_MS = 5 * MINUTE;
/** Chưa có snapshot WebSocket thì 5 giây đầu vẫn coi là "Trực tiếp". */
const GRACE_MS = 5000;
/** Phần khung .pos-map chừa quanh sơ đồ, và chiều cao tối thiểu của sơ đồ. */
const MAP_GAP = 28;
const MAP_MIN = 320;

const NAV_KEYS = ['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
/** Bản xem trước chỉ đủ chỗ cho hai vé. */
const PREVIEW = 2;

interface Occupancy {
  sold: number;
  held: number;
  total: number;
}

interface Day {
  cinemaId: string;
  list: DayShow[];
}

/** Đơn đã thu tiền. `given` null: quẹt thẻ, hoặc đơn tìm lại sau khi tải trang. */
interface Paid {
  order: OrderView;
  method: CounterMethod;
  given: number | null;
}

/** Bán tại quầy: suất hôm nay · sơ đồ ghế trực tiếp · giỏ. */
@Component({
  selector: 'app-pos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [CounterCart, PrintService],
  host: { '(document:keydown)': 'onKey($event)', '(document:pointerdown)': 'onPointer()' },
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    CinemaLogoComponent,
    DialogComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FieldSuffixDirective,
    HoldTimerComponent,
    IconDirective,
    LockedBannerComponent,
    OccupancyBarComponent,
    SeatLegendComponent,
    SeatMapComponent,
    SkeletonComponent,
    TicketPrintComponent,
    VndPipe,
  ],
  templateUrl: './pos.page.html',
  styleUrl: './pos.page.css',
})
export class PosPage {
  /** Query ?suat=. */
  readonly suat = input<string>();

  private readonly booking = inject(BookingApi);
  private readonly clock = inject(ServerClock);
  private readonly injector = inject(Injector);
  private readonly printer = inject(PrintService);
  private readonly days = inject(DayShowsLoader);
  private readonly rap = inject(RapStore);
  private readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly socket = inject(SeatSocket);
  private readonly toast = inject(ToastService);
  protected readonly cart = inject(CounterCart);

  protected readonly maxSeats = COUNTER_MAX_SEATS;
  protected readonly tenant = this.rap.tenant;
  protected readonly cinemas = this.rap.cinemas;
  protected readonly cinema = this.rap.cinema;
  private readonly cinemaId = computed(() => this.cinema()?.id);

  private readonly user = this.session.user;
  protected readonly userName = computed(() => this.user()?.name ?? '');
  protected readonly avatar = computed(() => initials(this.userName()));
  protected readonly roleName = computed(() => roleName(this.user()?.roles ?? []));
  protected readonly canManage = computed(() => hasRole(this.user()?.roles, MANAGERS));
  protected readonly canCheck = computed(() => hasRole(this.user()?.roles, CHECKERS));
  protected readonly loggingOut = signal(false);

  /** Giờ server, chẵn phút. */
  private readonly now = signal(this.minute());
  protected readonly clockText = computed(() => {
    const d = new Date(this.now());
    return `${formatTime(d)} · ${formatDayLabel(d).full}`;
  });

  // Suất hôm nay
  private readonly dayL = createLoader<Day>();
  /** Tải lại định kỳ hoặc lỗi thì vẫn hiện danh sách cũ. */
  private readonly day = linkedSignal<LoadState<Day>, Day | undefined>({
    source: () => this.dayL.state(),
    computation: (s, prev) => (s.status === 'ready' ? s.value : prev?.value),
  });
  private readonly list = computed<DayShow[] | undefined>(() => {
    const id = this.cinemaId();
    if (!id) return [];
    const d = this.day();
    return d?.cinemaId === id ? d.list : undefined;
  });
  private readonly onSale = computed(() => {
    const list = this.list();
    return list && posShows(list, this.now(), '');
  });
  /** Đang tìm lại khách dở từ lần mở trang trước: chưa mở suất nào. */
  private readonly recovering = signal(true);
  /** Suất của lượt giữ vừa tìm lại được. */
  private reopen?: string;
  protected readonly listState = computed(() => {
    if (this.recovering()) return { kind: 'loading' as const };
    if (this.list()) return { kind: 'ready' as const };
    const s = this.dayL.state();
    return s.status === 'error' ? { kind: 'error' as const, offline: s.error.code === 'NETWORK' } : { kind: 'loading' as const };
  });

  /** Suất đang mở. */
  protected readonly show = signal<DayShow | undefined>(undefined);
  private readonly showId = computed(() => this.show()?.id);
  private readonly paid = signal<Paid | null>(null);
  /** Còn việc dở ở suất đang mở: không tự chuyển suất dù suất đã đóng bán. */
  private readonly keep = computed(() => this.cart.mine().size > 0 || this.cart.locked() || this.cart.pending() || !!this.cart.recovered() || !!this.paid());

  protected readonly query = signal('');
  private readonly shows = computed(() => {
    const list = this.list() ?? [];
    const cur = this.show();
    if (!cur || !this.keep()) return posShows(list, this.now(), this.query());
    const kept = { ...cur, closeMs: Infinity };
    const all = list.some((s) => s.id === cur.id) ? list.map((s) => (s.id === cur.id ? kept : s)) : [...list, kept].sort((a, b) => a.startMs - b.startMs);
    return posShows(all, this.now(), this.query());
  });
  private readonly occupancy = signal<ReadonlyMap<string, Occupancy>>(new Map());
  protected readonly rows = computed(() => {
    const [id, live, occ] = [this.showId(), this.live(), this.occupancy()];
    return this.shows().map((s) => ({ ...s, on: s.id === id, occ: (s.id === id && live) || occ.get(s.id) }));
  });

  // Sơ đồ
  private readonly seatsL = createLoader<SeatMapSnapshot>();
  private readonly feed = signal<SeatFeed | undefined>(undefined);
  private readonly graceOver = signal(false);
  private graceTimer?: ReturnType<typeof setTimeout>;
  /** Nối lại: đã từng trực tiếp rồi rớt. */
  private wasLive = false;
  private dropped = false;
  private readonly mapBox = viewChild.required<ElementRef<HTMLElement>>('mapBox');
  protected readonly mapHeight = signal(MAP_MIN);

  private readonly rest = computed(() => {
    const s = this.seatsL.state();
    return s.status === 'ready' ? s.value : undefined;
  });
  private readonly snap = computed(() => (this.show() ? (this.feed()?.snapshot() ?? this.rest()) : undefined));
  protected readonly room = computed(() => {
    const s = this.snap();
    return s && roomFromSnapshot(s);
  });
  private readonly base = computed<SeatsLive>(() => {
    const f = this.feed();
    if (f?.snapshot()) return f.seats();
    const r = this.rest();
    return r ? liveFromSnapshot(r) : {};
  });
  protected readonly state = computed(() => seatState(this.base(), this.cart.mine(), this.cart.taken()));
  protected readonly connection = computed(() => {
    const f = this.feed();
    return f ? shownConnection(f.connection(), !!f.snapshot(), this.graceOver()) : 'live';
  });
  protected readonly seatsError = computed(() => {
    const s = this.seatsL.state();
    return s.status === 'error' ? { offline: s.error.code === 'NETWORK' } : undefined;
  });
  /** Đếm như availability của server: ghế trong giỏ là đang giữ, bỏ ghế không bán. */
  protected readonly live = computed(() => {
    if (!this.snap()) return undefined;
    const count = { available: 0, mine: 0, held: 0, sold: 0, blocked: 0 };
    for (const s of Object.values(this.state())) count[typeof s === 'string' ? s : s.status]++;
    const [free, held, sold] = [count.available, count.held + count.mine, count.sold];
    return { free, held, sold, total: free + held + sold };
  });
  protected readonly showMeta = computed(() => {
    const s = this.show();
    return s ? withNote(`${s.room} · ${s.time} – ${s.endTime} · ${formatLabel(s.format, s.language, ' ')}`, s, this.now()) : '';
  });

  // Giỏ
  protected readonly lines = computed(() => {
    const mine = this.cart.mine();
    return (this.snap()?.seats ?? [])
      .filter((s) => mine.has(s.seatId))
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .map((s) => ({ id: s.seatId, label: s.label, type: SEAT_TYPES[toSeatType(s.type)], price: s.price }));
  });
  protected readonly total = computed(() => this.lines().reduce((n, l) => n + l.price, 0));
  protected readonly countText = computed(() => {
    const n = this.cart.unsure() ? this.cart.mine().size : this.lines().length;
    return n ? `${n} ghế đã chọn` : 'Chưa có ghế';
  });

  // Trả tiền
  protected readonly quick = QUICK.map((value) => ({ value, label: formatVND(value, { unit: false }) }));
  protected readonly unsureText = UNSURE_TEXT;
  protected readonly method = signal<CounterMethod>('CASH');
  protected readonly given = signal<number | null>(null);
  protected readonly givenText = computed(() => moneyText(this.given()));
  protected readonly change = computed(() => changeOf(this.given(), this.total()));
  protected readonly payable = computed(
    () => !this.cart.confirming() && (this.cart.unsure() || (!!this.lines().length && (this.method() === 'CARD' || this.change().ok))),
  );

  // Đã thanh toán
  /** Lần in của đơn đang hiện. */
  protected readonly printed = signal<'sent' | 'failed' | 'none'>('none');
  protected readonly done = computed(() => {
    const p = this.paid();
    if (!p) return undefined;
    const { order, method, given } = p;
    const card = method === 'CARD';
    return {
      order,
      title: `Đã thanh toán · ${card ? 'Thẻ tại quầy' : 'Tiền mặt'}`,
      label: given !== null ? 'Tiền thối cho khách' : card ? 'Đã thu bằng thẻ' : 'Đã thanh toán',
      amount: given !== null ? changeOf(given, order.amount).amount : order.amount,
      sub:
        given !== null
          ? `Khách đưa ${formatVND(given)} · Tổng ${formatVND(order.amount)}`
          : `${order.seats.length} ghế · ${order.seats.map((s) => s.label).join(', ')}`,
      preview: this.ticketsOf(order).slice(0, PREVIEW),
    };
  });
  private doneAt = 0;
  private gone = false;

  // Phím tắt
  private readonly searchBox = viewChild.required<ElementRef<HTMLInputElement>>('q');
  private readonly moneyBox = viewChild<ElementRef<HTMLInputElement>>('money');
  private byKeyboard = false;
  private readonly dialog = computed(() => this.cart.expired() || this.session.state() === 'expired');

  /** Số lần tự ghi địa chỉ chưa xong. */
  private writing = 0;
  private asked = 0;
  private shown = 0;

  constructor() {
    const stops = [pollWhileVisible(() => void this.loadOccupancy(), OCCUPANCY_MS), pollWhileVisible(() => this.loadDay(), DAY_MS)];
    const tick = setInterval(() => this.now.set(this.minute()), 1000);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      stops.forEach((stop) => stop());
      clearInterval(tick);
      this.closeFeed();
      // Hết phiên, hoặc sang Đơn hàng tra cứu giữa chừng, thì giữ bản lưu để quay lại còn thấy ghế.
      if (this.session.state() === 'in' && !/^\/don-hang\b/.test(this.router.url)) this.cart.leave();
    });

    effect(() => {
      if (this.cinemaId()) untracked(() => this.loadDay());
    });
    effect(() => {
      const open = this.onSale();
      const keep = this.keep();
      if (open && !this.recovering()) untracked(() => this.follow(open, keep));
    });
    // Không chờ mở được suất: hết suất bán vẫn phải thấy đơn đã thu. Mất mạng thì mỗi phút hỏi lại.
    effect(() => {
      this.now();
      untracked(() => {
        const show = this.show();
        if (!show) void this.recover();
        else if (this.cart.pending() && !this.cart.busy()) this.openCart(show);
      });
    });
    const ids = computed(() => this.onSale()?.map((s) => s.id).join() ?? '');
    effect(() => {
      if (ids()) untracked(() => void this.loadOccupancy());
    });
    effect(() => {
      const id = this.suat();
      untracked(() => this.onAddress(id));
    });
    // Suất bị hủy hoặc đóng bán sớm hơn đồng hồ của trang.
    const closed = computed(() => this.cart.salesClosed() || (this.snap()?.salesStatus ?? 'ON_SALE') !== 'ON_SALE');
    effect(() => {
      if (closed()) untracked(() => this.loadDay());
    });
    effect(() => {
      const order = this.cart.recovered();
      if (order) untracked(() => this.finish(order, null));
    });
    // Chưa rõ kết quả: hiện đúng cách trả và số tiền của lần đã gửi, kể cả sau khi rời trang.
    effect(() => {
      const p = this.cart.payment();
      if (!p) return;
      this.method.set(p.method);
      this.given.set(p.given);
    });
    // Tab khác đăng nhập người khác thì phiên của tab này đổi theo.
    let cashier = this.user()?.id;
    effect(() => {
      const id = this.user()?.id;
      if (!id || id === cashier) return;
      cashier = id;
      untracked(() => this.handOver());
    });
    // Ghế 409: realtime đã báo không còn trống thì thôi giữ trong taken, lần về AVAILABLE sau hiện đúng.
    effect(() => {
      const base = this.base();
      const seen = [...this.cart.taken()].filter((id) => base[id] && base[id].status !== 'AVAILABLE');
      if (seen.length) untracked(() => this.cart.forgetTaken(seen));
    });
    effect(() => {
      const live = !!this.feed()?.snapshot() && this.connection() === 'live';
      untracked(() => {
        if (!live) {
          this.dropped ||= this.wasLive;
          return;
        }
        if (this.dropped) this.toast.show({ tone: 'success', message: 'Đã cập nhật sơ đồ ghế' });
        this.wasLive = true;
        this.dropped = false;
      });
    });
    effect((onCleanup) => {
      const ro = new ResizeObserver(([e]) => this.mapHeight.set(Math.max(MAP_MIN, Math.floor(e.contentRect.height) - MAP_GAP)));
      ro.observe(this.mapBox().nativeElement);
      onCleanup(() => ro.disconnect());
    });
  }

  protected pickShow(s: PosShow): void {
    if (s.id !== this.showId() && !this.recovering() && !this.blocked()) this.switchTo(s);
  }

  protected pickCinema(sel: HTMLSelectElement): void {
    const cur = this.cinemaId() ?? '';
    if (sel.value === cur) return;
    if (this.blocked()) {
      sel.value = cur;
      return;
    }
    this.switchTo(undefined);
    this.rap.selectCinema(sel.value);
  }

  protected async logout(): Promise<void> {
    if (this.blocked()) return;
    this.loggingOut.set(true);
    // Nhả ghế trước: đăng xuất rồi thì không còn token để gọi.
    await this.cart.clear();
    void this.session.logout();
    await this.router.navigateByUrl('/dang-nhap');
  }

  protected onToggle(e: { seat: SeatData; on: boolean }): void {
    if (e.on) this.onSelect([e.seat]);
    else void this.cart.unselect(e.seat.id);
  }

  protected onSelect(seats: SeatData[]): void {
    this.paid.set(null);
    void this.cart.select(seats.map((s) => ({ id: s.id, label: s.label })));
  }

  /** Bỏ hết ghế: khách khác tới lượt nên bỏ luôn số tiền đã gõ. */
  protected clearCart(): void {
    if (this.cart.locked()) return;
    this.resetPay();
    void this.cart.clear();
  }

  protected onLimit(): void {
    this.toast.show({ tone: 'warning', message: `Bạn chỉ chọn được tối đa ${COUNTER_MAX_SEATS} ghế mỗi lượt` });
  }

  protected loadDay(): void {
    const cinemaId = this.cinemaId();
    if (cinemaId) void this.dayL.run(async () => ({ cinemaId, list: await this.days.load(cinemaId, this.serverNow()) }));
  }

  protected loadSeats(): void {
    const id = this.showId();
    if (id) void this.seatsL.run(() => firstValueFrom(this.booking.seats(id)));
  }

  protected typeGiven(el: HTMLInputElement): void {
    this.given.set(typeMoney(el));
  }

  protected async confirm(): Promise<void> {
    if (!this.payable()) return;
    const given = this.given();
    const order = await this.cart.confirm(this.method(), given, this.show());
    // Rời trang rồi thì thôi: bản lưu còn đó, lần sau vào vẫn thấy đơn.
    if (!order || this.gone) return;
    this.finish(order, given);
    this.printed.set('sent');
    await this.painted();
    if (!this.gone) await this.print(order);
  }

  protected newOrder(): void {
    if (this.sinceDone() < DONE_GUARD_MS) return;
    this.paid.set(null);
    this.cart.restart();
  }

  protected async print(order: OrderView): Promise<void> {
    this.printed.set('sent');
    try {
      await this.printer.print(this.ticketsOf(order));
    } catch {
      this.printed.set('failed');
    }
    // Hộp thoại in vừa đóng: cú Enter thừa cũng không được mở đơn mới.
    this.doneAt = Date.now();
  }

  /** Không viết thẳng `byKeyboard = false` ở host: biểu thức trả false thì Angular chặn luôn pointerdown, bấm chuột hết focus. */
  protected onPointer(): void {
    this.byKeyboard = false;
  }

  protected onKey(e: KeyboardEvent): void {
    // Bộ gõ đang soạn chữ; Safari báo Enter chốt chữ bằng mã 229.
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey) return;
    if (NAV_KEYS.includes(e.key)) this.byKeyboard = true;
    else if (e.key === 'Enter') this.onEnter(e);
    else if (this.dialog() || e.repeat) return;
    else if (e.key === 'F2') this.onF2(e);
    else if (e.key === 'Escape') this.onEscape(e);
  }

  private onEnter(e: KeyboardEvent): void {
    const action = enterAction({
      repeat: e.repeat,
      dialog: this.dialog(),
      view: this.paid() ? 'done' : 'selling',
      sinceDoneMs: this.sinceDone(),
      target: enterTarget(e.target, this.moneyBox()?.nativeElement, this.searchBox().nativeElement),
      byKeyboard: this.byKeyboard,
      hasQuery: !!this.query().trim(),
      payable: this.payable(),
    });
    if (action !== 'native') e.preventDefault();
    const first = this.rows().at(0);
    if (action === 'confirm') void this.confirm();
    else if (action === 'newOrder') this.newOrder();
    else if (action === 'pickFirst' && first) this.pickShow(first);
  }

  private onF2(e: KeyboardEvent): void {
    e.preventDefault();
    const box = this.searchBox().nativeElement;
    box.focus();
    box.select();
  }

  private onEscape(e: KeyboardEvent): void {
    if (this.paid() || this.cart.unsure()) return;
    // Esc này chỉ để đóng chú giải phân loại tuổi.
    if (e.target instanceof Element && e.target.closest('[data-open]')) return;
    if (this.query()) this.query.set('');
    else this.clearCart();
  }

  private sinceDone(): number {
    return Date.now() - this.doneAt;
  }

  private finish(order: OrderView, given: number | null): void {
    const method = order.paymentMethod === 'CARD' ? 'CARD' : 'CASH';
    this.paid.set({ order, method, given: method === 'CASH' ? given : null });
    this.printed.set('none');
    this.doneAt = Date.now();
    this.resetPay();
  }

  private resetPay(): void {
    this.method.set('CASH');
    this.given.set(null);
  }

  private ticketsOf(o: OrderView) {
    const address = this.cinemas().find((c) => c.id === o.cinemaId)?.address ?? null;
    return printTickets(o, { tenant: this.tenant()?.name ?? '', address, printedAt: new Date(this.serverNow()) });
  }

  /** Hộp thoại in chặn luồng chính mà afterNextRender chạy trước lúc trình duyệt vẽ: chờ qua một khung hình. */
  private painted(): Promise<void> {
    return new Promise((done) => afterNextRender(() => requestAnimationFrame(() => setTimeout(done)), { injector: this.injector }));
  }

  private serverNow(): number {
    return Date.now() + this.clock.offsetMs;
  }

  private minute(): number {
    return Math.floor(this.serverNow() / MINUTE) * MINUTE;
  }

  /** Đang thu tiền hoặc chưa rõ kết quả thì không rời suất được. */
  private blocked(): boolean {
    if (!this.cart.locked()) return false;
    this.toast.show({ tone: 'warning', message: this.cart.unsure() ? UNSURE_TEXT : 'Đang thu tiền, bạn chờ một chút nhé.' });
    return true;
  }

  private async recover(): Promise<void> {
    // Chưa rõ đã thu tiền: mở lại ngay đúng suất đó, không chờ server hay danh sách suất.
    const unsure = this.cart.unsureShow();
    if (unsure) {
      this.recovering.set(false);
      this.backToCinema(unsure.cinemaId);
      return this.open(unsure);
    }
    const r = await this.cart.recover();
    if (this.gone) return;
    if (r.order) this.finish(r.order, null);
    this.reopen = r.showtimeId;
    this.recovering.set(false);
  }

  private backToCinema(id: string): void {
    const cinema = this.cinemas().find((c) => c.id === id);
    if (!cinema || id === this.cinemaId()) return;
    this.rap.selectCinema(id);
    this.toast.show({ tone: 'info', message: `Đã mở lại ${cinema.name} vì đơn đang chưa rõ thuộc cụm này.`, duration: 8000 });
  }

  /** Người khác vừa đăng nhập: màn mở lại từ đầu, không còn giỏ và đơn của người trước. */
  private handOver(): void {
    this.paid.set(null);
    this.cart.reset();
    this.closeFeed();
    this.show.set(undefined);
    this.resetPay();
    this.recovering.set(true);
    this.rap.load().catch(() => undefined);
    void this.recover();
  }

  /** Thu ngân đổi suất hoặc đổi cụm: sang khách khác. */
  private switchTo(show: DayShow | undefined): void {
    this.paid.set(null);
    this.cart.dismiss();
    this.open(show);
  }

  /** Mở một suất với giỏ mới, đơn đang hiện vẫn để nguyên; undefined: không còn suất nào hoặc đang đổi cụm. */
  private open(show: DayShow | undefined): void {
    this.cart.leave();
    this.closeFeed();
    this.reopen = undefined;
    this.resetPay();
    this.show.set(show);
    savedShow.save(this.user()?.id, show?.id);
    if (!show) return;
    const feed = this.socket.watch(show.id);
    this.feed.set(feed);
    this.graceTimer = setTimeout(() => this.graceOver.set(true), GRACE_MS);
    this.openCart(show);
    this.loadSeats();
    void this.writeAddress();
  }

  private openCart(show: DayShow): void {
    void this.cart.init(show.id, () => this.feed()?.resync()).then((order) => order && this.finish(order, null));
  }

  private closeFeed(): void {
    clearTimeout(this.graceTimer);
    this.feed()?.close();
    this.feed.set(undefined);
    this.graceOver.set(false);
    this.wasLive = this.dropped = false;
  }

  /** Danh sách hoặc giờ vừa đổi: suất đang mở hết bán mà không còn việc dở thì sang suất khác. */
  private follow(open: PosShow[], keep: boolean): void {
    const cur = this.show();
    const fresh = this.list()?.find((s) => s.id === cur?.id);
    if (fresh) this.show.set(fresh);
    if (cur && (keep || open.some((s) => s.id === cur.id))) return;
    if (cur) this.toast.show({ tone: 'info', message: `Suất ${cur.time} đã ngừng bán` });
    // Còn giữ ghế thì mở lại đúng suất đó dù vừa đóng bán: server vẫn cho thu.
    const held = cur ? undefined : this.list()?.find((s) => s.id === this.reopen);
    const onSale = (id: string | undefined) => (cur ? undefined : open.find((s) => s.id === id));
    const next = held ?? onSale(this.suat()) ?? onSale(savedShow.read(this.user()?.id)) ?? open.find((s) => s.soon) ?? open.at(0);
    if (cur || next) this.open(next);
    // Cụm này không còn suất nào: quên suất đã mở, kể cả của cụm khác.
    else savedShow.save(this.user()?.id, undefined);
  }

  /** ?suat= đổi từ ngoài (Quay lại, Tiến, gõ địa chỉ). Không mở được suất đó thì trả địa chỉ về suất đang mở. */
  private onAddress(id: string | undefined): void {
    if (!this.show() || id === this.showId()) return;
    const asked = this.onSale()?.find((s) => s.id === id);
    if (asked && !this.blocked()) this.switchTo(asked);
    else void this.writeAddress();
  }

  /** Đang rời trang thì thôi, để không hủy lượt chuyển trang đó. */
  private async writeAddress(): Promise<void> {
    const suat = this.showId();
    if (!this.writing && (suat === this.suat() || this.router.currentNavigation())) return;
    this.writing++;
    try {
      await this.router.navigate([], { relativeTo: this.route, queryParams: { suat }, replaceUrl: true });
    } finally {
      this.writing--;
    }
  }

  /** Phản hồi về lộn thứ tự thì chỉ nhận cái mới nhất; lỗi thì giữ số cũ. */
  private async loadOccupancy(): Promise<void> {
    const ids = this.onSale()?.map((s) => s.id);
    if (!ids?.length) return;
    const my = ++this.asked;
    const list = await firstValueFrom(this.booking.availability(ids)).catch(() => undefined);
    if (!list || my < this.shown) return;
    this.shown = my;
    this.occupancy.set(new Map(list.map((a) => [a.showtimeId, toOccupancy(a)])));
  }
}

const toOccupancy = (a: Availability): Occupancy => ({ sold: a.sold ?? a.total - a.available, held: a.held ?? 0, total: a.total });
