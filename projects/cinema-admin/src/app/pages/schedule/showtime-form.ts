import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, OnInit, output, signal, viewChild } from '@angular/core';
import { CinemaView, MovieView, PriceType, RoomView, ServerClock, ShowtimeInput, ShowtimeView, StaffApi, toApiError } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, formatLabel, formatLongDate, formatTime, IconDirective } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { DAY_MS } from '../../shared/day';
import { RapStore } from '../../core/rap.store';
import { moneyText, PRICE_RANGE, priceOk, typeMoney } from '../../shared/money';
import { pollWhileVisible } from '../../shared/poll';
import { unsure } from '../../shared/unsure';
import { CLEANUP_MIN, findOverlap, isOpened, nextFreeStart, openReason, parseStart, roomRows, sameShow, sameSlot, seatTypes, showTime, ShowtimeSaved, TYPE_LABELS } from './schedule.model';

const MINUTE = 60_000;
const CLOCK_MS = 30_000;
/** Giờ gợi ý sớm nhất trong ngày. */
const OPENING_MS = 9 * 60 * MINUTE;
/** Độ dài phim khi chưa chọn phim. */
const ASSUMED_MIN = 120;

const FORMATS = [{ value: '2D', label: '2D' }, { value: '3D', label: '3D' }] as const;
const LANGUAGES = [{ value: 'SUB', label: 'Phụ đề' }, { value: 'DUB', label: 'Lồng tiếng' }] as const;

interface MovieChoice {
  id: string;
  minutes: number;
  label: string;
}

const time = (ms: number) => formatTime(new Date(ms));
const asFormat = (v: string): ShowtimeInput['format'] => (v === '3D' ? '3D' : '2D');
const asLanguage = (v: string): ShowtimeInput['language'] => (v === 'DUB' ? 'DUB' : 'SUB');

/** Hộp tạo hoặc sửa một suất nháp; lịch tự làm mới không đụng tới những gì đang điền. */
@Component({
  selector: 'app-showtime-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective],
  templateUrl: './showtime-form.html',
  styleUrl: './showtime-form.css',
})
export class ShowtimeFormComponent implements OnInit {
  readonly cinema = input.required<CinemaView>();
  readonly dayStartMs = input.required<number>();
  readonly rooms = input.required<RoomView[]>();
  readonly movies = input.required<MovieView[]>();
  /** Suất của hôm trước, hôm nay, hôm sau. */
  readonly around = input.required<ShowtimeView[]>();
  readonly edit = input<ShowtimeView>();
  readonly preset = input<{ roomId: string; startMs: number }>();
  readonly offline = input(false);
  /** Tải lại lịch, trả về `around` mới; undefined khi tải lỗi. */
  readonly reload = input.required<() => Promise<ShowtimeView[] | undefined>>();
  readonly saved = output<ShowtimeSaved>();
  readonly dismiss = output<void>();

  private readonly staff = inject(StaffApi);
  private readonly clock = inject(ServerClock);
  private readonly rap = inject(RapStore);
  private readonly injector = inject(Injector);
  private readonly nowMs = signal(this.serverNow());
  private readonly timeBox = viewChild.required<ElementRef<HTMLInputElement>>('timeBox');
  private gone = false;

  protected readonly movieId = signal('');
  protected readonly roomId = signal('');
  protected readonly timeText = signal('');
  protected readonly format = signal<ShowtimeInput['format']>('2D');
  protected readonly language = signal<ShowtimeInput['language']>('SUB');
  /** Trống (null): chưa có giá hoặc vừa xóa. */
  protected readonly prices = signal<Partial<Record<PriceType, number | null>>>({});
  protected readonly priceState = signal<'loading' | 'ready' | 'error'>('ready');
  /** Ô giá đã gõ: Bảng giá đổi cũng không đè. Xóa trống thì coi như chưa gõ. */
  private readonly typed = signal<ReadonlySet<PriceType>>(new Set());
  /** Ô giá đang gõ dở thì chưa nhắc. */
  protected readonly typing = signal<PriceType | undefined>(undefined);
  /** Bảng giá vừa đổi giá đang hiện trong hộp. */
  private readonly repriced = signal(false);
  protected readonly busy = signal<'draft' | 'open' | undefined>(undefined);

