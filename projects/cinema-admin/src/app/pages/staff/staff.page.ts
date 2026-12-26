import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, signal } from '@angular/core';
import { IssuedStaff, ServerClock, StaffApi, StaffMember } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import { ActionsSlotDirective, ButtonComponent, CellDirective, DataTableComponent, DialogComponent, ErrorStateComponent, StatusBadgeComponent, TableColumn, ToastService } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { pollWhileVisible } from '../../shared/poll';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { attempt, unsure, why } from '../../shared/unsure';
import { StaffFormComponent } from './staff-form';
import { avatarOf, clusterText, lastSeen, lateNotice, refusal, ROLES, rolesOf, staffState } from './staff.model';
import { TempPasswordComponent } from './temp-password';

const POLL_MS = 60_000;
const CLOCK_MS = 30_000;

const COLUMNS: TableColumn[] = [
  { key: 'name', header: 'Nhân viên' },
  { key: 'role', header: 'Vai trò', width: '150px' },
  { key: 'cluster', header: 'Cụm rạp', width: '180px' },
  { key: 'status', header: 'Trạng thái', width: '160px' },
  { key: 'last', header: 'Hoạt động', width: '160px', muted: true },
  { key: 'act', header: 'Thao tác', srHeader: true, width: '120px', align: 'right' },
];

/** Hộp mời cấp lại mật khẩu tạm khi một lời gọi mất phản hồi. */
interface Offer {
  member: StaffMember;
  title: string;
  text: string;
}

