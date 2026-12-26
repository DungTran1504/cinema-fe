import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Availability, BookingApi, CatalogApi, CinemaView, createLoader, LoadState, MovieView, ShowtimeView } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  ButtonComponent,
  CinemaLogoComponent,
  DateStripComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  formatDayLabel,
  IconDirective,
  MovieCardComponent,
  nextDays,
  PosterComponent,
  SkeletonComponent,
  StatusBadgeComponent,
  TabItem,
  TabsComponent,
  TodayService,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { availabilityMap } from '../../shared/showtimes';
import { buildHome } from './home.model';

interface Schedule {
  showtimes: ShowtimeView[];
  avail: Map<string, Availability>;
}

interface Hero {
  title: string;
  poster?: string;
}

type View = { kind: 'loading' } | { kind: 'error'; offline: boolean } | { kind: 'ready' };

/** Màn 1 — Trang chủ rạp: chọn cụm, 7 ngày, phim đang chiếu (giờ chiếu kèm ghế còn) / sắp chiếu. */
@Component({
  selector: 'app-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CinemaLogoComponent,
    DateStripComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    IconDirective,
    MovieCardComponent,
    PosterComponent,
    SkeletonComponent,
    StatusBadgeComponent,
    TabsComponent,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.css',
})
export class HomePage {
  /** Query param ?cum= (id cụm) và ?ngay=YYYY-MM-DD. */
  readonly cum = input<string>();
  readonly ngay = input<string>();

  private readonly catalog = inject(CatalogApi);
  private readonly booking = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly todaySvc = inject(TodayService);
  private readonly tenantStore = inject(TenantStore);
  protected readonly tenant = this.tenantStore.tenant;

  private readonly cinemasL = createLoader<CinemaView[]>();
  private readonly moviesL = createLoader<MovieView[]>();
  private readonly scheduleL = createLoader<Schedule>();
  private readonly reload = signal(0);

  // Chọn trên màn thì đổi ngay, không chờ router trả input mới.
  private readonly pickedDay = linkedSignal(() => this.ngay());
  private readonly pickedCum = linkedSignal(() => this.cum());

  protected readonly tab = signal<'now' | 'soon'>('now');
  protected readonly dates = computed(() => nextDays(7, this.todaySvc.today()));
  protected readonly dayKey = computed(() => {
    const keys = this.dates().map(vnDateKey);
    const k = this.pickedDay();
    return k && keys.includes(k) ? k : keys[0];
  });
  protected readonly day = computed(() => this.dates().find((d) => vnDateKey(d) === this.dayKey())!);
  protected readonly dayFull = computed(() => formatDayLabel(this.day(), this.todaySvc.today()).full);
  /** Nút ở trạng thái trống: về hôm nay, hoặc ngày mai nếu đang xem hôm nay. */
  protected readonly altDay = computed(() => this.dates()[this.dayKey() === vnDateKey(this.dates()[0]) ? 1 : 0]);
  protected readonly altFull = computed(() => formatDayLabel(this.altDay(), this.todaySvc.today()).full);

  protected readonly cinemas = computed(() => value(this.cinemasL.state()) ?? []);
  /** API chỉ trả cụm đã từng mở bán. */
  protected readonly unopened = computed(() => value(this.cinemasL.state())?.length === 0);
  protected readonly cinemaId = computed(() => {
    const list = this.cinemas();
    return (list.find((c) => c.id === this.pickedCum()) ?? list[0])?.id ?? null;
  });

  protected readonly home = computed(() => {
    const s = value(this.scheduleL.state());
    return buildHome(value(this.moviesL.state()) ?? [], s?.showtimes ?? [], s?.avail ?? new Map(), Date.now(), this.dayKey());
  });
  protected readonly rows = computed(() => this.home()[this.tab()]);

