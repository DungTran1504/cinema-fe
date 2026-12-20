import { ChangeDetectionStrategy, Component, computed, contentChild, inject, input } from '@angular/core';
import { Router, RouterLink, UrlTree } from '@angular/router';
import { StatusBadgeComponent } from '../badge/status-badge';
import { formatDuration } from '../format/format';
import { AgeRatingComponent } from '../rating/age-rating';
import { Rating } from '../types';
import { PosterComponent } from './poster';
import { availabilityOf, ShowtimeAvailability, ShowtimeChipComponent } from './showtime-chip';

export interface ShowtimeChipData {
  id?: string;
  time: string;
  seatsLeft?: number;
  capacity?: number;
  status?: ShowtimeAvailability;
  href?: string;
}

export interface ShowtimeGroup {
  label: string;
  times: ShowtimeChipData[];
}

/** Thẻ phim dạng hàng (layout="row" của browse.jsx); nhãn ngày chiếu chiếu cb-status-badge vào. */
@Component({
  selector: 'cb-movie-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PosterComponent, AgeRatingComponent, ShowtimeChipComponent, RouterLink],
  host: { class: 'cb-movie', role: 'article' },
  template: `
    <div class="cb-movie__grid">
      <cb-poster [src]="poster()" [title]="title()" [hue]="hue()" [art]="art()" />
      <div>
        <h3 class="cb-movie__title">
          @if (link(); as l) {
            <a [routerLink]="l">{{ title() }}</a>
          } @else {
            {{ title() }}
          }
        </h3>
        <div class="cb-movie__meta">
          @if (rating(); as r) {
            <cb-age-rating [rating]="r" />
          }
          @if (duration(); as d) {
            <span>{{ durationText(d) }}</span>
          }
          @if (genre(); as g) {
            <span class="cb-movie__dot" aria-hidden="true"></span><span>{{ g }}</span>
          }
        </div>
        @if (badge()) {
          <div class="cb-movie__badge"><ng-content select="cb-status-badge" /></div>
        }
      </div>
      @if (groups().length) {
        <div class="cb-movie__times">
          @for (g of groups(); track g.label) {
            <div class="cb-movie__group" role="group" [attr.aria-label]="g.label">
              <span class="cb-movie__group-label">{{ g.label }}</span>
              <div class="cb-movie__chips">
                @for (t of g.times; track t.id ?? t.time) {
                  @if (t.link) {
                    <a cbShowtime [routerLink]="t.link" [time]="t.time" [seatsLeft]="t.seatsLeft" [capacity]="t.capacity" [status]="t.status"
                      [format]="g.label" [selected]="selectedTime() === t.time"></a>
                  } @else {
                    <button cbShowtime [time]="t.time" [seatsLeft]="t.seatsLeft" [capacity]="t.capacity" [status]="t.status"
                      [format]="g.label" [selected]="selectedTime() === t.time"></button>
                  }
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class MovieCardComponent {
  readonly title = input.required<string>();
  readonly rating = input<Rating>();
  readonly genre = input<string>();
  readonly duration = input<number>();
  readonly durationStyle = input<'short' | 'long'>('short');
  readonly poster = input<string | null>();
  readonly hue = input<number>();
  readonly art = input<number>();
  readonly href = input<string>();
  readonly showtimes = input<ShowtimeGroup[]>([]);
  readonly selectedTime = input<string>();

  private readonly router = inject(Router);
  protected readonly badge = contentChild(StatusBadgeComponent);

  /** href có query ("/phim/m1?ngay=…") đổi sang UrlTree để routerLink giữ nguyên query. */
  private tree(href: string | undefined): UrlTree | null {
    return href ? this.router.parseUrl(href) : null;
  }

  protected readonly link = computed(() => this.tree(this.href()));
  protected readonly groups = computed(() =>
    this.showtimes().map((g) => ({
      label: g.label,
      times: g.times.map((t) => {
        const off = ['soldout', 'closed'].includes(availabilityOf(t));
        return { ...t, link: off ? null : this.tree(t.href) };
      }),
    })),
  );

  protected durationText(d: number) {
    return formatDuration(d, this.durationStyle());
  }
}
