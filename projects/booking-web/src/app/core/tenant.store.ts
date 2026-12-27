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
  /** Dịch vụ đặt vé vừa báo tạm ngưng mà bản rạp chưa nói vì sao: chủ rạp tắt, hay bị khóa. */
  private readonly paused = signal(false);
  private pending: Promise<TenantState> | null = null;

  readonly state = this.stateSig.asReadonly();
  readonly tenant = this.tenantSig.asReadonly();
  readonly maxSeats = computed(() => this.tenantSig()?.maxSeatsPerHold ?? 8);
  /** Thiếu cờ thì coi như đang bán. Rạp bị nền tảng khóa thì server trả cờ tắt. */
  readonly onlineSales = computed(() => !this.refused() && !this.paused() && this.tenantSig()?.onlineSalesEnabled !== false);
  /** Biết chắc rạp không bị khóa, nên quầy vẫn bán. */
  readonly counterOpen = computed(() => {
    const t = this.tenantSig();
    return !!t && !t.locked && !this.refused() && !this.paused();
  });

  /** `again`: khách mở trang mua vé, đang tạm ngưng thì hỏi lại vì rạp có thể đã bán tiếp. */
  async ensure(again = false): Promise<TenantState> {
    if (!this.slug) {
      this.stateSig.set('notfound');
      return 'notfound';
    }
    const st = this.stateSig();
    if (st !== 'loading' && st !== 'error' && (!again || this.onlineSales())) return st;
    const next = await this.ask();
    if (again && next === 'ready') this.paused.set(false);
    return next;
  }

  /** Server báo ONLINE_SALES_PAUSED giữa chừng: ngưng ngay rồi hỏi lại vì sao. Câu trả lời "đang bán" có thể là bản cũ nên chưa mở lại. */
  pauseOnlineSales(): void {
    this.paused.set(true);
    void this.ask();
  }

  showPaused(): Promise<boolean> {
    return this.router.navigate(['/rap-tam-ngung'], { skipLocationChange: true });
  }

  private ask(): Promise<TenantState> {
    return (this.pending ??= this.load().finally(() => (this.pending = null)));
  }

  /** Hỏi lại mà lỗi thì vẫn dùng bản đang có. */
  private async load(): Promise<TenantState> {
    if (!this.tenantSig()) this.stateSig.set('loading');
    try {
      const t = await firstValueFrom(this.api.tenant());
      this.tenantSig.set(t);
      this.refused.set(false);
      if (t.onlineSalesEnabled === false) this.paused.set(false);
      if (t.brandColor) applyBrand(t.brandColor, 'dark');
      document.title = t.name;
      this.stateSig.set('ready');
      return 'ready';
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      // 404 không mã: tên miền gốc không có API. Đã từng tải được rạp thì là ingress hỏng, không phải gõ sai.
      const unknown = code === 'TENANT_NOT_FOUND' || (code === 'HTTP_404' && !this.tenantSig());
      const next = unknown ? 'notfound' : 'error';
      this.refused.set(code === 'TENANT_LOCKED');
      if (next === 'notfound' || !this.tenantSig()) this.stateSig.set(next);
      return next;
    }
  }
}
