import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Thanh lấp đầy: ghế đã bán và đang giữ trên sức chứa. */
@Component({
  selector: 'cb-occupancy-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: contents; }',
  template: `
    <div class="cb-occ" [class.cb-occ--lg]="size() === 'lg'">
      <div class="cb-occ__bar" role="img" [attr.aria-label]="label()">
        <span class="cb-occ__sold" [style.width]="width(sold())"></span><span class="cb-occ__held" [style.width]="width(held())"></span>
      </div>
      @if (showText()) {
        <div class="cb-occ__text">
          <span><b>{{ percent() }}%</b> · {{ sold() }}/{{ capacity() }}</span>
          @if (held() > 0) {
            <span>{{ held() }} đang giữ</span>
          }
        </div>
      }
    </div>
  `,
})
export class OccupancyBarComponent {
  readonly sold = input.required<number>();
  readonly held = input(0);
  readonly capacity = input.required<number>();
  readonly size = input<'md' | 'lg'>('md');
  readonly showText = input(true);

  protected readonly label = computed(
    () => `Đã bán ${this.sold()}, đang giữ ${this.held()}, còn trống ${this.capacity() - this.sold() - this.held()} trên ${this.capacity()} ghế`,
  );
  protected readonly percent = computed(() => Math.round(this.share(this.sold())));

  protected width(n: number): string {
    return `${Math.min(100, this.share(n))}%`;
  }

  /** Sức chứa 0 (suất chưa có ghế) thì 0, không chia cho 0. */
  private share(n: number): number {
    return this.capacity() > 0 ? (n / this.capacity()) * 100 : 0;
  }
}
