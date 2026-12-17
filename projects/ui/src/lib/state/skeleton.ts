import { Component, computed, input } from '@angular/core';

/** Khung xương giữ đúng bố cục khi đang tải. */
@Component({
  selector: 'cb-skeleton',
  styles: ':host { display: contents; }',
  template: `
    @if (lines(); as n) {
      <span class="cb-skel-lines" aria-hidden="true">
        @for (i of range(); track i) {
          <span class="cb-skel cb-skel--text" [style.width]="i === n - 1 ? '60%' : (width() ?? '100%')"></span>
        }
      </span>
    } @else {
      <span aria-hidden="true" class="cb-skel" [class]="'cb-skel--' + shape()"
        [style.width]="width() ?? (shape() === 'text' ? '100%' : null)"
        [style.height]="height() ?? null" [style.border-radius]="radius() ?? null"></span>
    }
  `,
})
export class SkeletonComponent {
  readonly shape = input<'text' | 'rect' | 'circle'>('text');
  readonly width = input<string>();
  readonly height = input<string>();
  readonly lines = input<number>();
  readonly radius = input<string>();

  protected readonly range = computed(() => Array.from({ length: this.lines() ?? 0 }, (_, i) => i));
}
