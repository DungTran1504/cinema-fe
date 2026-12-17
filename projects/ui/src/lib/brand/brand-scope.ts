import { DestroyRef, Directive, effect, ElementRef, inject, input, signal } from '@angular/core';
import { applyBrand, BrandTheme, clearBrand, themeMode } from './brand';

/** Bọc một vùng bằng màu thương hiệu của một rạp; không truyền brandMode thì theo theme của trang. */
@Directive({
  selector: '[cbBrandScope]',
  host: { class: 'cb-brand-scope', '[attr.data-brand]': 'cbBrandScope()' },
})
export class BrandScopeDirective {
  readonly cbBrandScope = input.required<string>();
  readonly brandMode = input<BrandTheme>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pageMode = signal(themeMode());

  constructor() {
    const watch = new MutationObserver(() => this.pageMode.set(themeMode()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    inject(DestroyRef).onDestroy(() => watch.disconnect());

    // Gỡ màu cũ trước: màu mới không hợp lệ thì vùng trở về màu mặc định.
    effect(() => {
      clearBrand(this.el);
      applyBrand(this.cbBrandScope(), this.brandMode() ?? this.pageMode(), this.el);
    });
  }
}
