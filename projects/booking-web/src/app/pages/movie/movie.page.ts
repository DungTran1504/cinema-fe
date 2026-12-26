import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Availability, BookingApi, CatalogApi, CinemaView, createLoader, LoadState, MovieView, ShowtimeView } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  availabilityOf,
  ButtonComponent,
  CinemaLogoComponent,
  DateStripComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  formatDayLabel,
  formatDuration,
  IconDirective,
  nextDays,
  PosterComponent,
  ShowtimeChipComponent,
  ShowtimeChipData,
  SkeletonComponent,
  TodayService,
  toRating,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { availabilityMap } from '../../shared/showtimes';
import { buildClusters, formatsOf, movieFacts, statusText } from './movie.model';

interface Schedule {
  byCinema: Record<string, ShowtimeView[]>;
  avail: Map<string, Availability>;
}

type View = { kind: 'loading' } | { kind: 'error'; offline: boolean } | { kind: 'notfound' } | { kind: 'ready' };

/** Màn 2 — Chi tiết phim: thông tin phim, lịch chiếu theo cụm × ngày. */
@Component({
  selector: 'app-movie-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    CinemaLogoComponent,
    DateStripComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconDirective,
    PosterComponent,
    ShowtimeChipComponent,
    SkeletonComponent,
  ],
  templateUrl: './movie.page.html',
  styleUrl: './movie.page.css',
})
export class MoviePage {
  /** Route param :id và query param ?ngay=YYYY-MM-DD. */
  readonly id = input.required<string>();
  readonly ngay = input<string>();

  private readonly catalog = inject(CatalogApi);
  private readonly booking = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly todaySvc = inject(TodayService);
  private readonly tenantStore = inject(TenantStore);
  protected readonly tenant = this.tenantStore.tenant;

  private readonly movieL = createLoader<MovieView>();
  private readonly cinemasL = createLoader<CinemaView[]>();
  private readonly scheduleL = createLoader<Schedule>();
  private readonly reloadMovie = signal(0);
  private readonly reloadSchedule = signal(0);

  // Chọn trên màn thì đổi ngay, không chờ router trả input mới.
  private readonly pickedDay = linkedSignal(() => this.ngay());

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

  protected readonly movie = computed(() => value(this.movieL.state()));
  protected readonly movieView = computed<View>(() => {
    const s = this.movieL.state();
    if (s.status === 'loading') return { kind: 'loading' };
    if (s.status === 'ready') return { kind: 'ready' };
    // id sai dạng UUID ⇒ backend trả 400, với khách cũng là không có phim này.
    return [400, 404].includes(s.error.status) ? { kind: 'notfound' } : { kind: 'error', offline: s.error.code === 'NETWORK' };
  });
  protected readonly status = computed(() => {
    const m = this.movie();
    return m ? statusText(m) : '';
  });
  protected readonly rating = computed(() => toRating(this.movie()?.ageRating));
  protected readonly meta = computed(() => {
    const m = this.movie();
    return m ? [formatDuration(m.durationMinutes, 'long'), m.genres[0]].filter(Boolean).join(' · ') : '';
  });

  /** Định dạng suy từ suất của ngày đang xem; lúc đang tải giữ giá trị cũ cho bảng khỏi nháy. */
  private readonly formats = linkedSignal<LoadState<Schedule>, string>({
    source: () => this.scheduleL.state(),
    computation: (s, prev) => (s.status === 'ready' ? formatsOf(Object.values(s.value.byCinema).flat()) : (prev?.value ?? '')),
  });
  protected readonly facts = computed(() => {
    const m = this.movie();
    return m ? movieFacts(m, this.formats()) : [];
  });

  /** API chỉ trả cụm đã từng mở bán. */
  protected readonly unopened = computed(() => value(this.cinemasL.state())?.length === 0);
  protected readonly clusters = computed(() => {
    const s = value(this.scheduleL.state());
    return s ? buildClusters(value(this.cinemasL.state()) ?? [], s.byCinema, s.avail, Date.now()) : [];
  });
  protected readonly scheduleView = computed<View>(() => {
    const states = [this.cinemasL.state(), this.scheduleL.state()];
    const err = states.find((s) => s.status === 'error');
    if (err?.status === 'error') return { kind: 'error', offline: err.error.code === 'NETWORK' };
    return states.some((s) => s.status === 'loading') ? { kind: 'loading' } : { kind: 'ready' };
  });

  protected readonly skeletons = [0, 1];

  constructor() {
    this.loadCinemas();
    effect(() => {
      const id = this.id();
      this.reloadMovie();
      untracked(() => this.movieL.run(() => firstValueFrom(this.catalog.movie(id))));
    });
    // Lịch tải song song với phim, không chờ phim về.
    effect(() => {
      const id = this.id();
      const date = this.dayKey();
      this.reloadSchedule();
      const cs = this.cinemasL.state();
      if (cs.status !== 'ready') return;
      untracked(() => this.scheduleL.run(() => this.fetchSchedule(cs.value, id, date)));
    });
  }

  protected pickDay(d: Date | undefined): void {
    if (!d) return;
    this.pickedDay.set(vnDateKey(d));
    // Chỉ đổi query: giữ vị trí cuộn (app cuộn về đầu ở mọi điều hướng).
    this.router.navigate([], { queryParams: { ngay: this.dayKey() }, replaceUrl: true, scroll: 'manual' });
  }

  /** Suất hết vé/ngừng bán vẽ bằng button bị tắt, không có link. */
  protected bookable(t: ShowtimeChipData): boolean {
    return !['soldout', 'closed'].includes(availabilityOf(t));
  }

  protected offline(v: View): boolean {
    return v.kind === 'error' && v.offline;
  }

  protected retry(): void {
    void this.tenantStore.ensure(); // lần đầu lỗi thì tải lại rạp
    if (this.movieL.state().status === 'error') this.reloadMovie.update((n) => n + 1);
    if (this.cinemasL.state().status === 'error') this.loadCinemas();
    if (this.scheduleL.state().status === 'error') this.reloadSchedule.update((n) => n + 1);
  }

  private loadCinemas(): void {
    this.cinemasL.run(() => firstValueFrom(this.catalog.cinemas()));
  }

  private async fetchSchedule(cinemas: CinemaView[], movieId: string, date: string): Promise<Schedule> {
    const lists = await Promise.all(cinemas.map((c) => firstValueFrom(this.catalog.showtimes({ cinemaId: c.id, date, movieId }))));
    const avail = await firstValueFrom(this.booking.availability(lists.flat().map((s) => s.id)));
    return { byCinema: Object.fromEntries(cinemas.map((c, i) => [c.id, lists[i]])), avail: availabilityMap(avail) };
  }
}

function value<T>(s: LoadState<T>): T | undefined {
  return s.status === 'ready' ? s.value : undefined;
}
