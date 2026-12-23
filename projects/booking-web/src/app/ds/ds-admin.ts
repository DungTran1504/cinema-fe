import { Component, signal } from '@angular/core';
import {
  AgeRatingComponent, BarChartComponent, BarDatum, CellDirective, DataTableComponent, EmptyStateComponent, OccupancyBarComponent,
  Rating, ScheduleTimelineComponent, StatCardComponent, StatPart, StatusBadgeComponent, TableColumn, TimelineRoom, TimelineShow, VndPipe,
} from '@cinema/ui';

interface ShowRow {
  id: string;
  time: string;
  movie: string;
  rating: Rating;
  room: string;
  format: string;
  sold: number;
  held: number;
  capacity: number;
  status: string;
  revenue: number;
}

const row = (time: string, movie: string, rating: Rating, room: string, format: string, sold: number, held: number, capacity: number, status: string, revenue: number): ShowRow => ({
  id: time + room, time, movie, rating, room, format, sold, held, capacity, status, revenue,
});

/** Phim mẫu: [tên, phút, màu]. */
const MOVIES: [string, number, number][] = [['Hành Tinh Cuối Cùng', 128, 1], ['Mùa Hè Ở Phố Cũ', 105, 5], ['Bóng Đêm Thứ Bảy', 98, 4], ['Biệt Đội Mèo Mây', 92, 6]];

const show = (roomId: string, movie: number, time: string, status: TimelineShow['status'] = 'on_sale', format = '2D'): TimelineShow => {
  const [title, duration, color] = MOVIES[movie];
  const [h, m] = time.split(':').map(Number);
  return { id: roomId + time, roomId, title, start: h * 60 + m, duration, color, status, format };
};

/** Mẫu nhóm quản trị trên /_ds (dữ liệu theo d4-Overview, d4-Schedule); luôn nền sáng vì app quản trị không có theme tối. */
@Component({
  selector: 'app-ds-admin',
  imports: [
    AgeRatingComponent, BarChartComponent, CellDirective, DataTableComponent, EmptyStateComponent, OccupancyBarComponent,
    ScheduleTimelineComponent, StatCardComponent, StatusBadgeComponent, VndPipe,
  ],
  styles: `
    .panel { padding: var(--space-6); border-radius: var(--radius-lg); background: var(--surface-sunken); color: var(--ink); }
    .stats { grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); }
    .charts { grid-template-columns: repeat(auto-fit, minmax(min(480px, 100%), 1fr)); }
    .card { min-width: 0; padding: var(--space-5); border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface-raised); }
    .movie { display: flex; align-items: center; gap: var(--space-2); font-weight: 600; }
  `,
  template: `
    <section class="cbd-col">
      <h2 class="cbd-label">Quản trị</h2>
      <div class="cbd-col panel" data-theme="light">
        <div class="cbd-grid stats">
          <cb-stat-card label="Doanh thu hôm nay" icon="banknote" value="48.650.000&nbsp;₫" [delta]="{ value: '12%', direction: 'up' }" hint="so với T7 tuần trước" />
          <cb-stat-card label="Vé đã bán" icon="ticket" value="612" [parts]="parts" />
          <cb-stat-card label="Tỉ lệ lấp đầy trung bình" icon="armchair" value="64%" [delta]="{ value: '3 điểm', direction: 'down' }" hint="12 suất đã chiếu và đang bán" />
          <cb-stat-card label="Suất đang mở bán" icon="calendar-clock" value="18" hint="6 hôm nay · 12 ngày mai" />
        </div>
        <div class="cbd-grid charts">
          <div class="card"><cb-bar-chart title="Doanh thu 7 ngày" [data]="week" [height]="236" /></div>
          <div class="card"><cb-bar-chart title="Rạp mới, chưa có doanh thu" [data]="emptyWeek" [height]="236" /></div>
        </div>
        <cb-data-table caption="Suất chiếu hôm nay" [columns]="columns" [rows]="rows" [rowKey]="rowKey">
          <ng-template cbCell="time" [cbCellOf]="rows" let-r><b>{{ r.time }}</b></ng-template>
          <ng-template cbCell="movie" [cbCellOf]="rows" let-r><span class="movie">{{ r.movie }}<cb-age-rating [rating]="r.rating" /></span></ng-template>
          <ng-template cbCell="occupancy" [cbCellOf]="rows" let-r><cb-occupancy-bar [sold]="r.sold" [held]="r.held" [capacity]="r.capacity" /></ng-template>
          <ng-template cbCell="status" [cbCellOf]="rows" let-r>
            @if (r.sold >= r.capacity) {
              <cb-status-badge tone="neutral" icon="ban">Hết vé</cb-status-badge>
            } @else {
              <cb-status-badge [status]="r.status" />
            }
          </ng-template>
          <ng-template cbCell="revenue" [cbCellOf]="rows" let-r>{{ r.revenue | vnd }}</ng-template>
        </cb-data-table>
        <cb-data-table caption="Bảng đang tải" [columns]="columns" [rows]="[]" [rowKey]="rowKey" [loading]="true" />
        <cb-data-table caption="Bảng trống" [columns]="columns" [rows]="[]" [rowKey]="rowKey">
          <cb-empty-state cbEmpty icon="calendar-clock" title="Hôm nay chưa có suất nào mở bán" [compact]="true" />
        </cb-data-table>
        <cb-schedule-timeline [rooms]="rooms" [shows]="shows" [selected]="selected()" (pick)="toggle($event.id)" (createAt)="create($event)" />
        <output>{{ created() }}</output>
      </div>
    </section>
  `,
})
export class DsAdmin {
  protected readonly parts: StatPart[] = [
    { label: 'Online', value: '418', series: 'online' },
    { label: 'Tại quầy', value: '194', series: 'counter' },
  ];
  protected readonly week: BarDatum[] = [
    { label: 'CN 6/12', online: 52_400_000, counter: 18_100_000 },
    { label: 'T2 7/12', online: 21_300_000, counter: 6_200_000 },
    { label: 'T3 8/12', online: 19_800_000, counter: 5_900_000 },
    { label: 'T4 9/12', online: 24_600_000, counter: 7_400_000 },
    { label: 'T5 10/12', online: 26_100_000, counter: 8_800_000 },
    { label: 'T6 11/12', online: 41_700_000, counter: 14_200_000 },
    { label: 'T7 12/12', online: 34_200_000, counter: 14_450_000 },
  ];
  protected readonly emptyWeek = this.week.map((d) => ({ ...d, online: 0, counter: 0 }));

