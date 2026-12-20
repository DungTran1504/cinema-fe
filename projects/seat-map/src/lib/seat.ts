import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconDirective, IconName } from '@cinema/ui';
import { SeatData, SeatMapMode } from './model';
import { seatAriaLabel } from './room';

/** Một ô ghế: hình trước màu sau. Click/keydown/focus nghe trực tiếp trên thẻ button. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  // eslint-disable-next-line @angular-eslint/component-selector -- gắn lên thẻ button để giữ ngữ nghĩa
  selector: 'button[cbSeat]',
  imports: [IconDirective],
  host: {
    type: 'button',
    class: 'cb-seat',
    '[class]': 'classes()',
    '[attr.data-seat]': 'seat().id',
    '[attr.aria-label]': 'label() || ariaLabel()',
    '[attr.aria-pressed]': 'mode() !== "editor" ? seat().status === "mine" : null',
    '[attr.aria-disabled]': 'off() ? "true" : null',
  },
  template: `
    @if (showVip()) {
      <svg cbIcon name="star" [size]="size() === 'lg' ? 11 : 9" [strokeWidth]="2.5" class="cb-seat__vip"></svg>
    }
    @switch (content()) {
      @case ('num') {
        <span class="cb-seat__num">{{ seat().number }}</span>
      }
      @case ('x') {
        <svg cbIcon name="x" [size]="isz() - 2" [strokeWidth]="2.5"></svg>
      }
      @case ('mine') {
        @if (size() === 'lg') {
          <span class="cb-seat__num">{{ seat().number }}</span>
          <svg cbIcon name="check" [size]="10" [strokeWidth]="3.5" class="cb-seat__corner"></svg>
        } @else {
          <svg cbIcon name="check" [size]="size() === 'sm' ? 12 : 16" [strokeWidth]="3"></svg>
        }
      }
      @case ('held') {
        <svg cbIcon [name]="heldIcon()" [size]="isz()" [strokeWidth]="2.25"></svg>
      }
    }
  `,
})
export class SeatComponent {
  readonly seat = input.required<SeatData>();
  readonly price = input<number>();
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly mode = input<SeatMapMode>('customer');
  readonly flash = input(false);
  readonly shake = input(false);
  readonly selected = input(false);
  readonly label = input<string>();

  protected readonly isz = computed(() => (this.size() === 'lg' ? 16 : this.size() === 'sm' ? 11 : 14));
  protected readonly off = computed(() => {
    const st = this.seat().status;
    return st !== 'available' && st !== 'mine' && this.mode() !== 'editor';
  });
  protected readonly ariaLabel = computed(() => seatAriaLabel(this.seat(), this.price(), this.mode()));
  protected readonly showVip = computed(
    () => this.seat().type === 'vip' && (this.seat().status === 'available' || this.mode() === 'editor'),
  );
  protected readonly content = computed<'num' | 'x' | 'mine' | 'held' | null>(() => {
    const st = this.seat().status;
    if (this.mode() === 'editor') return st === 'blocked' ? 'x' : 'num';
    if (st === 'available') return 'num';
    if (st === 'mine') return 'mine';
    if (st === 'held') return 'held';
    if (st === 'blocked') return 'x';
    return null;
  });
  protected readonly heldIcon = computed<IconName>(() =>
    this.mode() === 'cashier' ? (this.seat().heldBy === 'counter' ? 'store' : 'globe') : 'clock',
  );
  protected readonly classes = computed(() => {
    const { type, status } = this.seat();
    const c = ['cb-seat--' + this.size()];
    if (type !== 'standard') c.push('cb-seat--' + type);
    if (this.mode() === 'editor') {
      c.push('cb-seat--editor');
      if (status === 'blocked') c.push('cb-seat--blocked');
    } else c.push('cb-seat--' + status);
    if (this.flash()) c.push('cb-seat--flash');
    if (this.shake()) c.push('cb-seat--shake');
    if (this.selected()) c.push('cb-seat--sel');
    return c.join(' ');
  });
}
