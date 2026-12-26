import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MovieView, RoomView, ServerClock, ShowtimeView, StaffApi, toApiError } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  ButtonComponent,
  DialogComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  formatDateKey,
  formatLongDate,
  IconDirective,
  IconName,
  parseVnDateKey,
  ScheduleTimelineComponent,
  SkeletonComponent,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom, map, timeout } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { DAY_MS, shiftDay } from '../../shared/day';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { pollWhileVisible } from '../../shared/poll';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { attempt, unsure } from '../../shared/unsure';
import { copyNotices, counterOnly, DaySchedule, isOpened, Notice, openNotices, pickShow, roomRows, savedNotice, seatTypes, sellable, showTime, ShowtimeSaved, toTimeline } from './schedule.model';
import { ShowtimeDrawerComponent } from './showtime-drawer';
import { ShowtimeFormComponent } from './showtime-form';

const MINUTE = 60_000;
const POLL_MS = MINUTE;
const CLOCK_MS = 30_000;
/** Hỏi lại phim lâu hơn thì dùng danh sách đang có, không để cả lịch phải chờ. */
const MOVIES_WAIT_MS = 5000;

const NOTICE_ICONS: Record<Notice['tone'], IconName> = { success: 'circle-check', warning: 'triangle-alert', danger: 'triangle-alert' };

interface Schedule extends DaySchedule {
  rooms: RoomView[];
  movies: MovieView[];
}

/** Việc đang gửi và kết quả, giữ riêng cho từng cụm và ngày để không hiện nhầm sang ngày khác. */
interface DayWork {
  sending?: 'open' | 'copy';
  notices: Notice[];
}
const IDLE: DayWork = { notices: [] };

const longDate = (dateKey: string) => formatLongDate(parseVnDateKey(dateKey)!);

/** Hộp tạo/sửa đang mở; không có `edit` là tạo mới. */
interface FormOpen {
  edit?: ShowtimeView;
  preset?: { roomId: string; startMs: number };
}

/** Lịch chiếu một ngày của một cụm: xem theo phòng, tạo, sửa, hủy suất, mở bán hàng loạt, chép từ ngày trước. */
@Component({
  selector: 'app-schedule-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    DialogComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
    ScheduleTimelineComponent,
    ShowtimeDrawerComponent,
    ShowtimeFormComponent,
    SkeletonComponent,
    StaleBannerComponent,
  ],
  templateUrl: './schedule.page.html',
  styleUrl: './schedule.page.css',
})
export class SchedulePage {
  private readonly staff = inject(StaffApi);
  private readonly clock = inject(ServerClock);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly rap = inject(RapStore);
  protected readonly cinema = this.rap.cinema;
  protected readonly owner = inject(SessionStore).owner;

