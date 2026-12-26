import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OrderAdminApi, OrderPage, OrderQuery, ServerClock, ShowtimeView, StaffApi, toApiError } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  ButtonComponent,
  CellDirective,
  DataTableComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FilterChipComponent,
  FilterOption,
  formatDateKey,
  formatTime,
  formatVND,
  IconDirective,
  parseVnDateKey,
  StatusBadgeComponent,
  TableColumn,
  ToastService,
  vnDateKey,
  VndPipe,
} from '@cinema/ui';
import { firstValueFrom, map } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { hasRole, MANAGERS } from '../../core/staff.guard';
import { saveCsv } from '../../shared/csv';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { PendingRefunds } from '../../shared/pending-refunds';
import { pollWhileVisible } from '../../shared/poll';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { unsure, why } from '../../shared/unsure';
import { OrderDrawerComponent } from './order-drawer';
import { csvName, EXPORT_SIZE, exportOrders, ordersCsv, TooManyOrders } from './orders-csv';
import {
  CHANNEL_OPTIONS,
  createdText,
  DAY_OPTIONS,
  dayText,
  orderBadge,
  OrderFilter,
  PAGE_SIZE,
  parseFilter,
  phoneText,
  SEARCH_MAX,
  seatsText,
  ShowInfo,
  showLabel,
  showNote,
  showOptions,
  showsDay,
  STATUS_OPTIONS,
  toQuery,
} from './orders.model';

const POLL_MS = 30_000;
const SHOWS_MS = 5 * 60_000;
const TYPING_MS = 400;
const PICK_DAY = 'chon-ngay';

const COLUMNS: TableColumn[] = [
  { key: 'code', header: 'Mã đơn', width: '140px' },
  { key: 'customer', header: 'Khách', width: '180px' },
  { key: 'show', header: 'Suất' },
  { key: 'seats', header: 'Ghế', width: '110px' },
  { key: 'channel', header: 'Kênh', width: '120px' },
  { key: 'status', header: 'Trạng thái', width: '220px' },
  { key: 'total', header: 'Tổng', width: '110px', align: 'right' },
];

const num = (n: number) => formatVND(n, { unit: false });

type Param = keyof OrderFilter;

/** Bản đã tải, kèm chuỗi truy vấn của nó. */
interface Loaded extends OrderPage {
  key: string;
}

/** Đơn hàng của một cụm. Bộ lọc nằm hết ở địa chỉ; thu ngân chỉ thấy đơn mình bán, trừ khi tìm đúng mã hoặc số điện thoại. */
@Component({
  selector: 'app-orders-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CellDirective,
    DataTableComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FilterChipComponent,
    IconDirective,
    LiveIndicatorComponent,
    OrderDrawerComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
    VndPipe,
  ],
  templateUrl: './orders.page.html',
  styleUrl: './orders.page.css',
})
export class OrdersPage {
  private readonly api = inject(OrderAdminApi);
  private readonly staff = inject(StaffApi);
  private readonly clock = inject(ServerClock);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(SessionStore);
  private readonly pending = inject(PendingRefunds);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly cinema = inject(RapStore).cinema;
  protected readonly owner = this.session.owner;
  protected readonly manager = computed(() => hasRole(this.session.user()?.roles, MANAGERS));
  private readonly cinemaId = computed(() => this.cinema()?.id ?? '');
  private gone = false;

  protected readonly today = signal(this.serverDay());
  private readonly address = toSignal(this.route.queryParamMap.pipe(map(parseFilter)), { requireSync: true });
  /** Cụm mà trang, suất, đơn trong địa chỉ thuộc về. */
  private readonly home = signal(this.cinemaId());
  /** Vừa đổi cụm mà địa chỉ chưa kịp đổi thì coi như đã bỏ trang, suất, đơn. */
  protected readonly filter = computed<OrderFilter>(() => (this.home() === this.cinemaId() ? this.address() : { ...this.address(), trang: 1, suat: '', don: '' }));

  private readonly query = computed(() => toQuery(this.filter(), this.cinemaId(), this.today()));
  private readonly key = computed(() => (this.cinemaId() ? JSON.stringify(this.query()) : ''));
  private readonly showsKey = computed(() => `${this.cinemaId()}|${showsDay(this.filter().ngay, this.today())}`);
  private opened = '';
  private openedShows = '';

