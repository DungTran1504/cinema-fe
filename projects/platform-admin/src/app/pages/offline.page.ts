import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { internalPath } from '@cinema/staff';
import { ErrorStateComponent } from '@cinema/ui';

/** Trang thay thế khi chưa kiểm được phiên hoặc chưa tải được mã của màn. */
@Component({
  selector: 'app-offline-page',
  imports: [ErrorStateComponent],
  styles: ':host { display: grid; place-items: center; min-height: 100dvh; }',
  template: `<cb-error-state kind="offline" [showRetry]="true" (retry)="retry()" />`,
})
export class OfflinePage {
  readonly tiep = input<unknown>();
  private readonly router = inject(Router);

  protected retry(): void {
    void this.router.navigateByUrl(internalPath(this.tiep()) ?? '/', { replaceUrl: true });
  }
}
