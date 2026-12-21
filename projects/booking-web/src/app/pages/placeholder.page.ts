import { Component, input } from '@angular/core';
import { EmptyStateComponent } from '@cinema/ui';

/** Trang tạm cho màn của bước sau. */
@Component({
  selector: 'app-placeholder-page',
  imports: [EmptyStateComponent],
  template: `
    <div class="fl">
      <cb-empty-state icon="clock" [title]="title()" [description]="'Màn này làm ở bước ' + step() + '.'" />
    </div>
  `,
})
export class PlaceholderPage {
  readonly title = input('');
  readonly step = input('');
}
