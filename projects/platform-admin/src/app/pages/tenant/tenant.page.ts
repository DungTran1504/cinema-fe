import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformApi, PlatformTenantDetail, TenantStatus } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import { LiveData, SessionStore, StaleBannerComponent } from '@cinema/staff';
import { ActionsSlotDirective, ButtonComponent, ErrorStateComponent, IconDirective, SkeletonComponent, StatusBadgeComponent, ToastService } from '@cinema/ui';
import { firstValueFrom, map } from 'rxjs';
import { platformFailure } from '../../core/platform-data';
import { TenantMarkComponent } from '../../shared/tenant-mark';
import { LockDialogComponent, TenantLock } from './lock-dialog';
import { MerchantCardComponent } from './merchant-card';
import { OwnerListComponent } from './owner-list';
import { tenantInfo } from './tenant.model';

const POLL_MS = 60_000;

/** Chi tiết một rạp. */
@Component({
  selector: 'app-tenant-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TenantLock],
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
    LockDialogComponent,
    MerchantCardComponent,
    OwnerListComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
    TenantMarkComponent,
  ],
  templateUrl: './tenant.page.html',
  styleUrl: './tenant.page.css',
})
export class TenantPage {
  /** Lấy từ đường dẫn. */
  readonly id = input.required<string>();

  private readonly api = inject(PlatformApi);
  private readonly lock = inject(TenantLock);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private gone = false;
  protected readonly live = new LiveData<PlatformTenantDetail>((id) => firstValueFrom(this.api.tenant(id)), POLL_MS);
  protected readonly data = this.live.data;
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly info = computed(() => tenantInfo(this.data()!, location));
  protected readonly failure = computed(() => platformFailure(this.live.error(), 'thông tin rạp'));
  /** 400: id trên địa chỉ sai dạng. */
  protected readonly missing = computed(() => [400, 404].includes(this.live.error()?.status ?? 0));
  /** ?cap-lai=1: rạp vừa tạo mà chưa ai thấy mật khẩu tạm của chủ rạp. */
  protected readonly ask = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((q) => q.has('cap-lai'))), { requireSync: true });

  /** Đang hỏi khóa, đang mở khóa. Sang rạp khác hoặc người khác đăng nhập thì bỏ; phiên tự làm mới thì không, nên phải qua computed. */
  protected readonly job = linkedSignal<string, 'lock' | 'unlock' | undefined>({ source: computed(() => `${this.id()} ${this.session.user()?.id}`), computation: () => undefined });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
    // /rap/a sang /rap/b vẫn là component này.
    effect(() => {
      const id = this.id();
      untracked(() => this.live.open(id));
    });
  }

  protected async unlock(): Promise<void> {
    if (this.job()) return;
    const t = this.data()!.tenant;
    this.job.set('unlock');
    const r = await this.lock.set(t, 'ACTIVE', () => !this.gone && this.id() === t.id);
    if (!r) return;
    if (r.trouble) this.toast.show({ tone: 'danger', message: r.trouble });
    if (r.done) return this.settle('ACTIVE', '[data-lock]');
    this.job.set(undefined);
    this.refocus('[data-unlock]');
  }

  protected locked(): void {
    // Không về nút Mở khóa vừa hiện: Enter bấm thừa sẽ mở khóa ngay.
    this.settle('LOCKED', '.tn-locked');
  }

  /** Đã đổi xong: hiện ngay trạng thái mới, đọc lại ở nền có lỗi thì trang vẫn đúng. */
  private settle(status: TenantStatus, focus: string): void {
    this.job.set(undefined);
    this.live.patch((d) => ({ ...d, tenant: { ...d.tenant, status } }));
    void this.live.reload();
    this.refocus(focus);
  }

  /** Nút vừa bấm biến mất hoặc đang khóa làm rơi focus thì đưa về đây. */
  private refocus(selector: string): void {
    if (this.gone) return;
    afterNextRender(
      () => {
        const now = document.activeElement;
        if (!now || now === document.body || now.matches('[disabled]')) this.host.querySelector<HTMLElement>(selector)?.focus();
      },
      { injector: this.injector },
    );
  }
}
