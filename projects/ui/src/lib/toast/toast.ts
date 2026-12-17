import { Component, computed, input, output } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';
import { Tone } from '../types';

const TOAST_ICON: Record<Tone, IconName> = { neutral: 'info', info: 'info', success: 'circle-check', warning: 'triangle-alert', danger: 'circle-alert', brand: 'info' };

/** Một thông báo nhanh (trình bày); thời gian tự ẩn do ToastService lo. */
@Component({
  selector: 'cb-toast',
  imports: [IconDirective],
  host: {
    class: 'cb-toast',
    '[class]': '"cb-toast--" + tone()',
    '[attr.role]': 'tone() === "danger" ? "alert" : "status"',
  },
  template: `
    <span class="cb-toast__icon"><svg cbIcon [name]="icon() ?? defaultIcon()" [size]="20"></svg></span>
    <div class="cb-toast__body">
      @if (title()) {
        <span class="cb-toast__title">{{ title() }}</span>
      }
      @if (message()) {
        <span class="cb-toast__msg">{{ message() }}</span>
      }
    </div>
    @if (action()) {
      <button type="button" class="cb-toast__action" (click)="actionClick.emit()">{{ action() }}</button>
    }
    <button type="button" class="cb-iconbtn" aria-label="Đóng" (click)="dismiss.emit()"><svg cbIcon name="x" [size]="20"></svg></button>
  `,
})
export class ToastComponent {
  readonly tone = input<Tone>('neutral');
  readonly icon = input<IconName>();
  readonly title = input<string>();
  readonly message = input<string>();
  readonly action = input<string>();
  readonly actionClick = output<void>();
  readonly dismiss = output<void>();

  protected readonly defaultIcon = computed(() => TOAST_ICON[this.tone()]);
}
