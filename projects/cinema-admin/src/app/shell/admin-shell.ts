import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CounterApi, ServerClock } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective, initials, ticketDate } from '@cinema/ui';
import { filter } from 'rxjs';
import { RapStore } from '../core/rap.store';
import { SessionStore } from '../core/session.store';
import { roleName } from '../core/staff.guard';
import { PendingRefunds } from '../shared/pending-refunds';
import { pollWhileVisible } from '../shared/poll';
import { releaseSavedHold } from '../shared/saved-hold';
import { UnsavedChanges } from '../shared/unsaved-changes';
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
  host: { '(document:click)': 'onClick($event)', '(document:keydown.escape)': 'close()' },
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ActionsSlotDirective,
    ButtonComponent,
    CinemaLogoComponent,
    DialogComponent,
    FieldComponent,
    FieldInputDirective,
    IconDirective,
  ],
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.css',
})
export class AdminShell {
  private readonly clock = inject(ServerClock);
  private readonly counter = inject(CounterApi);
  protected readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  protected readonly rap = inject(RapStore);
  protected readonly unsaved = inject(UnsavedChanges);

  protected readonly tenant = this.rap.tenant;
  protected readonly cinemas = this.rap.cinemas;
  private readonly roles = computed(() => this.session.user()?.roles ?? []);
  protected readonly role = computed(() => roleName(this.roles()));
  protected readonly userName = computed(() => this.session.user()?.name ?? '');
  protected readonly avatar = computed(() => initials(this.userName()));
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

  protected readonly menu = signal(false);
  protected readonly loggingOut = signal(false);
  private readonly account = viewChild.required<ElementRef<HTMLElement>>('account');
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    inject(DestroyRef).onDestroy(pollWhileVisible(() => this.today.set(this.dateText()), DATE_MS));
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => this.close());
  }

  /** <base href="/"> làm link #… nhảy về trang gốc nên tự chuyển focus. */
  protected skip(e: Event): void {
    e.preventDefault();
    const page = this.page().nativeElement;
    page.tabIndex = -1;
    page.focus();
  }

  protected onClick(e: Event): void {
    if (!this.account().nativeElement.contains(e.target as Node)) this.close();
  }

  protected onFocusOut(e: FocusEvent): void {
    if (e.relatedTarget && !this.account().nativeElement.contains(e.relatedTarget as Node)) this.menu.set(false);
  }

  /** Đóng và trả focus. Focus đã sang ô khác thì onFocusOut đóng trước rồi. */
  protected close(): void {
    if (!this.menu()) return;
    this.menu.set(false);
    this.trigger().nativeElement.focus();
  }

  protected async logout(): Promise<void> {
    this.loggingOut.set(true);
    const leave = this.unsaved.confirm();
    // Nút Đăng xuất mất cùng menu, nên đưa focus về nút tài khoản trước để hộp hỏi có chỗ trả lại.
    if (this.unsaved.asking()) this.close();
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
