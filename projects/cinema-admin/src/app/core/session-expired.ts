import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ActionsSlotDirective, ButtonComponent, DialogComponent } from '@cinema/ui';
import { SessionStore } from './session.store';

/** Hộp thoại hết phiên, đặt một lần trong App; đăng nhập xong quay lại đúng địa chỉ đang mở. */
@Component({
  selector: 'app-session-expired',
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent],
  template: `
    @if (session.state() === 'expired') {
      <cb-dialog icon="log-out" title="Phiên đăng nhập đã hết hạn" [dismissible]="false"
        description="Vì an toàn, bạn cần đăng nhập lại. Bộ lọc và trang đang xem được giữ nguyên.">
        <button cbActions cbButton variant="primary" icon="arrow-right" (click)="relogin()">Đăng nhập lại</button>
      </cb-dialog>
    }
  `,
})
export class SessionExpiredComponent {
  protected readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  protected async relogin(): Promise<void> {
    // Tab khác đã đăng nhập lại thì dùng luôn phiên đó, ở nguyên màn này.
    const st = await this.session.ensure();
    if (st === 'in' && !this.session.mustChange()) return;
    const path = st === 'in' ? '/doi-mat-khau' : '/dang-nhap';
    await this.router.navigateByUrl(this.router.createUrlTree([path], { queryParams: { tiep: this.location.path() } }));
  }
}
