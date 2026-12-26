import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformApi, PlatformTenantDetail } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import { LiveData, StaleBannerComponent } from '@cinema/staff';
import { ActionsSlotDirective, ButtonComponent, ErrorStateComponent, IconDirective, SkeletonComponent, StatusBadgeComponent } from '@cinema/ui';
import { firstValueFrom, map } from 'rxjs';
import { platformFailure } from '../../core/platform-data';
import { TenantMarkComponent } from '../../shared/tenant-mark';
import { MerchantCardComponent } from './merchant-card';
import { OwnerListComponent } from './owner-list';
import { tenantInfo } from './tenant.model';

const POLL_MS = 60_000;

/** Chi tiết một rạp. */
@Component({
  selector: 'app-tenant-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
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
  protected readonly live = new LiveData<PlatformTenantDetail>((id) => firstValueFrom(this.api.tenant(id)), POLL_MS);
  protected readonly data = this.live.data;
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly info = computed(() => tenantInfo(this.data()!, location));
  protected readonly failure = computed(() => platformFailure(this.live.error(), 'thông tin rạp'));
  /** 400: id trên địa chỉ sai dạng. */
  protected readonly missing = computed(() => [400, 404].includes(this.live.error()?.status ?? 0));
  /** ?cap-lai=1: rạp vừa tạo mà chưa ai thấy mật khẩu tạm của chủ rạp. */
  protected readonly ask = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((q) => q.has('cap-lai'))), { requireSync: true });

  constructor() {
    // /rap/a sang /rap/b vẫn là component này.
    effect(() => {
      const id = this.id();
      untracked(() => this.live.open(id));
    });
  }
}
