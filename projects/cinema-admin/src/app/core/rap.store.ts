import { computed, inject, Injectable, signal } from '@angular/core';
import { CatalogApi, CinemaView, StaffApi, TenantInfo } from '@cinema/api-client';
import { applyBrand, BrandTheme, clearBrand, themeMode } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { SessionStore } from './session.store';

const KEY = 'cb-admin-cinema';

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Rạp và cụm của người đang đăng nhập; rạp suy từ token nên chỉ tải khi đã có phiên. */
@Injectable({ providedIn: 'root' })
export class RapStore {
  private readonly catalog = inject(CatalogApi);
  private readonly staff = inject(StaffApi);
  private readonly session = inject(SessionStore);
  private readonly tenantSig = signal<TenantInfo | null>(null);
  private readonly cinemasSig = signal<CinemaView[]>([]);
  private readonly picked = signal(saved());
  private loading: { userId: string; done: Promise<void> } | null = null;

  readonly tenant = this.tenantSig.asReadonly();
  readonly cinemas = this.cinemasSig.asReadonly();
  /** Cụm đã lưu mà không còn quyền thì lấy cụm đầu. */
  readonly cinema = computed(() => this.cinemasSig().find((c) => c.id === this.picked()) ?? this.cinemasSig().at(0));

  selectCinema(id: string): void {
    this.picked.set(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // storage bị chặn: chỉ không nhớ cụm cho lần sau
    }
  }

  /** Mỗi người đăng nhập tải một lần; lỗi thì ném, lần gọi sau tải lại. */
  async load(): Promise<void> {
    const userId = this.session.user()?.id;
    if (!userId) return;
    if (this.loading?.userId !== userId) this.loading = { userId, done: this.fetch(userId) };
    const mine = this.loading;
    try {
      await mine.done;
    } catch (e) {
      if (this.loading === mine) this.loading = null;
      throw e;
    }
    this.theme(themeMode());
  }

  theme(mode: BrandTheme): void {
    document.documentElement.dataset['theme'] = mode;
    const color = this.tenantSig()?.brandColor;
    if (!color || !applyBrand(color, mode)) clearBrand();
  }

  private async fetch(userId: string): Promise<void> {
    const [tenant, cinemas] = await Promise.all([firstValueFrom(this.catalog.tenant()), firstValueFrom(this.staff.cinemas())]);
    if (this.loading?.userId !== userId) return;
    this.tenantSig.set(tenant);
    this.cinemasSig.set(cinemas);
  }
}
