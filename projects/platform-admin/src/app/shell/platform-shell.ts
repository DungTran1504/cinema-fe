import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { AccountMenuComponent, SessionStore, UnsavedChanges, UnsavedDialogComponent } from '@cinema/staff';
import { FieldComponent, FieldInputDirective, IconDirective, PLATFORM_MARK, PLATFORM_NAME, StatusBadgeComponent } from '@cinema/ui';
import { filter } from 'rxjs';
import { GRAFANA_URL } from '../core/platform-app';
import { PlatformData } from '../core/platform-data';
import { systemStatus } from './system-status';

/** Dài nhất của tên rạp. */
const SEARCH_MAX = 80;

/** Khung quản trị nền tảng: thanh bên, thanh trên, nội dung trang. */
@Component({
  selector: 'app-platform-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PlatformData],
  imports: [RouterLink, RouterOutlet, AccountMenuComponent, FieldComponent, FieldInputDirective, IconDirective, StatusBadgeComponent, UnsavedDialogComponent],
  templateUrl: './platform-shell.html',
  styleUrl: './platform-shell.css',
})
export class PlatformShell {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly unsaved = inject(UnsavedChanges);
  private readonly data = inject(PlatformData);

  protected readonly platform = PLATFORM_NAME;
  protected readonly mark = PLATFORM_MARK;
  protected readonly role = 'Chủ nền tảng';
  protected readonly grafana = inject(GRAFANA_URL);
  protected readonly chaosUrl = this.data.chaosUrl;
  protected readonly userName = computed(() => this.session.user()?.name ?? '');
  protected readonly status = computed(() => {
    const o = this.data.fresh();
    return o && systemStatus(o);
  });

  private readonly url = signal(this.router.url);
  protected readonly path = computed(() => this.url().split(/[?#]/)[0]);
  /** Chữ tìm đang nằm ở địa chỉ. */
  private readonly tim = computed(() => {
    const tim: unknown = this.path() === '/rap' && this.router.parseUrl(this.url()).queryParams['tim'];
    return typeof tim === 'string' ? tim : '';
  });
  protected readonly text = signal(this.tim());
  protected readonly searchMax = SEARCH_MAX;
  /** Số lượt tìm chưa mở xong trang. */
  private searching = 0;

  protected readonly loggingOut = signal(false);
  private readonly menu = viewChild.required(AccountMenuComponent);
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => {
      this.url.set(this.router.url);
      // Do ô tìm tự đổi thì để nguyên chữ đang gõ, kể cả dấu cách ở cuối.
      if (this.text().trim() !== this.tim().trim()) this.text.set(this.tim());
    });
  }

  /** Ở danh sách thì lọc ngay khi gõ; trang khác thì chờ Enter. */
  protected type(text: string): void {
    this.text.set(text);
    if (this.path() === '/rap' || this.searching) this.search();
  }

  protected submit(e: Event): void {
    e.preventDefault();
    if (this.path() === '/rap' || this.text().trim()) this.search();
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
    void this.session.logout();
    await this.router.navigateByUrl('/dang-nhap');
  }

  private search(): void {
    const tim = this.text().trim();
    this.searching++;
    // Sửa chữ đang tìm thì thay bước lịch sử, để Back về danh sách trước khi tìm.
    void this.router.navigate(['/rap'], { queryParams: { tim: tim || null }, replaceUrl: !!this.tim() && !!tim }).finally(() => this.searching--);
  }
}