  /** Phim đã ngừng chiếu từ trước khi mở hộp: không phải tin mới, nhãn giữ như cũ. */
  private stoppedBefore: ReadonlySet<string> = new Set();
  /** Người dùng chưa đụng tới giờ: đổi phòng, đổi phim thì gợi ý lại. */
  private autoTime = false;
  /** Rời ô giờ rồi mới nhắc gõ sai. */
  private readonly timeLeft = signal(false);
  /** Server báo trùng mà lịch không thấy suất vướng. */
  private readonly refused = signal<{ start: number; roomId: string; movieId: string; text: string } | undefined>(undefined);
  private readonly failure = signal<string | undefined>(undefined);
  /** Bản đang sửa. Tạo mất phản hồi mà suất đã có thì chuyển sang sửa suất đó. */
  private readonly base = signal<ShowtimeView | undefined>(undefined);
  /** Bảng giá tải được gần nhất. */
  private readonly listed = signal<Record<PriceType, number> | undefined>(undefined);
  /** Lần gửi gần nhất bị mất phản hồi; `known`: các suất có trước đó, để nhận ra suất do chính form này tạo. */
  private readonly lost = signal<{ known: ReadonlySet<string>; body: ShowtimeInput } | undefined>(undefined);

  protected readonly formats = FORMATS;
  protected readonly languages = LANGUAGES;
  protected readonly dayText = computed(() => `${formatLongDate(new Date(this.dayStartMs()))} · ${this.cinema().name}`);
  protected readonly choices = computed<MovieChoice[]>(() => {
    const edit = this.base();
    // Phim đang chọn vừa ngừng chiếu vẫn xếp suất bán ở quầy được.
    const kept = [this.movieId(), edit?.movieId];
    const tail = (m: MovieView) => (m.status === 'STOPPED' && !this.stoppedBefore.has(m.id) ? ' · đã ngừng chiếu' : '');
    const list = this.movies()
      .filter((m) => m.status !== 'STOPPED' || kept.includes(m.id))
      .map((m) => ({ id: m.id, minutes: m.durationMinutes, label: `${m.title} · ${m.durationMinutes} phút · ${m.ageRating}${tail(m)}` }));
    if (!edit || list.some((m) => m.id === edit.movieId)) return list;
    const minutes = (Date.parse(edit.endsAt) - Date.parse(edit.startsAt)) / MINUTE - CLEANUP_MIN;
    return [{ id: edit.movieId, minutes, label: `${edit.movieTitle} · ${minutes} phút` }, ...list];
  });
  /** Chữ "đã ngừng chiếu" ở cuối tên bị ô chọn cắt mất khi tên phim dài. */
  protected readonly stopped = computed(() => this.movies().some((m) => m.id === this.movieId() && m.status === 'STOPPED'));
  protected readonly roomChoices = computed(() => roomRows(this.rooms()).map((r) => ({ id: r.id, label: `${r.name} · ${r.sub}` })));
  private readonly movie = computed(() => this.choices().find((m) => m.id === this.movieId()));
  private readonly room = computed(() => this.rooms().find((r) => r.id === this.roomId()));
  protected readonly priceRows = computed(() =>
    seatTypes(this.room()).map((type) => {
      const value = this.prices()[type];
      return { type, label: TYPE_LABELS[type], text: moneyText(value), missing: !value, error: value && value !== this.base()?.prices[type] && !priceOk(value) ? PRICE_RANGE : undefined };
    }),
  );

  /** Giá đang hiện có thể là giá cũ. */
  private readonly repricing = computed(() => this.priceState() === 'loading' && this.priceRows().some((r) => !this.typed().has(r.type)));
  protected readonly priceNote = computed(() => {
    if (this.repricing() && this.listed()) return 'Đang lấy giá mới từ Bảng giá…';
    return this.repriced() ? 'Vừa lấy giá mới từ Bảng giá, bạn xem lại trước khi mở bán.' : undefined;
  });
  protected readonly unpriced = computed(() => this.priceState() !== 'loading' && this.priceRows().some((r) => r.missing));