/** Nhân viên của rạp, chỉ chủ rạp vào được. */
@Component({
  selector: 'app-staff-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsSlotDirective,
    ButtonComponent,
    CellDirective,
    DataTableComponent,
    DialogComponent,
    ErrorStateComponent,
    LiveIndicatorComponent,
    StaffFormComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
    TempPasswordComponent,
  ],
  templateUrl: './staff.page.html',
  styleUrl: './staff.page.css',
})
export class StaffPage {
  private readonly staff = inject(StaffApi);
  private readonly clock = inject(ServerClock);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionStore);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly rap = inject(RapStore);
  private gone = false;

  /** Bản vừa lưu, đè lên danh sách tới khi có lượt hỏi bắt đầu sau lúc lưu. */
  private readonly fresh = signal<StaffMember[]>([]);
  protected readonly live = new LiveData<StaffMember[]>(() => this.load(), POLL_MS);
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'danh sách nhân viên'));

  private readonly tick = signal(0);
  private readonly nowMs = computed(() => {
    this.tick();
    this.live.at();
    return Date.now() + this.clock.offsetMs;
  });
  protected readonly rows = computed(() => {
    const list = this.live.data();
    if (!list) return undefined;
    const fresh = this.fresh();
    const added = fresh.filter((m) => !list.some((x) => x.id === m.id));
    return [...list.map((m) => fresh.find((x) => x.id === m.id) ?? m), ...added].map((m) => ({
      m,
      avatar: avatarOf(m.name),
      roles: rolesOf(m),
      clusters: clusterText(m, this.rap.cinemas()),
      state: staffState(m),
      last: lastSeen(m, this.nowMs()),
      owner: m.roles.includes('TENANT_OWNER'),
      waiting: m.active && m.mustChangePassword,
    }));
  });

  /** Hộp mời/sửa đang mở; không có `edit` là mời mới. */
  protected readonly form = signal<{ edit?: StaffMember } | undefined>(undefined);
  /** Mật khẩu tạm chỉ nằm ở đây; đóng hộp hoặc rời trang là bỏ. */
  protected readonly issued = signal<IssuedStaff | undefined>(undefined);
  protected readonly offer = signal<Offer | undefined>(undefined);
  /** Người đang được cấp lại mật khẩu tạm. */
  protected readonly issuing = signal<string | undefined>(undefined);

  protected readonly columns = COLUMNS;
  protected readonly roles = Object.values(ROLES);
  protected readonly rowKey = (r: { m: StaffMember }) => r.m.id;

  constructor() {
    const stop = pollWhileVisible(() => this.tick.update((n) => n + 1), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.issued.set(undefined);
      stop();
    });
    this.live.open('nhan-vien');
  }

  protected closeForm(): void {
    const id = this.form()?.edit?.id;
    this.form.set(undefined);
    // Hộp có thể vừa báo người này đã bị xóa hoặc đổi ở nơi khác.
    void this.live.reload();
    this.refocus(id);
  }

  protected onSaved(m: IssuedStaff | StaffMember): void {
    const edit = this.form()?.edit;
    this.form.set(undefined);
    this.keep(m);
    if (!edit && 'tempPassword' in m && m.tempPassword) return this.issued.set(m);
    let message = `Đã lưu ${m.name}`;
    if (!edit) message = `Đã tạo tài khoản ${m.name}`;
    else if (edit.active !== m.active) message = `${m.active ? 'Đã mở khóa' : 'Đã khóa'} tài khoản của ${m.name}`;
    this.toast.show({ tone: 'success', message });
    this.refocus(m.id);
  }

  protected onLost(member: StaffMember): void {
    this.form.set(undefined);
    this.keep(member);
    this.offer.set({
      member,
      title: `Đã tạo tài khoản ${member.name}`,
      text: 'Mất phản hồi lúc tạo nên chưa ai thấy mật khẩu tạm. Bạn cấp lại để lấy mật khẩu mới nhé.',
    });
  }

  protected onKnown(member: StaffMember): void {
    this.form.set(undefined);
    this.keep(member);
    this.offer.set({
      member,
      title: `${member.name} đã có tài khoản`,
      text: 'Email này đã được mời nhưng chưa đăng nhập lần nào. Chưa ai có mật khẩu tạm thì bạn cấp lại để lấy mật khẩu mới nhé. Vai trò và cụm giữ như lần mời trước.',
    });
  }

  protected async reissue(member: StaffMember): Promise<void> {
    if (this.issuing()) return;
    this.form.set(undefined);
    this.issuing.set(member.id);
    const userId = this.session.user()?.id;
    const { ok, error } = await attempt(this.staff.reissuePassword(member.id));
    if (this.gone) {
      const message = this.session.user()?.id === userId ? lateNotice(`cấp mật khẩu tạm cho ${member.name}`, error, true) : undefined;
      if (message) this.toast.show({ tone: 'warning', message, duration: 0 });
      return;
    }
    this.issuing.set(undefined);
    if (!error) {
      this.offer.set(undefined);
      this.keep(ok);
      return this.issued.set(ok);
    }
    // 401: đã có hộp thoại hết phiên.
    if (error.status === 401) return;
    void this.live.reload();
    if (unsure(error)) {
      const text = `${why(error)}, chưa rõ đã cấp chưa. Mật khẩu cũ có thể đã hết dùng, bạn cấp lại để lấy mật khẩu mới nhé.`;
      this.offer.set({ member, title: `Chưa nhận được mật khẩu tạm của ${member.name}`, text });
      return this.focus('[data-offer]');
    }
    this.offer.set(undefined);
    this.toast.show({ tone: 'danger', message: refusal(error) });
    this.refocus(member.id);
  }

  protected closeIssued(): void {
    const id = this.issued()?.id;
    this.issued.set(undefined);
    this.refocus(id);
  }

  protected closeOffer(): void {
    const id = this.offer()?.member.id;
    this.offer.set(undefined);
    this.refocus(id);
  }

  /** Chép từng trường: bản vừa cấp còn mang mật khẩu tạm. */
  private keep({ id, email, name, roles, cinemaIds, active, mustChangePassword, tempPasswordExpiresAt, lastSeenAt }: StaffMember): void {
    const m = { id, email, name, roles, cinemaIds, active, mustChangePassword, tempPasswordExpiresAt, lastSeenAt };
    this.fresh.update((list) => [...list.filter((x) => x.id !== id), m]);
    void this.live.reload();
  }

  private async load(): Promise<StaffMember[]> {
    // Cụm người khác vừa thêm. Lỗi thì giữ danh sách đang có.
    this.rap.refreshCinemas().catch(() => undefined);
    const before = this.fresh();
    const list = await firstValueFrom(this.staff.members());
    this.fresh.update((all) => all.filter((m) => !before.includes(m)));
    return list;
  }

  /** Hộp trả focus về nút đã mở nó; nút đó mất hoặc vừa bị khóa thì về nút khác của dòng, rồi tới nút mời. */
  private refocus(id?: string): void {
    this.focus(...(id ? [`[data-staff="${id}"]:not([disabled])`] : []), '[data-invite]');
  }

  private focus(...selectors: string[]): void {
    afterNextRender(
      () => {
        const now = document.activeElement;
        if (now && now !== document.body && !now.matches('[disabled]')) return;
        selectors.map((s) => this.host.querySelector<HTMLElement>(s)).find(Boolean)?.focus();
      },
      { injector: this.injector },
    );
  }
}
