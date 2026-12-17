import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import { IconName, ICONS } from './icons-data';

/** Biểu tượng nét Lucide trên chính thẻ svg. Mặc định chỉ trang trí; có label thì đọc được. */
@Directive({
  selector: 'svg[cbIcon]',
  host: {
    class: 'cb-icon',
    '[attr.width]': 'size()',
    '[attr.height]': 'size()',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    '[attr.stroke-width]': 'strokeWidth()',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    focusable: 'false',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label() ?? null',
    '[attr.aria-hidden]': 'label() ? null : "true"',
  },
})
export class IconDirective {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly strokeWidth = input(1.75);
  readonly label = input<string>();

  private readonly el = inject<ElementRef<SVGElement>>(ElementRef);

  constructor() {
    // Chuỗi SVG tĩnh trong repo; gán thẳng vì sanitizer của Angular xoá thẻ SVG.
    effect(() => {
      this.el.nativeElement.innerHTML = (ICONS as Record<string, string>)[this.name()] ?? '';
    });
  }
}
