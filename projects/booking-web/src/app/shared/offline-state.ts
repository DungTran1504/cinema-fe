import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { ActionsSlotDirective, ButtonComponent, ErrorStateComponent } from '@cinema/ui';

/** Mất kết nối mạng theo d2-Special-network: nút Thử lại là nút chính. */
@Component({
  selector: 'app-offline-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, ErrorStateComponent],
  host: { style: 'display: contents' },
  template: `
    <cb-error-state kind="offline">
      <button type="button" cbButton cbActions variant="primary" size="lg" icon="refresh-cw" (click)="retry.emit()">Thử lại</button>
    </cb-error-state>
  `,
})
export class OfflineStateComponent {
  readonly retry = output<void>();
}
