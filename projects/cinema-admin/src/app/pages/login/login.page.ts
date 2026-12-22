import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { toApiError } from '@cinema/api-client';
import { ButtonComponent, clearBrand, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, IconName, SwitchComponent } from '@cinema/ui';
import { SessionStore } from '../../core/session.store';
import { homeOf, internalPath } from '../../core/staff.guard';

/** Hình ghế trang trí ở cột trái: 6 hàng × 14 cột, chừa 2 lối đi. */
const SEATS = Array.from({ length: 84 }, (_, i) => {
  const [r, c] = [Math.floor(i / 14), i % 14];
  const k = (r * 7 + c * 3) % 11;
  if (c === 3 || c === 10) return 'aisle';
  if (r === 2 && c > 4 && c < 7) return 'mine';
  return k === 1 ? 'held' : k % 3 === 0 ? 'sold' : 'free';
});

const ROLES: { icon: IconName; role: string; home: string }[] = [
  { icon: 'layout-dashboard', role: 'Chủ rạp, Quản lý cụm', home: 'Tổng quan' },
  { icon: 'store', role: 'Thu ngân', home: 'Bán tại quầy' },
  { icon: 'scan-line', role: 'Soát vé', home: 'Soát vé' },
];

/** Đăng nhập nhân viên, chung mọi vai trò; xong thì về `tiep` hoặc màn theo vai trò. */
@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, SwitchComponent],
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

  protected readonly seats = SEATS;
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
      await this.router.navigateByUrl(internalPath(this.tiep()) ?? homeOf(this.session.user()?.roles ?? []), { replaceUrl: true });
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