  private readonly start = computed(() => parseStart(this.timeText(), this.dayStartMs()));
  private readonly body = computed<ShowtimeInput | undefined>(() => {
    const [start, movie, room] = [this.start(), this.movie(), this.room()];
    if (start === null || !movie || !room) return undefined;
    return { roomId: room.id, movieId: movie.id, startsAt: new Date(start).toISOString(), format: this.format(), language: this.language(), prices: this.sentPrices() };
  });
  private readonly overlap = computed(() => this.conflict(this.around()));
  private readonly past = computed(() => (this.start() ?? Infinity) < this.nowMs());
  protected readonly timeError = computed(() => {
    // Đang gửi thì lịch có thể đã có chính suất này.
    if (this.busy()) return undefined;
    const [start, refused, s] = [this.start(), this.refused(), this.overlap()];
    if (start === null) return this.timeLeft() ? 'Bạn nhập giờ dạng 21:45 nhé' : undefined;
    if (this.past()) return 'Giờ này đã qua';
    if (s) return `Trùng suất ${showTime(s)} ${s.movieTitle}, dọn phòng đến ${time(Date.parse(s.endsAt))}`;
    return refused?.start === start && refused.roomId === this.roomId() && refused.movieId === this.movieId() ? refused.text : undefined;
  });
  protected readonly endText = computed(() => {
    const [start, movie] = [this.start(), this.movie()];
    if (start === null || !movie) return undefined;
    const end = start + movie.minutes * MINUTE;
    return `Kết thúc ${time(end)} · dọn phòng đến ${time(end + CLEANUP_MIN * MINUTE)}.`;
  });
  /** Giờ trống gần nhất khi giờ đang điền không dùng được; null: phòng kín tới hết ngày. */
  protected readonly free = computed(() => {
    if (this.timeText() && !this.past() && !this.overlap()) return undefined;
    const at = this.freeFrom(this.start() ?? this.dayStartMs() + OPENING_MS);
    return at === null ? null : time(at);
  });

