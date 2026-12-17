import { Component, input, model } from '@angular/core';
import { IconDirective } from '../icon/icon';

/** Công tắc có tác dụng ngay, trên chính thẻ button. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- gắn lên thẻ button gốc
  selector: 'button[cbSwitch]',
  imports: [IconDirective],
  host: {
    class: 'cb-switch',
    type: 'button',
    role: 'switch',
    '[attr.aria-checked]': 'checked()',
    '(click)': 'checked.set(!checked())',
  },
  template: `
    <span class="cb-switch__track"
      ><span class="cb-switch__thumb">
        @if (checked()) {
          <svg cbIcon name="check" [size]="11" [strokeWidth]="3"></svg>
        }
      </span></span
    >
    @if (label() || description()) {
      <span class="cb-switch__text">
        @if (label()) {
          <span class="cb-switch__label">{{ label() }}</span>
        }
        @if (description()) {
          <span class="cb-switch__desc">{{ description() }}</span>
        }
      </span>
    }
  `,
})
export class SwitchComponent {
  readonly checked = model(false);
  readonly label = input<string>();
  readonly description = input<string>();
}
