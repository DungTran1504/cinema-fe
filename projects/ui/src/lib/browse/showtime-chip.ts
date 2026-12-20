import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input } from '@angular/core';
import { IconDirective } from '../icon/icon';

export type ShowtimeAvailability = 'available' | 'low' | 'soldout' | 'closed';

interface ChipInfo {
  status?: ShowtimeAvailability;
  seatsLeft?: number;
  capacity?: number;
}

export function availabilityOf({ status, seatsLeft, capacity }: ChipInfo): ShowtimeAvailability {
  if (status) return status;
  if (seatsLeft == null) return 'available';
  if (seatsLeft <= 0) return 'soldout';
  if (seatsLeft <= 10 || (capacity && seatsLeft / capacity <= 0.15)) return 'low';
  return 'available';
}

function metaOf(st: ShowtimeAvailability, seatsLeft?: number, format?: string): string {
  if (st === 'soldout') return 'Hết vé';
  if (st === 'closed') return 'Ngừng bán';
  if (st === 'low') return 'Sắp hết';
  return seatsLeft != null ? `còn ${seatsLeft} ghế` : (format ?? '');
}

/** "Suất 19:30, 2D · Phụ đề, còn 97 ghế" */
export function showtimeAriaLabel(o: ChipInfo & { time: string; format?: string }): string {
  const st = availabilityOf(o);
  return `Suất ${o.time}${o.format ? ', ' + o.format : ''}, ${st === 'low' ? `sắp hết, còn ${o.seatsLeft} ghế` : metaOf(st, o.seatsLeft, o.format)}`;
}

/** Chip giờ chiếu trên chính thẻ a/button. Suất hết vé/ngừng bán: trang luôn dùng button (bị tắt). */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- gắn lên thẻ gốc để giữ ngữ nghĩa a/button
  selector: 'a[cbShowtime], button[cbShowtime]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  host: {
    class: 'cb-showtime',
    '[class]': 'classes()',
    '[attr.aria-label]': 'ariaLabel()',
    '[attr.type]': 'isButton ? "button" : null',
    '[attr.disabled]': 'isButton && off() ? "" : null',
    '[attr.aria-pressed]': 'isButton ? selected() : null',
    '[attr.aria-current]': '!isButton && selected() ? "true" : null',
  },
  template: `<span class="cb-showtime__time">{{ time() }}</span><span class="cb-showtime__meta"
      >@if (st() === 'low') {<svg cbIcon name="triangle-alert" [size]="13" [strokeWidth]="2.25"></svg>}{{ meta() }}</span
    >`,
})
export class ShowtimeChipComponent {
  readonly time = input.required<string>();
  readonly seatsLeft = input<number>();
  readonly capacity = input<number>();
  readonly status = input<ShowtimeAvailability>();
  readonly format = input<string>();
  readonly selected = input(false);
  readonly size = input<'md' | 'sm'>('md');

  protected readonly isButton = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.tagName === 'BUTTON';
  protected readonly st = computed(() => availabilityOf({ status: this.status(), seatsLeft: this.seatsLeft(), capacity: this.capacity() }));
  protected readonly off = computed(() => this.st() === 'soldout' || this.st() === 'closed');
  protected readonly meta = computed(() => metaOf(this.st(), this.seatsLeft(), this.format()));
  protected readonly ariaLabel = computed(() =>
    showtimeAriaLabel({ time: this.time(), seatsLeft: this.seatsLeft(), capacity: this.capacity(), status: this.status(), format: this.format() }),
  );
  protected readonly classes = computed(() => `cb-showtime--${this.st()}${this.size() === 'sm' ? ' cb-showtime--sm' : ''}`);
}
