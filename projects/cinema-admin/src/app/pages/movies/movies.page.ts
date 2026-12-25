import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MovieStats, MovieView, StaffApi } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  ButtonComponent,
  CellDirective,
  DataTableComponent,
  DurationPipe,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  formatDateKey,
  PosterComponent,
  RATINGS,
  SkeletonComponent,
  StatusBadgeComponent,
  TableColumn,
  TabsComponent,
  toRating,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { filterMovies, MOVIE_STATUS, MovieFilter, movieLine, movieTabs } from './movies.model';

const POLL_MS = 60_000;
const KEY = 'phim';

const COLUMNS: TableColumn[] = [
  { key: 'title', header: 'Phim' },
  { key: 'rating', header: 'Phân loại', width: '110px' },
  { key: 'duration', header: 'Thời lượng', width: '140px' },
  { key: 'release', header: 'Khởi chiếu', width: '130px' },
  { key: 'week', header: 'Suất tuần này', width: '130px', align: 'right' },
  { key: 'status', header: 'Trạng thái', width: '150px' },
  { key: 'action', header: 'Thao tác', srHeader: true, width: '90px', align: 'right' },
];

/** Danh sách phim của cả rạp: lọc theo trạng thái, phân loại tuổi, tìm không dấu. */
@Component({
  selector: 'app-movies-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    CellDirective,
    DataTableComponent,
    DurationPipe,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    LiveIndicatorComponent,
    PosterComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
    TabsComponent,
  ],
  templateUrl: './movies.page.html',
  styleUrl: './movies.page.css',
})
export class MoviesPage {
  private readonly staff = inject(StaffApi);
  protected readonly tenant = inject(RapStore).tenant;

  protected readonly live = new LiveData<MovieView[]>(() => firstValueFrom(this.staff.movies()), POLL_MS);
  // Hỏi riêng: số suất lỗi hoặc treo không giữ chân danh sách.
  private readonly stats = new LiveData<MovieStats[]>(() => firstValueFrom(this.staff.movieStats()), POLL_MS);

  protected readonly data = this.live.data;
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'danh sách phim'));

  protected readonly status = signal<MovieFilter['status']>('all');
  protected readonly text = signal('');
  protected readonly rating = signal('all');
  protected readonly tabs = computed(() => movieTabs(this.data() ?? []));
  protected readonly rows = computed(() => filterMovies(this.data() ?? [], { status: this.status(), text: this.text(), rating: this.rating() }));
  /** Riêng số suất lỗi thì bỏ số cũ; cả trang mất kết nối thì giữ, vì đã báo là bản cũ. */
  private readonly week = computed(() => {
    const stats = this.stats.error() && !this.live.error() ? undefined : this.stats.data();
    return new Map(stats?.map((s) => [s.movieId, s.weekShows]));
  });

  protected readonly columns = COLUMNS;
  protected readonly ratings = Object.keys(RATINGS);
  protected readonly rowKey = (m: MovieView) => m.id;
  protected readonly badge = MOVIE_STATUS;
  protected readonly line = movieLine;
  protected readonly toRating = toRating;

  constructor() {
    this.live.open(KEY);
    this.stats.open(KEY);
  }

  protected reload(): void {
    void this.live.reload();
    void this.stats.reload();
  }

  protected pickTab(value: string | undefined): void {
    this.status.set(value as MovieFilter['status']);
  }

  protected release(m: MovieView): string {
    return formatDateKey(m.releaseDate) || '—';
  }

  protected weekShows(m: MovieView): number | string {
    return this.week().get(m.id) || '—';
  }
}
