import { Component, contentChild, input, output } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { FooterSlotDirective } from '../slots';
import { ModalDirective } from './modal';

/** Bảng trượt từ dưới lên (điện thoại). contained: nằm trong khung cha. */
@Component({
  selector: 'cb-bottom-sheet',
  imports: [IconDirective, ModalDirective],
  styles: ':host { display: contents; }',
  template: `
    @if (open()) {
      <div class="cb-layer cb-sheet-layer" [class.cb-layer--contained]="contained()">
        <div class="cb-scrim" (click)="dismiss.emit()" aria-hidden="true"></div>
        <div cbModal [cbModalContained]="contained()" (cbModalDismiss)="dismiss.emit()"
          role="dialog" aria-modal="true" [attr.aria-label]="title()" class="cb-sheet">
          <div class="cb-sheet__handle" aria-hidden="true"></div>
          <div class="cb-sheet__head">
            <h2 class="cb-sheet__title">{{ title() }}</h2>
            <button type="button" class="cb-iconbtn" aria-label="Đóng" (click)="dismiss.emit()"><svg cbIcon name="x" [size]="20"></svg></button>
          </div>
          <div class="cb-sheet__body"><ng-content /></div>
          @if (footer()) {
            <div class="cb-sheet__foot"><ng-content select="[cbFooter]" /></div>
          }
        </div>
      </div>
    }
  `,
})
export class BottomSheetComponent {
  readonly open = input(true);
  readonly title = input.required<string>();
  readonly contained = input(false);
  readonly dismiss = output<void>();

  protected readonly footer = contentChild(FooterSlotDirective);
}
