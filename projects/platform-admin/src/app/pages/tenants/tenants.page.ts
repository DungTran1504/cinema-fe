import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import { StaleBannerComponent } from '@cinema/staff';
import {
  ActionsSlotDirective,
  ButtonComponent,
  CellDirective,
  DataTableComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  IconDirective,
  SkeletonComponent,
  StatCardComponent,
  StatusBadgeComponent,
  TableColumn,
} from '@cinema/ui';
import { GRAFANA_URL } from '../../core/platform-app';
import { PlatformData, platformFailure } from '../../core/platform-data';
import { TenantMarkComponent } from '../../shared/tenant-mark';
import { cards, matches, TenantRow, toRow } from './tenants.model';

const COLUMNS: TableColumn[] = [
  { key: 'name', header: 'Rạp' },
  { key: 'host', header: 'Tên miền con', width: '260px' },
  { key: 'status', header: 'Trạng thái', width: '170px' },
  { key: 'cinemas', header: 'Số cụm', width: '100px', align: 'right' },
  { key: 'tickets', header: 'Vé tháng này', width: '140px', align: 'right' },
  { key: 'created', header: 'Tạo ngày', width: '130px' },
  { key: 'act', header: 'Thao tác', srHeader: true, width: '110px', align: 'right' },
];

/** Danh sách rạp kèm số liệu chung của nền tảng; ô tìm nằm ở khung. */
@Component({
  selector: 'app-tenants-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CellDirective,
    DataTableComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatCardComponent,
    StatusBadgeComponent,
    TenantMarkComponent,
  ],
  templateUrl: './tenants.page.html',
  styleUrl: './tenants.page.css',
})
export class TenantsPage {
  /** Query ?tim=; lặp hai lần thì là mảng. */
  readonly tim = input<unknown>();

  protected readonly live = inject(PlatformData).live;
  protected readonly grafana = inject(GRAFANA_URL);
  protected readonly data = this.live.data;
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly cards = computed(() => cards(this.data()!));
  protected readonly query = computed(() => {
    const tim = this.tim();
    return typeof tim === 'string' ? tim.trim() : '';
  });
  /** Tách khỏi phần lọc để gõ tìm không phải dựng lại các dòng. */
  private readonly all = computed(() => (this.data()?.tenants ?? []).map((t) => toRow(t, location.host)));
  protected readonly rows = computed(() => this.all().filter((r) => matches(r.tenant, this.query())));
  protected readonly failure = computed(() => platformFailure(this.live.error(), 'danh sách rạp'));

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (r: TenantRow) => r.tenant.id;
}
