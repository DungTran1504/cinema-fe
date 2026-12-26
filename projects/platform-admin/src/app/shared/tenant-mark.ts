import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { contrast, IconDirective, initials, isHexColor, ON_DARK_TEXT, ON_LIGHT_TEXT } from '@cinema/ui';

/** Ô màu mang hai chữ đầu của tên rạp. Tên và màu do người ngoài đặt nên có thể là bất cứ gì. */
@Component({
  selector: 'app-tenant-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  host: {
    class: 'pf-tenant',
    'aria-hidden': 'true',
    '[style.background]': 'fill()',
    '[class.is-plain]': '!fill()',
    '[class.is-ink]': 'ink()',
    '[class.is-lg]': 'size() === "lg"',
  },
  styles: `
    :host(.is-ink) { color: var(--ink); }
    :host(.is-plain) { background: var(--surface-sunken); color: var(--ink-muted); }
    /* Cỡ ở đầu trang Chi tiết rạp (d5-Tenant). */
    :host(.is-lg) { width: 52px; height: 52px; border-radius: 14px; font-size: 18px; }
  `,
  template: `
    @if (text(); as t) {
      <ng-container>{{ t }}</ng-container>
    } @else {
      <svg cbIcon name="building-2" [size]="size() === 'lg' ? 24 : 16"></svg>
    }
  `,
})
export class TenantMarkComponent {
  readonly name = input.required<string>();
  readonly color = input<string | null>(null);
  readonly size = input<'sm' | 'lg'>('sm');

  /** Bỏ dấu câu, emoji trước: `initials` cắt theo đơn vị UTF-16 nên emoji sẽ gãy đôi. */
  protected readonly text = computed(() => initials(this.name().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()));
  protected readonly fill = computed(() => {
    const color = this.color();
    return color && isHexColor(color) ? color : null;
  });
  protected readonly ink = computed(() => {
    const fill = this.fill();
    return !!fill && contrast(fill, ON_DARK_TEXT) > contrast(fill, ON_LIGHT_TEXT);
  });
}