  // Đứng trước LiveData: qua 0 giờ thì nhịp hỏi ngay sau đó đã theo ngày mới.
  private readonly stopDay = pollWhileVisible(() => {
    this.today.set(this.serverDay());
    this.sync();
  }, POLL_MS);
  protected readonly live = new LiveData<Loaded>(async (key) => {
    const page = await firstValueFrom(this.api.list(JSON.parse(key) as OrderQuery));
    // Hỏi được rồi mà danh sách suất còn lỗi thì hỏi lại theo cùng nhịp.
    if (this.shows.error()) void this.shows.reload();
    return { ...page, key };
  }, POLL_MS);
  private readonly shows = new LiveData<ShowtimeView[]>((key) => {
    const [cinemaId, date] = key.split('|');
    return firstValueFrom(this.staff.showtimes({ cinemaId, date }));
  }, SHOWS_MS);

  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'đơn hàng'));

  private readonly loaded = computed(() => {
    const d = this.live.data();
    return d?.key === this.key() ? d : undefined;
  });
  /** Trang này không còn đơn nào: đang chuyển về trang cuối. */
  private readonly pastEnd = computed(() => this.loaded()?.items.length === 0 && this.filter().trang > 1);
  /** Bản của đúng trang đang mở; chưa về thì là bản trang trước của cùng bộ lọc, để chân bảng và focus không mất. */
  private readonly latest = linkedSignal<{ data?: Loaded; list: string }, { data: Loaded; list: string } | undefined>({
    source: () => ({ data: this.pastEnd() ? undefined : this.loaded(), list: JSON.stringify({ ...this.query(), page: 0 }) }),
    computation: ({ data, list }, prev) => (data ? { data, list } : prev?.value?.list === list ? prev.value : undefined),
  });
  protected readonly waiting = computed(() => this.pastEnd() || (!this.loaded() && (this.live.status() === 'loading' || !!this.live.data())));
  protected readonly data = computed(() => {
    const latest = this.latest()?.data;
    return this.waiting() || this.loaded() ? latest : undefined;
  });

  protected readonly rows = computed(() => {
    const [cinemaId, today] = [this.cinemaId(), this.today()];
    return (this.data()?.items ?? []).map((o) => {
      const counter = o.channel === 'COUNTER';
      return {
        id: o.id,
        code: o.code,
        created: createdText(o, today),
        name: counter ? '' : o.customerName,
        phone: phoneText(o.phone ?? ''),
        show: `${formatTime(new Date(o.showtime.startsAt))} ${o.showtime.movieTitle}`,
        note: showNote(o, cinemaId, today),
        // Không để "L5" và "(đôi)" rơi xuống hai dòng.
        seats: seatsText(o).replaceAll(' (', '\u00a0('),
        channel: counter ? 'counter' : 'online',
        badge: orderBadge(o),
        total: o.amount,
      };
    });
  });

  // Chip
  protected readonly dayOptions = computed<FilterOption[]>(() => {
    const { ngay } = this.filter();
    const picked = parseVnDateKey(ngay) ? [{ value: ngay, label: formatDateKey(ngay) }] : [];
    return [...DAY_OPTIONS, ...picked, { value: PICK_DAY, label: 'Chọn ngày…' }];
  });
  private readonly dayShows = computed(() => this.shows.data() ?? []);
  /** Suất đang lọc. Suất của ngày khác thì chỉ biết tên qua đơn của nó, nên phải nhớ lại. */
  private readonly show = linkedSignal<{ suat: string; found?: ShowInfo }, ShowInfo | undefined>({
    source: () => {
      const { suat } = this.filter();
      return { suat, found: this.dayShows().find((s) => s.id === suat) ?? this.loaded()?.items.find((o) => o.showtime.id === suat)?.showtime };
    },
    computation: ({ suat, found }, prev) => found ?? (prev?.source.suat === suat ? prev.value : undefined),
  });
  protected readonly showOptions = computed<FilterOption[]>(() => {
    const [{ suat }, show] = [this.filter(), this.show()];
    const list = [{ value: '', label: 'Tất cả' }, ...showOptions(this.dayShows())];
    return list.some((o) => o.value === suat) ? list : [...list, { value: suat, label: show ? showLabel(show) : 'Đã chọn' }];
  });
  protected readonly channelOptions = CHANNEL_OPTIONS;
  protected readonly statusOptions = STATUS_OPTIONS;

  protected readonly filtered = computed(() => {
    const { ngay, suat, kenh, tt } = this.filter();
    return !!(ngay || suat || kenh || tt);
  });
  /** Số đơn chờ hoàn tiền không thấy hết trong bộ lọc này; thu ngân thì luôn 0. */
  protected readonly refunds = computed(() => {
    const { ngay, suat, kenh, tt, tim } = this.filter();
    return tim || (tt === 'dang-hoan' && ngay === 'moi-ngay' && !suat && !kenh) ? 0 : this.pending.count();
  });
  protected readonly refundsQuery = { tt: 'dang-hoan', ngay: 'moi-ngay' };
  private readonly dayName = computed(() => {
    const [{ ngay, suat }, show] = [this.filter(), this.show()];
    if (!suat) return dayText(ngay);
    const at = show && new Date(show.startsAt);
    return at ? `suất ${formatTime(at)} ngày ${formatDateKey(vnDateKey(at), false)}` : 'suất đã chọn';
  });
  protected readonly caption = computed(() => (this.filter().tim ? 'Kết quả tìm đơn' : `Đơn hàng ${this.dayName()}`));
  protected readonly sub = computed(() => {
    const [name, day, { tim }, d] = [this.cinema()?.name, this.dayName(), this.filter(), this.data()];
    if (tim) return `Kết quả cho “${tim}”${d ? ` · ${num(d.total)} đơn` : ''}`;
    // "ngày 12/12 5 đơn" thì hai số dính nhau.
    const gap = /\d$/.test(day) ? ' · ' : ' ';
    return `${name} · ${day}${d ? `${gap}${num(d.total)} đơn, ${num(d.tickets)} vé` : ''}`;
  });

  // Ô tìm
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('q');
  protected readonly text = signal('');
  protected readonly searchMax = SEARCH_MAX;
  /** Chữ tìm đã đưa lên địa chỉ. */
  private sent = '';
  private typing?: ReturnType<typeof setTimeout>;

  // Ô chọn ngày
  protected readonly picking = signal(false);
  private readonly dayBox = viewChild<ElementRef<HTMLInputElement>>('day');
  private readonly dayChip = viewChild('dayChip', { read: ElementRef<HTMLElement> });

  // Xuất CSV
  private readonly exportButton = viewChild('exportButton', { read: ElementRef<HTMLElement> });
  /** Chữ trên nút khi đang xuất. */
  protected readonly exporting = signal('');

  protected readonly columns = COLUMNS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly rowKey = (r: { id: string }) => r.id;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.gone = true;
      this.stopDay();
      clearTimeout(this.typing);
    });
    effect(() => {
      this.key();
      this.showsKey();
      untracked(() => this.sync());
    });
    effect(() => {
      const id = this.cinemaId();
      if (id !== this.home()) untracked(() => void this.moveTo(id));
    });
    // Địa chỉ đổi từ ngoài (Back, Forward, link) thì ô tìm theo; do chính ô tìm đổi thì để nguyên chữ đang gõ.
    effect(() => {
      const { tim } = this.filter();
      if (tim === this.sent) return;
      this.sent = tim;
      clearTimeout(this.typing);
      this.text.set(tim);
    });
    // Đóng ngăn kéo (Esc, Back) mà nơi mở nó không còn thì focus rơi về <body>: đưa về dòng của đơn, hoặc ô tìm.
    let opened = '';
    effect(() => {
      const { don } = this.filter();
      if (opened && !don) untracked(() => this.refocus(opened));
      opened = don;
    });
    effect(() => {
      if (!this.pastEnd()) return;
      const [last, before] = [Math.ceil(this.loaded()!.total / PAGE_SIZE), this.filter().trang - 1];
      untracked(() => void this.go({ trang: pageParam(Math.max(1, Math.min(last, before))) }, true));
    });
  }

  protected pickDay(value: string): void {
    if (value !== PICK_DAY) return this.narrow({ ngay: value, suat: '' });
    this.picking.set(true);
    afterNextRender(() => this.openCalendar(), { injector: this.injector });
  }

  /** Gõ dở năm thì trình duyệt cũng báo đổi: chỉ nhận khi ngày nằm trong khoảng cho phép. */
  protected typeDay(el: HTMLInputElement): void {
    if (!parseVnDateKey(el.value) || el.value < el.min || el.value > el.max) return;
    this.narrow({ ngay: el.value === this.today() ? '' : el.value, suat: '' });
  }

  protected closeDay(e: Event): void {
    e.preventDefault();
    this.picking.set(false);
    this.dayChip()?.nativeElement.querySelector('select')?.focus();
  }

  /** Đổi bộ lọc: về trang 1. */
  protected narrow(change: Partial<Record<Param, string>>): void {
    void this.go({ trang: '', don: '', ...change });
  }

  protected clear(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  protected goPage(page: number): void {
    void this.go({ trang: pageParam(page), don: '' });
  }

  protected openOrder(id: string): void {
    // Đang gõ dở: lượt tìm tự gửi sẽ đóng đơn vừa mở. Chữ đã gõ vẫn còn, Enter là tìm.
    clearTimeout(this.typing);
    void this.go({ don: id });
  }

  /** Thay bước lịch sử, để Back sau khi đóng không mở lại đơn. */
  protected closeOrder(): void {
    void this.go({ don: '' }, true);
  }

  protected onOrderChanged(): void {
    void this.live.reload();
    this.pending.reload();
  }

  protected type(text: string): void {
    this.text.set(text);
    clearTimeout(this.typing);
    this.typing = setTimeout(() => this.search(), TYPING_MS);
  }

  /** Enter khi chữ chưa đổi là hỏi lại. */
  protected submit(e: Event): void {
    e.preventDefault();
    if (!this.search()) void this.live.reload();
  }

  protected stopSearch(): void {
    this.text.set('');
    this.search();
    this.box()?.nativeElement.focus();
  }

  protected async export(): Promise<void> {
    const cinema = this.cinema();
    if (this.exporting() || !cinema) return;
    // Chốt bộ lọc lúc bấm: đang xuất vẫn xem được danh sách khác.
    const [query, name] = [this.query(), csvName(this.filter(), cinema.name, this.today(), this.show())];
    const load = (page: number) => firstValueFrom(this.api.list({ ...query, page, size: EXPORT_SIZE }).pipe(takeUntilDestroyed(this.destroyRef)));
    this.exporting.set('Đang xuất…');
    try {
      const orders = await exportOrders(load, (done, total) => this.exporting.set(`Đang xuất ${num(done)}/${num(total)} đơn`));
      if (this.gone) return;
      saveCsv(name, ordersCsv(orders));
      this.toast.show({ tone: 'success', message: `Đã xuất ${num(orders.length)} đơn` });
    } catch (e) {
      if (!this.gone) this.exportFailed(e);
    } finally {
      this.exporting.set('');
      // Nút bị khóa lúc xuất nên đã mất focus.
      if (!this.gone) afterNextRender(() => document.activeElement === document.body && this.exportButton()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  private exportFailed(err: unknown): void {
    if (err instanceof TooManyOrders) return void this.toast.show({ tone: 'warning', message: err.message, duration: 8000 });
    const e = toApiError(err);
    // 401: đã có hộp thoại hết phiên.
    if (e.status === 401) return;
    this.toast.show({ tone: 'danger', message: unsure(e) ? `${why(e)} nên chưa xuất được. Bạn thử lại nhé.` : `Chưa xuất được: ${e.message}` });
  }

  /** Đưa chữ tìm lên địa chỉ; trả về false khi không có gì mới. */
  private search(): boolean {
    clearTimeout(this.typing);
    const tim = this.text().trim();
    if (tim === this.sent) return false;
    // Sửa chữ đang tìm thì thay bước lịch sử, để Back về danh sách trước khi tìm.
    const replace = !!this.sent && !!tim;
    this.sent = tim;
    void this.go({ tim, trang: '', don: '' }, replace);
    return true;
  }

  private openCalendar(): void {
    const el = this.dayBox()?.nativeElement;
    el?.focus();
    try {
      el?.showPicker();
    } catch {
      // trình duyệt không cho tự mở lịch: ô đã có focus, bấm hoặc gõ được
    }
  }

  private refocus(id: string): void {
    afterNextRender(
      () => {
        if (document.activeElement !== document.body) return;
        const row = this.host.querySelectorAll<HTMLElement>('.dh-body tbody tr').item(this.rows().findIndex((r) => r.id === id));
        (row ?? this.box()?.nativeElement)?.focus();
      },
      { injector: this.injector },
    );
  }

  private async moveTo(cinemaId: string): Promise<void> {
    const { trang, suat, don } = this.address();
    if (trang > 1 || suat || don) await this.go({ trang: '', suat: '', don: '' }, true);
    this.home.set(cinemaId);
  }

  /** Giá trị trống thì bỏ khỏi địa chỉ. */
  private go(change: Partial<Record<Param, string>>, replaceUrl = false): Promise<boolean> {
    const queryParams = Object.fromEntries(Object.entries(change).map(([k, v]) => [k, v || null]));
    return this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl });
  }

  private sync(): void {
    if (!this.cinemaId()) return;
    const [key, showsKey] = [this.key(), this.showsKey()];
    if (key !== this.opened) this.live.open((this.opened = key));
    if (showsKey !== this.openedShows) this.shows.open((this.openedShows = showsKey));
  }

  private serverDay(): string {
    return vnDateKey(new Date(Date.now() + this.clock.offsetMs));
  }
}

const pageParam = (page: number) => (page > 1 ? String(page) : '');