  protected readonly columns: TableColumn[] = [
    { key: 'time', header: 'Giờ', width: '72px' },
    { key: 'movie', header: 'Phim' },
    { key: 'room', header: 'Phòng', width: '96px', muted: true },
    { key: 'format', header: 'Định dạng', width: '130px', muted: true },
    { key: 'occupancy', header: 'Lấp đầy', width: '240px' },
    { key: 'status', header: 'Trạng thái', width: '140px' },
    { key: 'revenue', header: 'Doanh thu', align: 'right', width: '130px' },
  ];
  protected readonly rows: ShowRow[] = [
    row('09:30', 'Biệt Đội Mèo Mây', 'P', 'Phòng 4', '2D Lồng tiếng', 82, 0, 120, 'closed', 6_150_000),
    row('10:15', 'Mùa Hè Ở Phố Cũ', 'P', 'Phòng 1', '2D Phụ đề', 54, 0, 90, 'closed', 4_050_000),
    row('13:00', 'Hành Tinh Cuối Cùng', 'T13', 'Phòng 3', '2D Phụ đề', 168, 0, 207, 'closed', 13_440_000),
    row('16:30', 'Hành Tinh Cuối Cùng', 'T13', 'Phòng 3', '2D Phụ đề', 207, 0, 207, 'closed', 16_935_000),
    row('19:30', 'Hành Tinh Cuối Cùng', 'T13', 'Phòng 3', '2D Phụ đề', 99, 8, 207, 'on_sale', 8_120_000),
    row('19:45', 'Mùa Hè Ở Phố Cũ', 'P', 'Phòng 1', '2D Lồng tiếng', 61, 4, 90, 'on_sale', 4_575_000),
    row('20:00', 'Bóng Đêm Thứ Bảy', 'T18', 'Phòng 2', '2D Phụ đề', 88, 3, 120, 'on_sale', 6_960_000),
    row('21:00', 'Hành Tinh Cuối Cùng', 'T13', 'Phòng 5', '3D Phụ đề', 140, 12, 384, 'on_sale', 11_480_000),
  ];
  protected readonly rowKey = (r: ShowRow) => r.id;

  protected readonly rooms: TimelineRoom[] = [
    { id: 'r1', name: 'Phòng 1', sub: '90 ghế' },
    { id: 'r2', name: 'Phòng 2', sub: '120 ghế' },
    { id: 'r3', name: 'Phòng 3', sub: '207 ghế' },
    { id: 'r4', name: 'Phòng 4', sub: '120 ghế' },
    { id: 'r5', name: 'Phòng 5', sub: '384 ghế · 3D' },
  ];
  protected readonly shows: TimelineShow[] = [
    show('r1', 1, '09:00'), show('r1', 3, '11:15'), show('r1', 1, '13:45'), show('r1', 3, '16:15', 'draft'), show('r1', 1, '18:30', 'draft'), show('r1', 2, '20:45', 'draft'),
    show('r2', 2, '10:00'), show('r2', 0, '12:30'), show('r2', 2, '15:00'), show('r2', 2, '22:30', 'draft'),
    show('r3', 0, '09:30'), show('r3', 0, '12:15'), show('r3', 0, '15:00'), show('r3', 0, '17:45'), show('r3', 0, '20:30'),
    show('r4', 3, '09:00', 'closed'), show('r4', 1, '11:00'), show('r4', 3, '13:30'), show('r4', 1, '15:45'), show('r4', 2, '20:00', 'draft'),
    show('r5', 0, '10:00', 'on_sale', '3D'), show('r5', 0, '12:45', 'on_sale', '3D'), show('r5', 0, '15:30', 'on_sale', '3D'), show('r5', 0, '18:15', 'on_sale', '3D'),
    show('r5', 0, '21:00', 'cancelled', '3D'),
  ];
  protected readonly selected = signal<ReadonlySet<string>>(new Set(['r116:15', 'r118:30', 'r120:45']));
  protected readonly created = signal('Bấm chỗ trống trên lịch để tạo suất.');

  protected toggle(id: string): void {
    if (this.shows.find((s) => s.id === id)?.status !== 'draft') return;
    this.selected.update((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected create(at: { roomId: string; start: number }): void {
    const time = `${String(Math.floor(at.start / 60)).padStart(2, '0')}:${String(at.start % 60).padStart(2, '0')}`;
    this.created.set(`Tạo suất ở ${this.rooms.find((r) => r.id === at.roomId)?.name} lúc ${time}`);
  }
}
