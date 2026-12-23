import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DayRevenue, ReportApi, ReportShowtime, ReportSummary, RoomView, ServerClock, ShowtimeView, StaffApi } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  BarChartComponent,
  ButtonComponent,
  CellDirective,
  DataTableComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  formatLongDate,
  formatTime,
  IconDirective,
  IconName,
  OccupancyBarComponent,
  parseVnDateKey,
  SkeletonComponent,
  StatCardComponent,
  StatusBadgeComponent,
  TableColumn,
  Tone,
  toRating,
  vnDateKey,
  VndPipe,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { LiveData } from '../../shared/live-data';
import { pollWhileVisible } from '../../shared/poll';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { attention, chartData, kpis, showFormat, showStatus, sortShows, toCsv } from './overview.model';

const POLL_MS = 15_000;
const DAY_MS = 86_400_000;

const COLUMNS: TableColumn[] = [
  { key: 'time', header: 'Giờ', width: '72px' },
  { key: 'movie', header: 'Phim' },
  { key: 'room', header: 'Phòng', width: '96px', muted: true },
  { key: 'format', header: 'Định dạng', width: '130px', muted: true },
  // 240px ở 1440 như bản mẫu, màn hẹp hơn thì nhường chỗ cho tên phim.
  { key: 'fill', header: 'Lấp đầy', width: 'clamp(130px, calc(25vw - 120px), 240px)' },
  { key: 'status', header: 'Trạng thái', width: '140px' },
  { key: 'revenue', header: 'Doanh thu', width: '130px', align: 'right' },
];

const ISSUE_ICONS: Partial<Record<Tone, IconName>> = { danger: 'triangle-alert', warning: 'pencil', neutral: 'ban' };

/** Số liệu trong ngày và 7 ngày, luôn cùng cụm và cùng `date`. */
interface Report {
  date: string;
  summary: ReportSummary;
  week: DayRevenue[];
}

const nextDay = (dateKey: string) => vnDateKey(new Date(parseVnDateKey(dateKey)!.getTime() + DAY_MS));

/** Tổng quan của một cụm: số liệu hôm nay, doanh thu 7 ngày, việc cần chú ý, suất chiếu. */
@Component({
  selector: 'app-overview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    BarChartComponent,
    ButtonComponent,
    CellDirective,
    DataTableComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
    OccupancyBarComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatCardComponent,
    StatusBadgeComponent,
    VndPipe,
  ],
  templateUrl: './overview.page.html',
  styleUrl: './overview.page.css',
})
export class OverviewPage {
  private readonly reports = inject(ReportApi);
  private readonly staff = inject(StaffApi);
  private readonly clock = inject(ServerClock);
  protected readonly cinema = inject(RapStore).cinema;
  private readonly cinemaId = computed(() => this.cinema()?.id);
  private readonly day = signal(this.today());
  private readonly tomorrowKey = computed(() => nextDay(this.day()));
  /** Đứng trước LiveData: qua 0 giờ thì nhịp hỏi ngay sau đó đã theo ngày mới. */
  private readonly stopDay = pollWhileVisible(() => {
    if (this.today() === this.day()) return;
    this.day.set(this.today());
    this.open();
  }, POLL_MS);

  protected readonly live = new LiveData<Report>((key) => this.load(key), POLL_MS);
  // Ít đổi nên không hỏi theo nhịp 15 giây; hiện lại tab thì hỏi lại.
  private readonly tomorrow = new LiveData<ShowtimeView[]>((key) => {
    const [cinemaId, date] = key.split('|');
    return firstValueFrom(this.staff.showtimes({ cinemaId, date }));
  }, DAY_MS);
  private readonly rooms = new LiveData<RoomView[]>((cinemaId) => firstValueFrom(this.staff.rooms(cinemaId)), DAY_MS);

