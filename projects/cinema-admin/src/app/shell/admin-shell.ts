import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CounterApi, ServerClock } from '@cinema/api-client';
import { AccountMenuComponent, pollWhileVisible, SessionStore, UnsavedChanges, UnsavedDialogComponent } from '@cinema/staff';
import { CinemaLogoComponent, FieldComponent, FieldInputDirective, IconDirective, ticketDate } from '@cinema/ui';
import { RapStore } from '../core/rap.store';
import { roleName } from '../core/staff.guard';
import { LockedBannerComponent } from '../shared/locked-banner';
import { PendingRefunds } from '../shared/pending-refunds';
import { releaseSavedHold } from '../shared/saved-hold';
import { NavItem, navFor } from './nav';

const DATE_MS = 30_000;

interface NavGroup {
  label?: string;
  items: NavItem[];
}

/** Khung quản trị: thanh bên, thanh trên, nội dung trang. */
@Component({
  selector: 'app-admin-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PendingRefunds],
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    AccountMenuComponent,
    CinemaLogoComponent,
    FieldComponent,
    FieldInputDirective,
    IconDirective,
    LockedBannerComponent,
    UnsavedDialogComponent,
  ],
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.css',
})
export class AdminShell {
  private readonly clock = inject(ServerClock);
  private readonly counter = inject(CounterApi);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  protected readonly rap = inject(RapStore);
  private readonly unsaved = inject(UnsavedChanges);

  protected readonly tenant = this.rap.tenant;
  protected readonly cinemas = this.rap.cinemas;
  private readonly roles = computed(() => this.session.user()?.roles ?? []);
  protected readonly role = computed(() => roleName(this.roles()));
  protected readonly userName = computed(() => this.session.user()?.name ?? '');
  protected readonly groups = computed(() => {
    const groups: NavGroup[] = [];
    for (const it of navFor(this.roles())) {
      const last = groups.at(-1);
      if (last && last.label === it.group) last.items.push(it);
      else groups.push({ label: it.group, items: [it] });
    }
    return groups;
  });
  protected readonly today = signal(this.dateText());
  protected readonly refunds = inject(PendingRefunds).count;

  protected readonly loggingOut = signal(false);
  private readonly menu = viewChild.required(AccountMenuComponent);
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    inject(DestroyRef).onDestroy(pollWhileVisible(() => this.today.set(this.dateText()), DATE_MS));
  }

  /** <base href="/"> làm link #… nhảy về trang gốc nên tự chuyển focus. */
  protected skip(e: Event): void {
    e.preventDefault();
    const page = this.page().nativeElement;
    page.tabIndex = -1;
    page.focus();
  }

  protected async logout(): Promise<void> {
    this.loggingOut.set(true);
    const leave = this.unsaved.confirm();
    // Nút Đăng xuất mất cùng menu, nên đưa focus về nút tài khoản trước để hộp hỏi có chỗ trả lại.
    if (this.unsaved.asking()) this.menu().close();
    if (!(await leave)) return this.loggingOut.set(false);
    // Như nút Đăng xuất ở quầy: đăng xuất rồi thì không còn token để nhả ghế.
    await releaseSavedHold(this.counter);
    void this.session.logout();
    await this.router.navigateByUrl('/dang-nhap');
  }

  private dateText(): string {
    return ticketDate(new Date(Date.now() + this.clock.offsetMs).toISOString());
  }
}