  /** Đang chiếu phụ thuộc cả cụm + phim + lịch; Sắp chiếu chỉ cần danh sách phim. */
  protected readonly view = computed<View>(() => {
    const states: LoadState<unknown>[] = [this.moviesL.state()];
    if (this.tab() === 'now') states.push(this.cinemasL.state(), this.scheduleL.state());
    const err = states.find((s) => s.status === 'error');
    if (err?.status === 'error') return { kind: 'error', offline: err.error.code === 'NETWORK' };
    return states.some((s) => s.status === 'loading') ? { kind: 'loading' } : { kind: 'ready' };
  });

  protected readonly offline = computed(() => {
    const v = this.view();
    return v.kind === 'error' && v.offline;
  });

  protected readonly tabs = computed<TabItem[]>(() => {
    const h = this.home();
    const moviesReady = this.moviesL.state().status === 'ready';
    const nowReady = moviesReady && this.scheduleL.state().status === 'ready';
    return [
      { value: 'now', label: 'Đang chiếu', count: nowReady ? h.now.length : undefined },
      { value: 'soon', label: 'Sắp chiếu', count: moviesReady ? h.soon.length : undefined },
    ];
  });

  /** Nền mờ đầu trang: poster phim đầu danh sách; lúc đang tải giữ poster cũ cho đỡ nháy. */
  protected readonly hero = linkedSignal<{ hero: Hero | null; loading: boolean }, Hero | null>({
    source: () => {
      const r = this.home().now[0];
      const m = value(this.moviesL.state())?.find((x) => x.status === 'NOW_SHOWING');
      const hero = r ? { title: r.title, poster: r.poster } : m ? { title: m.title, poster: m.posterUrl ?? undefined } : null;
      return { hero, loading: this.scheduleL.state().status === 'loading' };
    },
    computation: (s, prev) => (s.loading && prev?.value) || s.hero,
  });

  protected readonly skeletons = [0, 1, 2];

  constructor() {
    this.loadCinemas();
    this.loadMovies();
    effect(() => {
      const id = this.cinemaId();
      const date = this.dayKey();
      this.reload();
      if (this.cinemasL.state().status !== 'ready') return;
      // Rạp chưa có cụm nào mở bán ⇒ lịch rỗng.
      untracked(() => this.scheduleL.run(() => (id ? this.fetchSchedule(id, date) : Promise.resolve({ showtimes: [], avail: new Map() }))));
    });
  }

  protected pickDay(d: Date | undefined): void {
    if (!d) return;
    this.pickedDay.set(vnDateKey(d));
    this.syncUrl();
  }

  protected pickTab(v: string | undefined): void {
    this.tab.set(v === 'soon' ? 'soon' : 'now');
  }

  protected pickCinema(id: string): void {
    this.pickedCum.set(id);
    this.syncUrl();
  }

  protected retry(): void {
    void this.tenantStore.ensure(); // lần đầu lỗi thì tải lại rạp
    if (this.cinemasL.state().status === 'error') this.loadCinemas();
    if (this.moviesL.state().status === 'error') this.loadMovies();
    if (this.scheduleL.state().status === 'error') this.reload.update((n) => n + 1);
  }

  private loadCinemas(): void {
    this.cinemasL.run(() => firstValueFrom(this.catalog.cinemas()));
  }

  private loadMovies(): void {
    this.moviesL.run(() => firstValueFrom(this.catalog.movies()));
  }

  private async fetchSchedule(cinemaId: string, date: string): Promise<Schedule> {
    const showtimes = await firstValueFrom(this.catalog.showtimes({ cinemaId, date }));
    const avail = await firstValueFrom(this.booking.availability(showtimes.map((s) => s.id)));
    return { showtimes, avail: availabilityMap(avail) };
  }

  private syncUrl(): void {
    // Chỉ đổi query: giữ vị trí cuộn (app cuộn về đầu ở mọi điều hướng).
    this.router.navigate([], { queryParams: { cum: this.cinemaId() ?? this.pickedCum(), ngay: this.dayKey() }, replaceUrl: true, scroll: 'manual' });
  }
}

function value<T>(s: LoadState<T>): T | undefined {
  return s.status === 'ready' ? s.value : undefined;
}