  /** Người khác vừa mở bán hoặc hủy suất đang sửa. */
  private readonly closed = computed(() => {
    const status = this.around().find((s) => s.id === this.base()?.id)?.status ?? 'DRAFT';
    return status === 'DRAFT' ? undefined : `Suất này vừa ${status === 'CANCELLED' ? 'bị hủy' : 'được mở bán'} nên không sửa được nữa.`;
  });
  /** Bản mới do người khác vừa sửa; lưu lúc này sẽ đè mất. */
  protected readonly moved = computed(() => (this.busy() || this.closed() ? undefined : this.findMoved(this.around())));
  protected readonly alert = computed(() => {
    if (this.busy()) return undefined;
    const s = this.moved();
    if (s) return `Suất này vừa được người khác sửa thành ${showTime(s)} ${s.movieTitle}, ${s.roomName}, ${formatLabel(s.format, s.language)}. Lấy bản mới thì ô bạn đã đổi vẫn giữ.`;
    return this.closed() ?? this.failure() ?? (this.offline() ? 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.' : undefined);
  });
  protected readonly canSave = computed(() => !this.busy() && !this.offline() && !this.closed() && !this.moved() && !!this.body() && !this.timeError() && this.priceRows().every((r) => !r.error));
  protected readonly canOpen = computed(() => this.canSave() && !this.repricing() && this.priceRows().length > 0 && this.priceRows().every((r) => !r.missing));

  constructor() {
    const stops = [
      pollWhileVisible(() => this.nowMs.set(this.serverNow()), CLOCK_MS),
      // Quay lại từ tab Bảng giá.
      pollWhileVisible(() => {
        if (!this.base() && !this.busy() && this.priceState() !== 'loading') void this.loadPrices();
      }, DAY_MS),
    ];
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      stops.forEach((stop) => stop());
    });
  }

  ngOnInit(): void {
    const [edit, preset] = [this.edit(), this.preset()];
    this.stoppedBefore = new Set(this.movies().filter((m) => m.status === 'STOPPED').map((m) => m.id));
    this.roomId.set(edit?.roomId ?? preset?.roomId ?? this.rooms()[0]?.id ?? '');
    if (edit) {
      this.base.set(edit);
      this.movieId.set(edit.movieId);
      this.format.set(asFormat(edit.format));
      this.language.set(asLanguage(edit.language));
      this.prices.set({ ...edit.prices });
    } else void this.loadPrices();
    const start = edit ? Date.parse(edit.startsAt) : preset?.startMs;
    this.autoTime = start === undefined;
    if (start === undefined) this.suggest();
    else this.timeText.set(time(start));
  }

  protected pickMovie(id: string): void {
    this.movieId.set(id);
    if (this.autoTime) this.suggest();
  }

  protected pickRoom(id: string): void {
    this.roomId.set(id);
    if (this.autoTime) this.suggest();
  }

  protected typeTime(text: string): void {
    this.autoTime = false;
    this.timeLeft.set(false);
    this.timeText.set(text);
  }

  protected leaveTime(): void {
    this.timeLeft.set(true);
    const start = this.start();
    if (start !== null) this.timeText.set(time(start));
  }

  protected useFree(at: string): void {
    this.typeTime(at);
    // Nút vừa bấm sẽ biến mất.
    this.timeBox().nativeElement.focus();
  }

  protected typePrice(type: PriceType, el: HTMLInputElement): void {
    const value = typeMoney(el);
    this.typing.set(type);
    this.typed.update((all) => new Set([...all, type].filter((t) => t !== type || value !== null)));
    this.repriced.set(false);
    this.prices.update((p) => ({ ...p, [type]: value }));
  }

  /** Tab mới mở theo cụm đã lưu, mà tab khác có thể vừa chọn cụm khác. */
  protected keepCinema(): void {
    this.rap.selectCinema(this.cinema().id);
  }

  protected async loadPrices(): Promise<void> {
    this.priceState.set('loading');
    try {
      const list = await firstValueFrom(this.staff.prices(this.cinema().id));
      const old = this.prices();
      const take = (t: PriceType) => (this.typed().has(t) ? old[t] : list[t]);
      const now = { NORMAL: take('NORMAL'), VIP: take('VIP'), COUPLE: take('COUPLE') };
      this.repriced.set(!!this.listed() && seatTypes(this.room()).some((t) => now[t] !== old[t]));
      this.listed.set(list);
      this.prices.set(now);
      this.priceState.set('ready');
    } catch {
      this.priceState.set(this.listed() ? 'ready' : 'error');
    }
  }

  /** Ô chưa đổi thì theo bản mới, ô đã đổi thì giữ. */
  protected takeNew(): void {
    const [old, now] = [this.base(), this.moved()];
    if (!old || !now) return;
    if (this.roomId() === old.roomId) this.roomId.set(now.roomId);
    if (this.movieId() === old.movieId) this.movieId.set(now.movieId);
    if (this.timeText() === showTime(old)) this.timeText.set(showTime(now));
    if (this.format() === old.format) this.format.set(asFormat(now.format));
    if (this.language() === old.language) this.language.set(asLanguage(now.language));
    const typed = Object.entries(this.prices()).filter(([t, v]) => (v ?? 0) !== (old.prices[t as PriceType] ?? 0));
    this.prices.set({ ...now.prices, ...Object.fromEntries(typed) });
    this.base.set(now);
    this.failure.set(undefined);
    // Nút vừa bấm sẽ biến mất.
    this.timeBox().nativeElement.focus();
  }

  /** Kiểm lại ở đây: phím Esc có thể tới trước khi hộp kịp vẽ lại. */
  protected close(): void {
    if (!this.busy()) this.dismiss.emit();
  }

  protected async save(open: boolean): Promise<void> {
    this.typing.set(undefined);
    this.nowMs.set(this.serverNow());
    const body = this.body();
    if (!body || !(open ? this.canOpen() : this.canSave())) return;
    this.autoTime = false;
    this.failure.set(undefined);
    this.busy.set(open ? 'open' : 'draft');
    const show = await this.store(body);
    if (!show) {
      this.busy.set(undefined);
      // Chờ vẽ xong: lịch mới lúc này mới tới form.
      if (!this.gone) afterNextRender(() => this.timeError() && this.timeBox().nativeElement.focus(), { injector: this.injector });
      return;
    }
    const result = open ? await this.openSales(show) : { opened: false, openError: null };
    if (!this.gone) this.saved.emit({ show, ...result });
  }

  /** Suất đã nằm trên server, hoặc undefined kèm lý do hiện ở form. */
  private async store(body: ShowtimeInput): Promise<ShowtimeView | undefined> {
    const own = this.findOwn(this.around());
    if (own && sameShow(own, body)) return own;
    // Sửa, hoặc lần trước chưa rõ kết quả: xem lịch mới nhất rồi mới gửi.
    if (this.base() || this.lost()) {
      const list = await this.reload()();
      if (!list) return this.fail(`Chưa tải được lịch mới nên chưa ${this.lost() ? 'rõ đã lưu chưa' : 'lưu được'}. Bạn bấm lưu lại nhé.`);
      const mine = this.findOwn(list);
      if (mine && sameShow(mine, body)) return mine;
      if (this.findMoved(list)) return undefined;
      if (mine) {
        this.base.set(mine);
        body = this.body() ?? body;
      }
    }
    const base = this.base();
    const before = new Set(this.around().map((s) => s.id));
    try {
      return await firstValueFrom(base ? this.staff.updateShowtime(base.id, body) : this.staff.createShowtime(body));
    } catch (err) {
      const e = toApiError(err);
      const [lost, overlap] = [unsure(e), e.code === 'SHOWTIME_OVERLAP'];
      // 401: đã có hộp thoại hết phiên.
      if (e.status === 401) return undefined;
      if (!lost && !overlap && e.code !== 'SHOWTIME_NOT_DRAFT') return this.fail(e.message);
      if (lost) this.lost.update((l) => ({ known: l?.known ?? before, body }));
      const fresh = await this.reload()();
      const done = this.findOwn(fresh ?? []);
      if (done && sameShow(done, body)) return done;
      if (fresh && this.conflict(fresh)) return undefined;
      if (overlap) {
        this.refused.set({ start: Date.parse(body.startsAt), roomId: body.roomId, movieId: body.movieId, text: e.message });
        return undefined;
      }
      if (!lost) return this.fail(e.message);
      const why = e.status === 0 ? 'Mất kết nối mạng' : 'Máy chủ đang lỗi';
      return this.fail(fresh ? `${why} nên chưa lưu được. Bạn bấm lưu lại nhé.` : `${why}, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa, không sợ tạo hai suất.`);
    }
  }

  private async openSales(show: ShowtimeView): Promise<Omit<ShowtimeSaved, 'show'>> {
    try {
      const [r] = await firstValueFrom(this.staff.openShowtimes([show.id]));
      return { opened: r.ok, openError: r.ok ? null : openReason(r.code) };
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401) return { opened: false, openError: 'phiên đăng nhập đã hết hạn' };
      if (!unsure(e)) return { opened: false, openError: openReason(e.code) };
      const now = (await this.reload()())?.find((s) => s.id === show.id);
      if (now && isOpened(now)) return { opened: true, openError: null };
      return { opened: false, openError: 'chưa nhận được phản hồi, suất còn Nháp thì bạn mở bán lại nhé' };
    }
  }

  private fail(text: string): undefined {
    this.failure.set(text);
    return undefined;
  }

  /** Suất mang đúng những gì lần gửi mất phản hồi đã gửi: do chính form này lưu. */
  private findOwn(list: ShowtimeView[]): ShowtimeView | undefined {
    const [lost, base] = [this.lost(), this.base()];
    return lost && list.find((s) => (base ? s.id === base.id : !lost.known.has(s.id)) && sameShow(s, lost.body));
  }

  private findMoved(list: ShowtimeView[]): ShowtimeView | undefined {
    const base = this.base();
    const now = base && list.find((s) => s.id === base.id);
    return now && !sameSlot(base, now) && !this.findOwn(list) ? now : undefined;
  }

  /** Suất của chính form này, không tính là vướng. */
  private selfId(list: ShowtimeView[]): string | undefined {
    return this.base()?.id ?? this.findOwn(list)?.id;
  }

  private conflict(list: ShowtimeView[]): ShowtimeView | undefined {
    const start = this.start();
    if (start === null) return undefined;
    const movie = this.movie();
    // Chưa biết phim dài bao nhiêu thì chỉ xét đúng lúc bắt đầu.
    return findOverlap(list, this.roomId(), start, movie ? start + this.length() : start + 1, this.selfId(list));
  }

  /** Cả dọn phòng. */
  private length(): number {
    return ((this.movie()?.minutes ?? ASSUMED_MIN) + CLEANUP_MIN) * MINUTE;
  }

  /** Giờ trống đầu tiên từ `ms` mà chưa qua; null khi trong ngày không còn. */
  private freeFrom(ms: number): number | null {
    const at = nextFreeStart(this.around(), this.roomId(), Math.max(ms, this.nowMs()), this.length(), this.selfId(this.around()));
    return at < this.dayStartMs() + DAY_MS ? at : null;
  }

  private suggest(): void {
    const at = this.freeFrom(this.dayStartMs() + OPENING_MS);
    this.timeText.set(at === null ? '' : time(at));
  }

  /**
   * Giá gửi đi. Tạo: mọi loại ghế phòng có, trừ loại chưa gõ khi chưa có Bảng giá mới nhất (server tự lấy).
   * Sửa: chỉ loại đã đổi, để không đè giá người khác vừa sửa.
   */
  private sentPrices(): ShowtimeInput['prices'] {
    const [prices, old] = [this.prices(), this.base()?.prices];
    const send = (t: PriceType) => (old ? (prices[t] ?? 0) !== (old[t] ?? 0) : this.typed().has(t) || this.priceState() === 'ready');
    return Object.fromEntries(seatTypes(this.room()).filter(send).map((t) => [t, prices[t] ?? 0]));
  }

  private serverNow(): number {
    return Date.now() + this.clock.offsetMs;
  }
}
