import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, EmptyStateComponent, ErrorStateComponent, PLATFORM_NAME } from '@cinema/ui';
import { TenantStore } from '../../core/tenant.store';
import { specialText } from '../../shared/special-state';

/** Màn 10 phần rạp — không tìm thấy rạp, rạp tạm ngưng bán online, rạp bị nền tảng khóa. */
@Component({
  selector: 'app-special-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, EmptyStateComponent, ErrorStateComponent],
  template: `
    <!-- Không đặt data-theme trên .fl: <html> đã dark, đặt lại sẽ ghi đè màu rạp của applyBrand. -->
    <div class="fl sp">
      <div class="fl-wrap">
        <header class="fl-head">
          @if (showLogo(); as t) {
            <cb-cinema-logo [name]="t.name" [src]="t.logoUrl" size="sm" />
          } @else {
            <span class="sp-brand">{{ platform }}</span>
          }
        </header>
      </div>
      <main class="fl-wrap sp-main">
        <div class="fl-card sp-card">
          @if (shown() === 'notfound') {
            <cb-error-state kind="notfound" [title]="text().title" [description]="text().description" />
          } @else {
            <cb-empty-state [icon]="text().icon" [title]="text().title" [description]="text().description">
              @if (shown() === 'paused') {
                <a cbButton cbActions variant="secondary" size="lg" icon="search" routerLink="/tra-cuu">Tra cứu vé đã mua</a>
              }
            </cb-empty-state>
          }
        </div>
      </main>
    </div>
  `,
  styleUrl: './special.page.css',
})
export class SpecialPage {
  /** Route data: notfound hoặc paused. */
  readonly kind = input<'notfound' | 'paused'>('notfound');

  private readonly store = inject(TenantStore);
  protected readonly platform = PLATFORM_NAME;

  /** Rạp bị khóa vào trang paused thì dùng khung nền tảng, không có tra cứu. */
  protected readonly shown = computed(() => (this.kind() === 'paused' && this.store.state() === 'locked' ? 'locked' : this.kind()));
  protected readonly text = computed(() => specialText(this.shown(), { tenant: this.store.tenant()?.name }));
  protected readonly showLogo = computed(() => (this.shown() === 'paused' ? this.store.tenant() : null));

  constructor() {
    void this.store.ensure();
  }
}
