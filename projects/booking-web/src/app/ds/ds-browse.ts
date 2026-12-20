import { Component, signal } from '@angular/core';
import {
  CinemaLogoComponent,
  DateStripComponent,
  MovieCardComponent,
  nextDays,
  PosterComponent,
  ShowtimeChipComponent,
  ShowtimeGroup,
  StatusBadgeComponent,
} from '@cinema/ui';

/** Mẫu nhóm duyệt phim trên /_ds (dữ liệu theo d2-Home). */
@Component({
  selector: 'app-ds-browse',
  imports: [CinemaLogoComponent, DateStripComponent, MovieCardComponent, PosterComponent, ShowtimeChipComponent, StatusBadgeComponent],
  template: `
    <section class="cbd-col">
      <h2 class="cbd-label">Duyệt phim</h2>
      <cb-date-strip [dates]="dates" [(value)]="day" label="Chọn ngày chiếu" />
      <div class="cbd-row">
        <button cbShowtime time="09:45" [seatsLeft]="112" [capacity]="207" format="2D · Phụ đề"></button>
        <button cbShowtime time="13:15" [seatsLeft]="6" [capacity]="207" format="2D · Phụ đề"></button>
        <button cbShowtime time="16:30" [seatsLeft]="0" format="2D · Phụ đề"></button>
        <button cbShowtime time="22:30" status="closed" format="2D · Phụ đề"></button>
        <button cbShowtime time="19:30" [seatsLeft]="97" [capacity]="207" [selected]="true"></button>
        <button cbShowtime time="21:45" [seatsLeft]="40" [capacity]="207" size="sm"></button>
      </div>
      <div class="cbd-row">
        @for (v of [0, 1, 2, 3]; track v) {
          <div style="width: 120px"><cb-poster title="Hành Tinh Cuối Cùng" [hue]="205" [art]="v" /></div>
        }
      </div>
      <div class="cbd-row">
        <cb-cinema-logo name="Rạp Mây Xanh" sub="Mây Xanh Quận 1" />
        <cb-cinema-logo name="Rạp Hải Đăng" size="sm" />
      </div>
      <cb-movie-card title="Hành Tinh Cuối Cùng" rating="T13" genre="Khoa học viễn tưởng" [duration]="128" href="/_ds" [showtimes]="groups" selectedTime="19:30" />
      <cb-movie-card title="Cuộc Đua Cuối Năm" rating="T16" genre="Hành động" [duration]="112">
        <cb-status-badge tone="info" icon="calendar">Khởi chiếu 19/12</cb-status-badge>
      </cb-movie-card>
    </section>
  `,
})
export class DsBrowse {
  protected readonly dates = nextDays(7);
  protected readonly day = signal<Date | undefined>(this.dates[0]);
  protected readonly groups: ShowtimeGroup[] = [
    {
      label: '2D · Phụ đề',
      times: [
        { time: '09:45', seatsLeft: 112, capacity: 207 },
        { time: '13:15', seatsLeft: 6, capacity: 207 },
        { time: '16:30', seatsLeft: 0 },
        { time: '19:30', seatsLeft: 97, capacity: 207, href: '/_ds' },
      ],
    },
    {
      label: '3D · Lồng tiếng',
      times: [
        { time: '14:00', seatsLeft: 64, capacity: 120 },
        { time: '20:15', seatsLeft: 9, capacity: 120 },
      ],
    },
  ];
}
