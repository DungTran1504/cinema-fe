import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, CatalogApi, TENANT_SLUG, TenantInfo } from '@cinema/api-client';
import { applyBrand } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';

export type TenantState = 'loading' | 'ready' | 'notfound' | 'error';

/** Rạp theo tên miền: tải một lần, áp màu rạp; lỗi tạm thời thì lần sau gọi lại. */
@Injectable({ providedIn: 'root' })
export class TenantStore {
  private readonly api = inject(CatalogApi);
  private readonly slug = inject(TENANT_SLUG);
  private readonly router = inject(Router);
  private readonly stateSig = signal<TenantState>('loading');
  private readonly tenantSig = signal<TenantInfo | null>(null);
  /** Backend trước bước 7 trả 403 khi rạp bị khóa: coi như tắt bán online, chưa biết tên rạp. */
  private readonly refused = signal(false);
  private pending: Promise<TenantState> | null = null;

  readonly state = this.stateSig.asReadonly();
  readonly tenant = this.tenantSig.asReadonly();
  readonly maxSeats = computed(() => this.tenantSig()?.maxSeatsPerHold ?? 8);
  /** Thiếu cờ thì coi như đang bán. Rạp bị nền tảng khóa thì server trả cờ tắt. */
  readonly onlineSales = computed(() => !this.refused() && this.tenantSig()?.onlineSalesEnabled !== false);

  ensure(): Promise<TenantState> {
    if (!this.slug) {
      this.stateSig.set('notfound');
      return Promise.resolve('notfound');
    }
    const st = this.stateSig();
    if (st !== 'loading' && st !== 'error') return Promise.resolve(st);
    this.pending ??= this.load().finally(() => (this.pending = null));
    return this.pending;
  }

  /** Server báo ONLINE_SALES_PAUSED giữa chừng: đặt cờ tắt trong bản đã tải. */
  pauseOnlineSales(): void {
    this.tenantSig.update((t) => (t ? { ...t, onlineSalesEnabled: false } : t));
  }

  showPaused(): Promise<boolean> {
    return this.router.navigate(['/rap-tam-ngung'], { skipLocationChange: true });
  }

  private async load(): Promise<TenantState> {
    this.stateSig.set('loading');
    try {
      const t = await firstValueFrom(this.api.tenant());
      this.tenantSig.set(t);
      this.refused.set(false);
      if (t.brandColor) applyBrand(t.brandColor, 'dark');
      document.title = t.name;
      this.stateSig.set('ready');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      this.refused.set(code === 'TENANT_LOCKED');
      this.stateSig.set(code === 'TENANT_NOT_FOUND' ? 'notfound' : 'error');
    }
    return this.stateSig();
  }
}
