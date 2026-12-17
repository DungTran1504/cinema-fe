import { Component, computed, ElementRef, inject, input } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';

/** Nút bấm trên chính thẻ button/a. Điều hướng dùng <a cbButton>; loading/disabled chỉ dùng trên <button>. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- gắn lên thẻ gốc để giữ ngữ nghĩa button/a
  selector: 'button[cbButton], a[cbButton]',
  imports: [IconDirective],
  host: {
    class: 'cb-btn',
    '[class]': 'variantClasses()',
    '[class.cb-btn--block]': 'block()',
    '[class.cb-btn--icon]': 'iconOnly()',
    '[attr.type]': 'isButton ? type() : null',
    '[attr.disabled]': 'isButton && (disabled() || loading()) ? "" : null',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
  template: `
    @if (loading()) {
      <svg cbIcon name="loader-circle" [size]="iconSize()" class="cb-spin"></svg>
    } @else if (icon(); as name) {
      <svg cbIcon [name]="name" [size]="iconSize()"></svg>
    }
    @if (!iconOnly()) {
      <span class="cb-btn__label"><ng-content /></span>
    }
    @if (iconRight(); as name) {
      <svg cbIcon [name]="name" [size]="iconSize()"></svg>
    }
    @if (shortcut()) {
      <span class="cb-btn__shortcut"><kbd class="cb-kbd">{{ shortcut() }}</kbd></span>
    }
  `,
})
export class ButtonComponent {
  readonly variant = input<'primary' | 'secondary' | 'ghost' | 'danger'>('secondary');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly icon = input<IconName>();
  readonly iconRight = input<IconName>();
  readonly shortcut = input<string>();
  readonly loading = input(false);
  readonly block = input(false);
  readonly iconOnly = input(false);
  readonly disabled = input(false);
  readonly type = input<'button' | 'submit' | 'reset'>('button');

  protected readonly isButton = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.tagName === 'BUTTON';
  protected readonly variantClasses = computed(() => `cb-btn--${this.variant()} cb-btn--${this.size()}`);
  protected readonly iconSize = computed(() => (this.size() === 'xl' ? 24 : this.size() === 'sm' ? 16 : 18));
}
