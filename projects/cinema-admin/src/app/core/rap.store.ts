import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AdminCinemaView, CatalogApi, StaffApi, StaffUser, TenantInfo } from '@cinema/api-client';
import { pollWhileVisible, SessionStore } from '@cinema/staff';
import { applyBrand, BrandTheme, clearBrand, themeMode } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';

const KEY = 'cb-admin-cinema';
/** Rạp đang bị khóa thì hỏi lại theo nhịp này để biết lúc nào mở. */
const LOCKED_MS = 60_000;

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Người đăng nhập và các cụm được giao: khác đi thì danh sách cụm đang có là cũ. */
const scopeOf = (u: StaffUser) => [u.id, ...[...u.cinemaIds].sort()].join();

/** Rạp và cụm của người đang đăng nhập; rạp suy từ token nên chỉ tải khi đã có phiên. */
@Injectable({ providedIn: 'root' })
export class RapStore {
  private readonly catalog = inject(CatalogApi);
  private readonly staff = inject(StaffApi);
  private readonly session = inject(SessionStore);
  private readonly tenantSig = signal<TenantInfo | null>(null);
  /** Người mà bản rạp đang có được tải cho. */
  private readonly tenantUser = signal<string | undefined>(undefined);
  private readonly cinemasSig = signal<AdminCinemaView[]>([]);
  private readonly picked = signal(saved());
  private refreshes = 0;
  private tenantTurn = 0;
  /** Người đang được hỏi lại rạp sau khi bị từ chối vì khóa. */
  private asking?: string;
  private loading: { userId: string; scope: string; done: Promise<void> } | null = null;

  readonly tenant = this.tenantSig.asReadonly();
  readonly cinemas = this.cinemasSig.asReadonly();
  /** Chủ nền tảng đang khóa rạp. Tab khác vừa đăng nhập người khác thì chưa biết, coi như không. */
  readonly locked = computed(() => !!this.tenantSig()?.locked && this.tenantUser() === this.session.user()?.id);
  /** Cụm đã lưu mà không còn quyền thì lấy cụm đầu. */
  readonly cinema = computed(() => this.cinemasSig().find((c) => c.id === this.picked()) ?? this.cinemasSig().at(0));

  constructor() {
    // Chủ rạp vừa đổi cụm được giao: phiên làm mới là biết, màn đang mở không phải tải lại trang.
    effect(() => {
      const user = this.session.user();
      if (user && this.loading?.userId === user.id && this.loading.scope !== scopeOf(user)) untracked(() => void this.load().catch(() => undefined));
    });
    effect((onCleanup) => {
      if (this.locked()) onCleanup(pollWhileVisible(() => void this.refreshTenant().catch(() => undefined), LOCKED_MS));
    });
  }

  /** Server vừa từ chối vì rạp bị khóa: tải lại rạp để dải báo hiện. Nhiều lời gọi cùng bị từ chối thì chỉ tải một lần. */
  noticeLock(): void {
    const userId = this.session.user()?.id;
    if (!userId || this.locked() || this.asking === userId) return;
    this.asking = userId;
    const done = () => {
      if (this.asking === userId) this.asking = undefined;
    };
    this.refreshTenant().then(done, done);
  }

  selectCinema(id: string): void {
    this.picked.set(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // storage bị chặn: chỉ không nhớ cụm cho lần sau
    }
  }

  /** Mỗi người đăng nhập tải một lần cho tới khi cụm được giao đổi; lỗi thì ném, lần gọi sau tải lại. */
  async load(): Promise<void> {
    const user = this.session.user();
    if (!user) return;
    const scope = scopeOf(user);
    if (this.loading?.scope !== scope) this.loading = { userId: user.id, scope, done: this.fetch(scope) };
    const mine = this.loading;
    try {
      await mine.done;
    } catch (e) {
      if (this.loading === mine) this.loading = null;
      throw e;
    }
    this.theme(themeMode());
  }

  /** Tải lại sau khi thêm, sửa cụm; giữ cụm đang chọn. */
  async refreshCinemas(): Promise<AdminCinemaView[]> {
    const [userId, turn] = [this.session.user()?.id, ++this.refreshes];
    const cinemas = await firstValueFrom(this.staff.cinemas());
    if (turn !== this.refreshes || this.session.user()?.id !== userId) return cinemas;
    // Chưa từng chọn thì đang xem cụm đầu, mà cụm mới có thể chen lên đầu.
    this.picked.set(this.cinema()?.id ?? null);
    this.cinemasSig.set(cinemas);
    return cinemas;
  }

  /** Tải lại tên, logo, màu sau khi lưu Cài đặt và áp cho cả khung. */
  async refreshTenant(): Promise<void> {
    const [userId, turn] = [this.session.user()?.id, ++this.tenantTurn];
    const tenant = await firstValueFrom(this.catalog.tenant());
    if (turn !== this.tenantTurn || this.session.user()?.id !== userId) return;
    this.setTenant(tenant, userId);
    this.theme(themeMode());
  }

  /** Cụm vừa lưu xong: hiện ngay, bỏ lượt tải đang chạy vì có thể đã đọc trước khi lưu. */
  putCinema(c: AdminCinemaView): void {
    this.refreshes++;
    this.cinemasSig.update((all) => (all.some((x) => x.id === c.id) ? all.map((x) => (x.id === c.id ? c : x)) : [...all, c]));
  }

  theme(mode: BrandTheme): void {
    document.documentElement.dataset['theme'] = mode;
    const color = this.tenantSig()?.brandColor;
    if (!color || !applyBrand(color, mode)) clearBrand();
  }

  private async fetch(scope: string): Promise<void> {
    const [tenant, cinemas] = await Promise.all([firstValueFrom(this.catalog.tenant()), firstValueFrom(this.staff.cinemas())]);
    if (this.loading?.scope !== scope) return;
    this.setTenant(tenant, this.loading.userId);
    this.cinemasSig.set(cinemas);
  }

  private setTenant(tenant: TenantInfo, userId: string | undefined): void {
    this.tenantSig.set(tenant);
    this.tenantUser.set(userId);
  }
}
