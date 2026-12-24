import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ActionsSlotDirective, ButtonComponent, ErrorStateComponent } from '@cinema/ui';
import { SessionStore } from '../../core/session.store';
import { homeOf, internalPath } from '../../core/staff.guard';

const HOME_LABELS: Record<string, string> = { '/tong-quan': 'Về Tổng quan', '/quay': 'Về Bán tại quầy', '/soat-ve': 'Về Soát vé' };

/** Trang thay thế khi staffGuard chặn: mất mạng hoặc sai vai trò. */
@Component({
  selector: 'app-blocked-page',
  imports: [ActionsSlotDirective, ButtonComponent, ErrorStateComponent, RouterLink],
  styles: ':host { display: grid; place-items: center; min-height: 100dvh; }',
  template: `
    @if (kind() === 'offline') {
      <cb-error-state kind="offline" [showRetry]="true" (retry)="retry()" />
    } @else {
      <cb-error-state kind="forbidden">
        <a cbActions cbButton icon="arrow-left" [routerLink]="home()">{{ homeLabel() }}</a>
      </cb-error-state>
    }
  `,
})
export class BlockedPage {
  readonly kind = input.required<'offline' | 'forbidden'>();
  readonly tiep = input<unknown>();

  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  protected readonly home = computed(() => homeOf(this.session.user()?.roles ?? []));
  protected readonly homeLabel = computed(() => HOME_LABELS[this.home()]);

  protected retry(): void {
    void this.router.navigateByUrl(internalPath(this.tiep()) ?? '/', { replaceUrl: true });
  }
}
