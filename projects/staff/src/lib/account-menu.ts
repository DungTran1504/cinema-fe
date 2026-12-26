import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { ButtonComponent, IconDirective, initials } from '@cinema/ui';
import { filter } from 'rxjs';

/** Nút tài khoản ở thanh trên và menu Đổi mật khẩu, Đăng xuất. */
@Component({
  selector: 'app-account-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onClick($event)', '(document:keydown.escape)': 'close()' },
  imports: [RouterLink, ButtonComponent, IconDirective],
  styles: `
    :host { display: contents; }
    .ad-account { position: relative; margin-right: calc(-1 * var(--space-2)); }
    .ad-account__btn { display: flex; align-items: center; gap: 10px; padding: var(--space-1) var(--space-2); border: 0; border-radius: var(--radius-md); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .ad-account__btn:hover { background: var(--surface-sunken); }
    .ad-account__btn:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .ad-account__name { display: flex; flex-direction: column; max-width: 200px; line-height: 18px; }
    .ad-account__name > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ad-account__menu { position: absolute; z-index: var(--z-sticky); top: calc(100% + 6px); right: 0; min-width: 200px; padding: 6px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-raised); box-shadow: var(--shadow-md); }
    .ad-account__item { width: 100%; justify-content: flex-start; }
  `,
  template: `
    <div #account class="ad-account" (focusout)="onFocusOut($event)">
      <button #trigger type="button" class="ad-account__btn" aria-controls="tai-khoan" [attr.aria-expanded]="menu()" (click)="menu.set(!menu())">
        <span class="ad-avatar" aria-hidden="true">{{ avatar() }}</span>
        <span class="ad-account__name"><b>{{ name() }}</b><span class="ad-cap">{{ role() }}</span></span>
        <svg cbIcon name="chevron-down" [size]="16"></svg>
      </button>
      @if (menu()) {
        <div class="ad-account__menu" id="tai-khoan">
          <a cbButton class="ad-account__item" variant="ghost" icon="lock" routerLink="/doi-mat-khau" [queryParams]="{ tiep: router.url }" (click)="close()">Đổi mật khẩu</a>
          <button cbButton class="ad-account__item" variant="ghost" icon="log-out" [disabled]="loggingOut()" (click)="logout.emit()">Đăng xuất</button>
        </div>
      }
    </div>
  `,
})
export class AccountMenuComponent {
  readonly name = input.required<string>();
  readonly role = input.required<string>();
  /** Đang đăng xuất: khóa nút Đăng xuất. */
  readonly loggingOut = input(false);
  /** Vừa bấm Đăng xuất. Menu vẫn mở: khung cần hỏi gì thì gọi `close()` trước, để hộp hỏi có chỗ trả focus. */
  readonly logout = output<void>();

  protected readonly router = inject(Router);
  protected readonly avatar = computed(() => initials(this.name()));
  protected readonly menu = signal(false);
  private readonly account = viewChild.required<ElementRef<HTMLElement>>('account');
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => this.close());
  }

  /** Đóng và trả focus. Focus đã sang ô khác thì onFocusOut đóng trước rồi. */
  close(): void {
    if (!this.menu()) return;
    this.menu.set(false);
    this.trigger().nativeElement.focus();
  }

  protected onClick(e: Event): void {
    if (!this.account().nativeElement.contains(e.target as Node)) this.close();
  }

  protected onFocusOut(e: FocusEvent): void {
    if (e.relatedTarget && !this.account().nativeElement.contains(e.relatedTarget as Node)) this.menu.set(false);
  }
}
