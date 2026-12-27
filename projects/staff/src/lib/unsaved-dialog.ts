import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActionsSlotDirective, ButtonComponent, DialogComponent } from '@cinema/ui';
import { UnsavedChanges } from './unsaved-changes';

/** Hộp hỏi thay đổi chưa lưu, đặt một lần ở khung quản trị. */
@Component({
  selector: 'app-unsaved-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent],
  styles: ':host { display: contents; }',
  template: `
    @if (unsaved.asking()) {
      <cb-dialog tone="warning" icon="triangle-alert" title="Bạn có thay đổi chưa lưu" [description]="unsaved.text()" (dismiss)="unsaved.answer(false)">
        <ng-container cbActions>
          <button cbButton data-autofocus (click)="unsaved.answer(false)">Ở lại</button>
          <button cbButton variant="danger" (click)="unsaved.answer(true)">Rời trang</button>
        </ng-container>
      </cb-dialog>
    }
  `,
})
export class UnsavedDialogComponent {
  protected readonly unsaved = inject(UnsavedChanges);
}
