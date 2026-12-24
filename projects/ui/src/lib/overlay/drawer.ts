import { Component, contentChild, input, output } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { FooterSlotDirective } from '../slots';
import { ModalDirective } from './modal';

/** Ngăn kéo chi tiết trượt từ phải (quản trị). */
@Component({
  selector: 'cb-drawer',
  imports: [IconDirective, ModalDirective],
  styles: ':host { display: contents; }',
  template: `
    @if (open()) {
      <div class="cb-layer cb-drawer-layer" [class.cb-layer--contained]="contained()">
        <!-- detail > 1: cú thứ hai của lần bấm đúp nút mở. -->
        <div class="cb-scrim" (click)="$event.detail < 2 && dismiss.emit()" aria-hidden="true"></div>
        <aside cbModal [cbModalContained]="contained()" (cbModalDismiss)="dismiss.emit()"
          role="dialog" aria-modal="true" [attr.aria-label]="title()" class="cb-drawer" [style.width]="width() ?? null">
          <div class="cb-drawer__head">
            <div>
              <h2 class="cb-drawer__title">{{ title() }}</h2>
              @if (subtitle()) {
                <p class="cb-drawer__sub">{{ subtitle() }}</p>
              }
            </div>
            <button type="button" class="cb-iconbtn" aria-label="Đóng" (click)="dismiss.emit()"><svg cbIcon name="x" [size]="20"></svg></button>
          </div>
          <div class="cb-drawer__body"><ng-content /></div>
          @if (footer()) {
            <div class="cb-drawer__foot"><ng-content select="[cbFooter]" /></div>
          }
        </aside>
      </div>
    }
  `,
})
export class DrawerComponent {
  readonly open = input(true);
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly width = input<string>();
  readonly contained = input(false);
  readonly dismiss = output<void>();

  protected readonly footer = contentChild(FooterSlotDirective);
}
