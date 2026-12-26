import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, signal, viewChild, viewChildren } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, toApiError } from '@cinema/api-client';
import { ButtonComponent, clearBrand, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, ToastService } from '@cinema/ui';
import { internalPath } from '../internal-path';
import { LoginArtComponent } from '../login/login-art';
import { SessionStore } from '../session.store';
import { STAFF_APP } from '../staff-app';
import { unsure } from '../unsure';

type Key = 'current' | 'next' | 'again';

const EMPTY: Record<Key, string> = { current: '', next: '', again: '' };
const MIN_LENGTH = 8;
/** Giới hạn của bcrypt, đếm theo byte. */
const MAX_BYTES = 72;
const TOO_LONG = 'Mật khẩu này dài quá, bạn rút ngắn lại nhé. Chữ có dấu tính dài hơn chữ thường.';
const UNSURE = 'Chưa rõ đã đổi chưa. Bạn đăng nhập lại: thử mật khẩu mới trước nhé.';

const tooLong = (password: string) => new TextEncoder().encode(password).length > MAX_BYTES;

/** Đổi mật khẩu của chính mình; đang dùng mật khẩu tạm thì phải đổi xong mới vào được màn khác. */
@Component({
  selector: 'app-password-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, LoginArtComponent, RouterLink],
  templateUrl: './password.page.html',
  styleUrls: ['../login/login.page.css', './password.page.css'],
})
export class PasswordPage {
  /** Query ?tiep= — đến từ địa chỉ nên chưa tin được. */
  readonly tiep = input<unknown>();

  private readonly app = inject(STAFF_APP);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly boxes = viewChildren<ElementRef<HTMLInputElement>>('box');
  private readonly relogin = viewChild('relogin', { read: ElementRef<HTMLElement> });
  private gone = false;

  /** Chốt lúc mở: đổi xong thì hết bắt đổi, chữ trên trang không được đổi theo. */
  protected readonly forced = this.session.mustChange();
  protected readonly email = this.session.user()?.email ?? '';
  private readonly first = this.forced ? 'Mật khẩu tạm' : 'Mật khẩu hiện tại';
  protected readonly fields = [
    { key: 'current', label: this.first, hint: undefined, eye: `Hiện ${this.first.toLowerCase()}`, autocomplete: 'current-password' },
    { key: 'next', label: 'Mật khẩu mới', hint: `Từ ${MIN_LENGTH} ký tự`, eye: 'Hiện mật khẩu mới', autocomplete: 'new-password' },
    { key: 'again', label: 'Nhập lại mật khẩu mới', hint: undefined, eye: 'Hiện mật khẩu nhập lại', autocomplete: 'new-password' },
  ] as const;

  protected readonly values = signal(EMPTY);
  protected readonly shown = signal<Partial<Record<Key, boolean>>>({});
  protected readonly errors = signal<Partial<Record<Key, string>>>({});
  protected readonly failed = signal<string | null>(null);
  /** Một lần gửi đã mất phản hồi: giữ lời dặn tới khi rời trang, lần sau báo sai có khi vì lần đó đã đổi xong. */
  protected readonly lost = signal(false);
  protected readonly unsureText = UNSURE;
  protected readonly busy = signal(false);
  protected readonly back = computed(() => internalPath(this.tiep()));

  constructor() {
    clearBrand();
    afterNextRender(() => this.focus());
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected type(key: Key, value: string): void {
    this.values.update((v) => ({ ...v, [key]: value }));
    this.errors.update((e) => (key === 'next' ? { ...e, next: tooLong(value) ? TOO_LONG : undefined, again: undefined } : { ...e, [key]: undefined }));
  }

  protected toggle(key: Key): void {
    this.shown.update((s) => ({ ...s, [key]: !s[key] }));
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const { current, next } = this.values();
    this.failed.set(null);
    this.errors.set(this.check());
    if (Object.values(this.errors()).some(Boolean)) return this.focus();
    this.busy.set(true);
    try {
      const error = await this.session.changePassword(current, next).then(() => null, toApiError);
      if (error) return this.fail(error);
      this.values.set(EMPTY);
      this.toast.show({ tone: 'success', message: 'Đã đổi mật khẩu' });
      if (!this.gone) await this.leave();
    } finally {
      this.busy.set(false);
    }
  }

  protected async leave(): Promise<void> {
    await this.router.navigateByUrl(this.app.landing(this.tiep(), this.session.user()?.roles ?? []), { replaceUrl: true });
  }

  protected async logout(): Promise<void> {
    void this.session.logout();
    await this.router.navigateByUrl('/dang-nhap');
  }

  private check(): Partial<Record<Key, string>> {
    const { current, next, again } = this.values();
    const first = this.first.toLowerCase();
    let problem: string | undefined;
    if (!next) problem = 'Bạn nhập mật khẩu mới nhé';
    else if (next.length < MIN_LENGTH) problem = `Mật khẩu mới cần từ ${MIN_LENGTH} ký tự`;
    else if (tooLong(next)) problem = TOO_LONG;
    else if (next === current) problem = `Mật khẩu mới phải khác ${first}`;
    return {
      current: current ? undefined : `Bạn nhập ${first} nhé`,
      next: problem,
      again: !again ? 'Bạn nhập lại mật khẩu mới nhé' : again !== next ? 'Hai ô mật khẩu mới chưa giống nhau' : undefined,
    };
  }

  private fail(e: ApiError): void {
    // Hộp hết phiên đã báo, hoặc người dùng tự đăng xuất trong lúc chờ.
    if (e.code === 'SESSION_EXPIRED') return;
    if (this.gone) return void this.toast.show({ tone: 'warning', message: unsure(e) ? UNSURE : e.message, duration: 0 });
    const reason = (e.details['fields'] as Record<string, unknown> | undefined)?.['newPassword'];
    if (unsure(e)) this.lost.set(true);
    else if (e.code === 'WRONG_PASSWORD') this.errors.set({ current: `${this.first} không đúng` });
    else if (typeof reason === 'string') this.errors.set({ next: `Mật khẩu mới ${reason}` });
    else this.failed.set(e.message);
    afterNextRender(() => (unsure(e) ? this.relogin()?.nativeElement.focus() : this.focus()), { injector: this.injector });
  }

  /** Ô lỗi đầu tiên; không có lỗi thì ô đầu. */
  private focus(): void {
    const bad = this.fields.findIndex((f) => this.errors()[f.key]);
    this.boxes()[Math.max(bad, 0)].nativeElement.focus();
  }
}