  protected readonly data = this.live.data;
  protected readonly kpis = computed(() => kpis(this.data()!.summary));
  protected readonly chart = computed(() => chartData(this.data()!.week));
  protected readonly shows = computed(() => sortShows(this.data()?.summary.showtimes ?? []));
  protected readonly issues = computed(() => {
    const d = this.data()!;
    const next = nextDay(d.date);
    // Vừa qua 0 giờ thì danh sách đang có có thể chưa phải của ngày mai.
    const tomorrow = next === this.tomorrowKey() ? this.tomorrow.data() : undefined;
    return attention(d.summary, tomorrow ?? [], this.rooms.data() ?? [], next).map((a) => ({ ...a, icon: ISSUE_ICONS[a.tone] ?? 'circle-alert' }));
  });
  /** Đã xem đủ suất ngày mai và phòng chưa, để không báo nhầm là hết việc. */
  protected readonly checked = computed(() => {
    if (this.tomorrow.data() && this.rooms.data()) return 'done';
    return this.tomorrow.error() || this.rooms.error() ? 'failed' : 'loading';
  });

  protected readonly sub = computed(() => {
    const [name, d, at] = [this.cinema()?.name, this.data(), this.live.at()];
    if (!name) return '';
    if (d && at) return `${name} · ${formatLongDate(parseVnDateKey(d.date)!)} · cập nhật lúc ${formatTime(new Date(at))}`;
    return this.live.status() === 'loading' ? 'Đang tải số liệu hôm nay…' : `${name} · hôm nay`;
  });
  protected readonly failure = computed(() => {
    const e = this.live.error();
    if (e?.code === 'NETWORK') return { kind: 'offline' } as const;
    if (e?.status === 403)
      return {
        kind: 'forbidden',
        description: 'Tài khoản của bạn chưa được cấp quyền xem báo cáo doanh thu của cụm này. Liên hệ chủ rạp nếu bạn cần quyền này.',
      } as const;
    const server = !!e && e.status >= 500;
    return {
      kind: 'error',
      description: server ? `Máy chủ không phản hồi khi tải số liệu (mã lỗi ${e.status}). Dữ liệu của bạn không bị ảnh hưởng.` : undefined,
    } as const;
  });

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (s: ReportShowtime) => s.showtimeId;
  protected readonly showStatus = showStatus;
  protected readonly showFormat = showFormat;
  protected readonly toRating = toRating;

  constructor() {
    inject(DestroyRef).onDestroy(this.stopDay);
    effect(() => {
      this.cinemaId();
      untracked(() => this.open());
    });
  }

  protected time(s: ReportShowtime): string {
    return formatTime(new Date(s.startsAt));
  }

  protected download(): void {
    const [cinema, d] = [this.cinema(), this.data()];
    if (!cinema || !d) return;
    const url = URL.createObjectURL(new Blob([toCsv(cinema.name, d.date, d.summary, d.week)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Báo cáo ${cinema.name} ${d.date}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  private open(): void {
    const id = this.cinemaId();
    if (!id) return;
    this.live.open(`${id}|${this.day()}`);
    this.tomorrow.open(`${id}|${this.tomorrowKey()}`);
    this.rooms.open(id);
  }

  private today(): string {
    return vnDateKey(new Date(Date.now() + this.clock.offsetMs));
  }

  private async load(key: string): Promise<Report> {
    const [cinemaId, date] = key.split('|');
    const ask = (d: string) => firstValueFrom(this.reports.summary(cinemaId, d));
    const [summary, week] = await Promise.all([ask(date), firstValueFrom(this.reports.revenue7d(cinemaId))]);
    // "Hôm nay" của 7 ngày do server tính: hỏi đúng lúc 0 giờ thì hai phần có thể lệch ngày.
    const today = week.at(-1)?.date ?? date;
    const report = { date: today, week, summary: today === date ? summary : await ask(today) };
    // Hỏi được rồi mà phần phụ còn lỗi thì hỏi lại theo cùng nhịp.
    for (const part of [this.tomorrow, this.rooms]) if (part.error()) void part.reload();
    return report;
  }
}
