import { ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { IssuedStaff } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective } from '@cinema/ui';

/** Mật khẩu tạm vừa cấp, server chỉ trả một lần: nơi mở hộp phải bỏ `staff` ngay khi đóng. */
@Component({
  selector: 'app-temp-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective],
  styles: `
    :host { display: contents; }
    .tp { gap: 8px; }
    .tp-row { gap: 8px; }
    .tp-box { flex: 1; min-width: 0; }
  `,
  template: `
    <cb-dialog icon="lock" [title]="'Mật khẩu tạm của ' + staff().name" [description]="'Gửi cho ' + to() + ' cùng email đăng nhập ' + staff().email + '. Mật khẩu có hiệu lực 48 giờ.'"
      [backdropDismiss]="false" (dismiss)="dismiss.emit()">
      <div class="ad-col tp">
        <div class="ad-row tp-row">
          <cb-text-field class="tp-box">
            <input #box cbInput [mono]="true" type="text" readonly autocomplete="off" spellcheck="false" aria-label="Mật khẩu tạm" [value]="staff().tempPassword ?? ''" (focus)="box.select()" />
          </cb-text-field>
          <button cbButton data-autofocus icon="copy" (click)="copy()">Sao chép</button>
        </div>
        <span class="ad-cap" role="status">{{ said() }}</span>
        <span>Mật khẩu này chỉ hiện một lần. Đóng rồi mà quên thì cấp lại mật khẩu khác.</span>
      </div>
      <button cbButton cbActions variant="primary" (click)="dismiss.emit()">Đóng</button>
    </cb-dialog>
  `,
})
export class TempPasswordComponent {
  readonly staff = input.required<IssuedStaff>();
  /** Người nhận mật khẩu. */
  readonly to = input('nhân viên');
  readonly dismiss = output<void>();

  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  protected readonly said = signal('');

  protected async copy(): Promise<void> {
    const box = this.box().nativeElement;
    try {
      await navigator.clipboard.writeText(box.value);
      this.said.set('Đã sao chép');
    } catch {
      box.focus();
      box.select();
      this.said.set('Trình duyệt không cho sao chép. Mật khẩu đã được bôi chọn, bạn tự chép nhé.');
    }
  }
}
