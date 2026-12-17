import { Component, contentChild, input } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';
import { ActionsSlotDirective } from '../slots';

/** Trạng thái trống, có bước tiếp chiếu qua [cbActions]. */
@Component({
  selector: 'cb-empty-state',
  imports: [IconDirective],
  host: { class: 'cb-state', '[class.cb-state--compact]': 'compact()' },
  template: `
    <span class="cb-state__icon"><svg cbIcon [name]="icon()" [size]="26"></svg></span>
    <h3 class="cb-state__title">{{ title() }}</h3>
    @if (description()) {
      <p class="cb-state__desc">{{ description() }}</p>
    }
    @if (actions()) {
      <div class="cb-state__actions"><ng-content select="[cbActions]" /></div>
    }
  `,
})
export class EmptyStateComponent {
  readonly icon = input<IconName>('film');
  readonly title = input.required<string>();
  readonly description = input<string>();
  readonly compact = input(false);

  protected readonly actions = contentChild(ActionsSlotDirective);
}
