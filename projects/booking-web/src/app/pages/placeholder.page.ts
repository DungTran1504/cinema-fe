import { Component, input } from '@angular/core';
import { EmptyStateComponent, ErrorStateComponent } from '@cinema/ui';

/** Trang tạm: không tìm thấy rạp, rạp tạm ngưng, màn của bước sau. */
@Component({
  selector: 'app-placeholder-page',
  imports: [EmptyStateComponent, ErrorStateComponent],
  template: `
    <div class="fl" data-theme="dark">
      @switch (kind()) {
        @case ('notfound') {
          <cb-error-state kind="notfound" description="Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền»." />
        }
        @case ('paused') {
          <cb-empty-state icon="store" title="Rạp tạm ngưng bán vé online" />
        }
        @default {
          <cb-empty-state icon="clock" [title]="title()" [description]="'Màn này làm ở bước ' + step() + '.'" />
        }
      }
    </div>
  `,
})
export class PlaceholderPage {
  readonly kind = input<'notfound' | 'paused' | 'todo'>('todo');
  readonly title = input('');
  readonly step = input('');
}
