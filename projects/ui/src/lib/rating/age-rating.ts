import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Rating } from '../types';

/** Mã phân loại từ API; giá trị lạ ⇒ "P" */
export function toRating(s: string | null | undefined): Rating {
  return s && s in RATINGS ? (s as Rating) : 'P';
}

export const RATINGS: Record<Rating, { short: string; text: string }> = {
  P: { short: 'Mọi lứa tuổi', text: 'Phim được phổ biến đến người xem ở mọi độ tuổi.' },
  K: { short: 'Dưới 13 tuổi, có người giám hộ', text: 'Phim được phổ biến đến người xem dưới 13 tuổi khi xem cùng cha, mẹ hoặc người giám hộ.' },
  T13: { short: 'Từ đủ 13 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 13 tuổi trở lên.' },
  T16: { short: 'Từ đủ 16 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 16 tuổi trở lên.' },
  T18: { short: 'Từ đủ 18 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 18 tuổi trở lên.' },
};

let uid = 0;

/** Phân loại tuổi P/K/T13/T16/T18, có chú giải khi bấm/chạm/Tab. */
@Component({
  selector: 'cb-age-rating',
  styles: ':host { display: contents; }',
  template: `
    <ng-template #badge>
      <span class="cb-rating" [class]="'cb-rating--' + rating().toLowerCase()" [class.cb-rating--lg]="size() === 'lg'"
        [attr.role]="tooltip() ? 'button' : null" [attr.tabindex]="tooltip() ? 0 : null"
        [attr.aria-describedby]="tooltip() ? id : null" [attr.aria-label]="'Phân loại ' + rating()"
        [attr.data-open]="open() ? '' : null"
        (click)="open.set(!open())" (blur)="open.set(false)" (keydown.escape)="open.set(false)"
        >{{ rating() }}
        @if (tooltip()) {
          <span role="tooltip" class="cb-tip" [id]="id"><strong>{{ rating() }} · {{ info().short }}</strong>{{ info().text }}</span>
        }
      </span>
    </ng-template>
    @if (showText()) {
      <span class="cb-rating-desc"><ng-container [ngTemplateOutlet]="badge" />{{ info().short }}</span>
    } @else {
      <ng-container [ngTemplateOutlet]="badge" />
    }
  `,
  imports: [NgTemplateOutlet],
})
export class AgeRatingComponent {
  readonly rating = input<Rating>('P');
  readonly size = input<'md' | 'lg'>('md');
  readonly showText = input(false);
  readonly tooltip = input(true);

  protected readonly id = `cb-rt${++uid}`;
  protected readonly open = signal(false);
  protected readonly info = computed(() => RATINGS[this.rating()] ?? RATINGS.P);
}