  private readonly paused = computed(() => this.rap.tenant()?.onlineSalesEnabled === false);
  private readonly nowMs = signal(this.serverNow());
  private readonly today = computed(() => vnDateKey(new Date(this.nowMs())));
  private readonly param = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('ngay'))), { requireSync: true });
  /** Không có `?ngay=` (hoặc sai dạng) thì luôn là hôm nay, kể cả khi vừa qua 0 giờ. */
  protected readonly day = computed(() => {
    const param = this.param();
    return param && parseVnDateKey(param) ? param : this.today();
  });
  private readonly key = computed(() => {
    const id = this.cinema()?.id;
    return id ? `${id}|${this.day()}` : '';
  });
  private opened = '';

  /** Phòng kèm cả sơ đồ nên nặng: mỗi cụm chỉ tải một lần, hiện lại tab thì tải lại. */
  private readonly roomsOf = new Map<string, RoomView[]>();
  /** Danh sách phim tải được gần nhất, dùng khi lượt hỏi lại bị lỗi. Phim dùng chung cho mọi cụm. */
  private lastMovies?: MovieView[];
  // Đứng trước LiveData: hiện lại tab thì lượt hỏi ngay sau đó đã theo phòng mới, ngày mới.
  private readonly stops = [
    pollWhileVisible(() => this.roomsOf.clear(), DAY_MS),
    pollWhileVisible(() => {
      this.nowMs.set(this.serverNow());
      this.sync();
    }, CLOCK_MS),
  ];
  protected readonly live = new LiveData<Schedule>((key) => this.load(key), POLL_MS);
  protected readonly data = this.live.data;

  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly dateText = computed(() => longDate(this.day()));
  protected readonly past = computed(() => this.day() < this.today());
  protected readonly rows = computed(() => roomRows(this.data()?.rooms ?? []));
  private readonly movies = computed(() => this.data()?.movies ?? []);
  protected readonly shows = computed(() => toTimeline(this.data()?.day ?? [], this.movies(), this.dayStart()));
  protected readonly hasCounterOnly = computed(() => this.shows().some((s) => s.counterOnly));
  protected readonly now = computed(() => (this.day() === this.today() ? Math.floor((this.nowMs() - this.dayStart()) / MINUTE) : undefined));
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'lịch chiếu'));
  /** Có phòng để xếp lịch và không mất mạng. */
  protected readonly editable = computed(() => !this.offline() && this.rows().length > 0);

  protected readonly drafts = computed(() => (this.data()?.day ?? []).filter((s) => sellable(s, this.nowMs())));
  /** Tải lại thì chỉ giữ suất còn mở bán được; đổi ngày, đổi cụm thì LiveData bỏ dữ liệu cũ nên lựa chọn cũng hết. */
  protected readonly selected = linkedSignal<ShowtimeView[], ReadonlySet<string>>({
    source: this.drafts,
    computation: (drafts, prev) => new Set(drafts.filter((s) => prev?.value.has(s.id)).map((s) => s.id)),
  });
  private readonly chosen = computed(() => this.drafts().filter((s) => this.selected().has(s.id)));
  protected readonly chosenText = computed(() => this.chosen().map((s) => `${showTime(s)} ${s.movieTitle}`).join(' · '));

  private readonly works = signal<Record<string, DayWork>>({});
  protected readonly work = computed(() => this.works()[this.key()] ?? IDLE);

  /** Hộp hỏi lại khi chép, tự đóng khi đổi ngày. */
  protected readonly copying = linkedSignal<string, boolean>({ source: this.key, computation: () => false });
  protected readonly copyInfo = computed(() => {
    const from = shiftDay(this.day(), -1);
    const sources = (this.data()?.around ?? []).filter((s) => s.status !== 'CANCELLED' && vnDateKey(new Date(s.startsAt)) === from);
    const n = sources.length;
    // Chép sang thì mọi mốc giờ lùi đúng một ngày.
    const late = sources.filter((s) => Date.parse(s.salesCloseAt ?? s.startsAt) + DAY_MS <= this.nowMs()).length;
    return {
      n,
      title: n ? `Sao chép lịch ngày ${formatDateKey(from, false)}?` : 'Không có suất để chép',
      text: n
        ? `Chép ${n} suất của ${longDate(from)} sang ${this.dateText()}, ở trạng thái Nháp. Suất nào trùng giờ với lịch đang có thì bỏ qua.`
        : `${longDate(from)} không có suất nào.`,
      late,
    };
  });

  /** Ngăn kéo chi tiết và hộp tạo/sửa cũng tự đóng khi đổi ngày, đổi cụm. */
  protected readonly detailId = linkedSignal<string, string | undefined>({ source: this.key, computation: () => undefined });
  protected readonly detail = computed(() => {
    const show = this.data()?.day.find((s) => s.id === this.detailId());
    return (
      show && {
        show,
        types: seatTypes(this.data()?.rooms.find((r) => r.id === show.roomId)),
        sellable: sellable(show, this.nowMs()),
        counterOnly: counterOnly(show, this.movies()),
      }
    );
  });
  protected readonly form = linkedSignal<string, FormOpen | undefined>({ source: this.key, computation: () => undefined });
  protected readonly reload = async () => (await this.refresh(this.key()))?.around;

  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly noticeIcons = NOTICE_ICONS;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stops.forEach((stop) => stop()));
    effect(() => {
      this.key();
      untracked(() => this.sync());
    });
  }

  protected go(days: number): void {
    this.goTo(shiftDay(this.day(), days));
  }

  /** Bỏ trống: về hôm nay. */
  protected goTo(ngay?: string): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: ngay ? { ngay } : {} });
  }

  protected pick({ id, multi }: { id: string; multi: boolean }): void {
    const s = this.data()?.day.find((x) => x.id === id);
    if (!s) return;
    const { selected, open } = pickShow(this.selected(), s, multi, this.nowMs());
    if (open) this.detailId.set(open);
    else this.select(selected);
  }

  protected pickAll(): void {
    this.select(new Set(this.drafts().map((s) => s.id)));
  }

  /** Đang gửi thì giữ nguyên lựa chọn, để số trên nút khớp với số đã gửi. */
  protected select(ids: ReadonlySet<string>): void {
    if (this.work().sending) return;
    this.selected.set(ids);
    this.patch(this.key(), { notices: [] });
  }

  protected createAt({ roomId, start }: { roomId: string; start: number }): void {
    this.form.set({ preset: { roomId, startMs: this.dayStart() + start * MINUTE } });
  }

  protected startEdit(edit: ShowtimeView): void {
    this.detailId.set(undefined);
    this.form.set({ edit });
  }

  protected async onSaved(result: ShowtimeSaved): Promise<void> {
    this.form.set(undefined);
    const key = this.key();
    const notices = [savedNotice(result, this.movies(), this.paused())];
    const fresh = await this.done(notices);
    // Phim có thể vừa ngừng chiếu ở nơi khác. Dải đã bị bỏ hoặc thay thì thôi.
    if (fresh && this.works()[key]?.notices === notices) this.patch(key, { notices: [savedNotice(result, fresh.movies, this.paused())] });
  }

  protected async onCancelled(s: ShowtimeView): Promise<void> {
    this.detailId.set(undefined);
    await this.done([{ tone: 'success', text: `Đã hủy suất ${showTime(s)} ${s.movieTitle} ở ${s.roomName}.` }]);
  }

  protected async openOne(show: ShowtimeView): Promise<void> {
    await this.openSales([show]);
    if (this.detailId() === show.id) this.detailId.set(undefined);
  }

  protected async openSales(sent = this.chosen()): Promise<void> {
    const key = this.key();
    if (this.work().sending || this.offline() || !sent.length) return;
    // Đọc trước khi chờ: đổi ngày thì dữ liệu trang bị xóa. Tải lại được thì theo danh sách mới.
    const movies = this.movies();
    this.patch(key, { sending: 'open', notices: [] });
    let notices: Notice[];
    try {
      const results = await firstValueFrom(this.staff.openShowtimes(sent.map((s) => s.id)));
      const opened = new Set(results.filter((r) => r.ok).map((r) => r.id));
      this.selected.update((ids) => new Set([...ids].filter((id) => !opened.has(id))));
      const fresh = await this.refresh(key);
      notices = openNotices(sent, results, fresh?.movies ?? movies, false, this.paused());
    } catch (err) {
      const e = toApiError(err);
      const fresh = await this.refresh(key);
      const live = new Set(fresh?.day.filter(isOpened).map((s) => s.id));
      const results = sent.map((s) => ({ id: s.id, ok: live.has(s.id), code: e.code }));
      // 401: đã có hộp thoại hết phiên.
      notices = e.status === 401 ? [] : openNotices(sent, results, fresh?.movies ?? movies, unsure(e), this.paused());
    }
    this.patch(key, { sending: undefined, notices });
  }

  protected async copy(): Promise<void> {
    const [key, toDate, cinemaId, before] = [this.key(), this.day(), this.cinema()?.id, this.data()];
    if (this.work().sending || !this.editable() || this.past() || !cinemaId || !before) return;
    const fromDate = shiftDay(toDate, -1);
    this.patch(key, { sending: 'copy', notices: [] });
    let notices: Notice[];
    try {
      const results = await firstValueFrom(this.staff.copyShowtimes({ cinemaId, fromDate, toDate }));
      const fresh = await this.refresh(key);
      notices = copyNotices(fromDate, results, [...before.around, ...(fresh?.around ?? [])]);
    } catch (err) {
      const e = toApiError(err);
      await this.refresh(key);
      if (unsure(e)) notices = [{ tone: 'warning', lead: 'Chưa rõ đã chép xong chưa.', text: 'Bạn xem lịch bên dưới trước khi chép lại nhé.' }];
      else notices = e.status === 401 ? [] : [{ tone: 'danger', lead: 'Chưa chép được lịch.', text: e.message }];
    }
    this.patch(key, { sending: undefined, notices });
    if (this.key() === key) this.copying.set(false);
  }

  private done(notices: Notice[]): Promise<Schedule | undefined> {
    const key = this.key();
    this.patch(key, { notices });
    return this.refresh(key);
  }

  /** Tải lại lịch của ngày vừa lưu; đã sang ngày khác hoặc tải lỗi thì không có gì để đọc. */
  private async refresh(key: string): Promise<Schedule | undefined> {
    if (this.key() !== key) return undefined;
    await this.live.reload();
    return this.key() === key && this.live.status() === 'ready' ? this.data() : undefined;
  }

  private patch(key: string, change: Partial<DayWork>): void {
    this.works.update((all) => ({ ...all, [key]: { ...(all[key] ?? IDLE), ...change } }));
  }

  private sync(): void {
    const key = this.key();
    if (key === this.opened) return;
    // Kết quả đã xem thì thôi; kết quả về sau khi rời ngày thì còn đó tới lúc quay lại.
    if (this.opened) this.patch(this.opened, { notices: [] });
    this.opened = key;
    if (key) this.live.open(key);
  }

  private async load(key: string): Promise<Schedule> {
    const [cinemaId, date] = key.split('|');
    const list = (days: number) => firstValueFrom(this.staff.showtimes({ cinemaId, date: shiftDay(date, days) }));
    const [rooms, movies, prev, day, next] = await Promise.all([this.askRooms(cinemaId), this.askMovies(), list(-1), list(0), list(1)]);
    const known = new Set(rooms.map((r) => r.id));
    const full = day.every((s) => known.has(s.roomId));
    return { rooms: full ? rooms : await this.askRooms(cinemaId, true), movies, day, around: [...prev, ...day, ...next] };
  }

  private async askRooms(cinemaId: string, fresh = false): Promise<RoomView[]> {
    const got = this.roomsOf.get(cinemaId);
    if (got && !fresh) return got;
    const rooms = await firstValueFrom(this.staff.rooms(cinemaId));
    this.roomsOf.set(cinemaId, rooms);
    return rooms;
  }

  /** Hỏi lại ở mỗi lượt tải, vì phim có thể vừa ngừng chiếu ở nơi khác. */
  private async askMovies(): Promise<MovieView[]> {
    if (!this.lastMovies) return (this.lastMovies = await firstValueFrom(this.staff.movies()));
    const { ok } = await attempt(this.staff.movies().pipe(timeout(MOVIES_WAIT_MS)));
    if (ok) this.lastMovies = ok;
    return this.lastMovies;
  }

  protected dayStart(): number {
    return parseVnDateKey(this.day())!.getTime();
  }

  private serverNow(): number {
    return Date.now() + this.clock.offsetMs;
  }
}
