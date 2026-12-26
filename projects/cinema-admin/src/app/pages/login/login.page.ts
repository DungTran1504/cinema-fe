import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { toApiError } from '@cinema/api-client';
import { ButtonComponent, clearBrand, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, IconName, SwitchComponent } from '@cinema/ui';
import { SessionStore } from '../../core/session.store';
import { internalPath } from '../../core/staff.guard';
import { landing } from '../../shell/nav';
import { LoginArtComponent } from './login-art';

const ROLES: { icon: IconName; role: string; home: string }[] = [
  { icon: 'layout-dashboard', role: 'Chủ rạp, Quản lý cụm', home: 'Tổng quan' },
  { icon: 'store', role: 'Thu ngân', home: 'Bán tại quầy' },
  { icon: 'scan-line', role: 'Soát vé', home: 'Soát vé' },
];

/** Đăng nhập nhân viên, chung mọi vai trò; xong thì về `tiep` hoặc màn theo vai trò; mật khẩu tạm thì đổi trước đã. */
@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, LoginArtComponent, SwitchComponent],
  templateUrl: './login.page.html',
  styleUrl: './login.page.css',
})
export class LoginPage {
  /** Query ?tiep= — đến từ địa chỉ nên chưa tin được. */
  readonly tiep = input<unknown>();

  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly roles = ROLES;
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly remember = signal(true);
  protected readonly shown = signal(false);
  protected readonly errors = signal<{ email?: string; password?: string }>({});
  protected readonly failed = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    // Màn chung mọi rạp: bỏ màu của rạp vừa đăng xuất.
    clearBrand();
  }

  protected set(field: 'email' | 'password', e: Event): void {
    this[field].set((e.target as HTMLInputElement).value);
    if (this.errors()[field]) this.errors.update((x) => ({ ...x, [field]: undefined }));
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const [email, password] = [this.email().trim(), this.password()];
    this.failed.set(null);
    this.errors.set({ email: email ? undefined : 'Bạn nhập email nhé', password: password ? undefined : 'Bạn nhập mật khẩu nhé' });
    if (!email || !password) return this.focus(email ? 'lg-password' : 'lg-email');
    this.busy.set(true);
    try {
      await this.session.login(email, password, this.remember());
      const next = this.session.mustChange()
        ? this.router.createUrlTree(['/doi-mat-khau'], { queryParams: { tiep: internalPath(this.tiep()) } })
        : landing(this.tiep(), this.session.user()?.roles ?? []);
      await this.router.navigateByUrl(next, { replaceUrl: true });
    } catch (e) {
      this.failed.set(toApiError(e).message);
      afterNextRender(() => this.focus('lg-password'), { injector: this.injector });
    } finally {
      this.busy.set(false);
    }
  }

  private focus(id: string): void {
    this.host.querySelector<HTMLInputElement>('#' + id)?.focus();
  }
}
