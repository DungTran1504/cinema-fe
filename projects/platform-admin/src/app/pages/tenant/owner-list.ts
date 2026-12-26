import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, output, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, IssuedStaff, PlatformApi, StaffMember } from '@cinema/api-client';
import { attempt, SessionStore, TempPasswordComponent, why } from '@cinema/staff';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, StatusBadgeComponent, ToastService } from '@cinema/ui';
import { neverSeen, refusal, uncertain } from './tenant.model';
import { NONE } from '../tenants/tenants.model';

const WARNING = 'Mật khẩu cũ và mọi phiên đang mở của người này hết dùng ngay.';

interface Question {
  owner: StaffMember;
  title: string;
  text: string;
  /** Lần trước mất phản hồi: mật khẩu cũ có thể đã hết dùng mà chưa ai có mật khẩu mới. */
  lost?: boolean;
}

interface State {
  question?: Question;
  sending?: boolean;
  /** Mật khẩu tạm chỉ nằm ở đây; đóng hộp hoặc rời trang là bỏ. */
  issued?: IssuedStaff;
}

/** Rạp, chủ rạp và người bấm, chốt lúc gửi: trả lời có thể về sau khi đã sang rạp khác. */
interface Target {
  tenantId: string;
  owner: StaffMember;
  userId?: string;
}

/** Các chủ rạp của một rạp, cấp lại mật khẩu tạm cho từng người. */
@Component({
  selector: 'app-owner-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, StatusBadgeComponent, TempPasswordComponent],
  styles: `
    :host { display: contents; }
    ul { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    ul.is-old { opacity: 0.6; }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
    .ol-who { min-width: 0; overflow-wrap: anywhere; }
    /* Chữ của nút thẳng lề với chữ bên trên. */
    .ol-act { margin-left: -12px; }
  `,
  template: `
    @let s = state();
    <ul [class.is-old]="offline()">
      @for (o of owners(); track o.id) {
        <li>
          <span class="ol-who">{{ o.name }} · {{ o.email }}</span>
          @if (!o.active) {
            <cb-status-badge status="locked" />
          } @else {
            @if (o.mustChangePassword) {
              <cb-status-badge tone="warning" icon="clock">Chờ đổi mật khẩu</cb-status-badge>
            }
            <button cbButton class="ol-act" variant="ghost" size="sm" [attr.data-owner]="o.id" [disabled]="offline()" [attr.aria-label]="'Cấp lại mật khẩu tạm cho ' + o.name" (click)="open(o)">Cấp lại mật khẩu tạm</button>
          }
        </li>
      } @empty {
        <li>{{ none }}</li>
      }
    </ul>
    @if (s.question; as q) {
      <cb-dialog tone="warning" icon="triangle-alert" [title]="q.title" [description]="q.text" [dismissible]="!s.sending" [backdropDismiss]="false" (dismiss)="close(q.owner)">
        <ng-container cbActions>
          <button cbButton [attr.data-autofocus]="q.lost ? null : ''" [disabled]="!!s.sending" (click)="close(q.owner)">{{ q.lost ? 'Để sau' : 'Hủy' }}</button>
          <button cbButton data-reissue variant="primary" [disabled]="offline()" [loading]="!!s.sending" (click)="reissue(q)">Cấp lại mật khẩu tạm</button>
        </ng-container>
      </cb-dialog>
    }
    @if (s.issued; as i) {
      <app-temp-password to="chủ rạp" [staff]="i" (dismiss)="close(i)" />
    }
  `,
})
export class OwnerListComponent {
  readonly tenantId = input.required<string>();
  readonly owners = input.required<StaffMember[]>();
  /** Rạp vừa tạo mà chưa ai thấy mật khẩu tạm (?cap-lai=1): mở sẵn hộp hỏi. */
  readonly ask = input(false);
  readonly offline = input(false);
  readonly changed = output<void>();

  private readonly api = inject(PlatformApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private gone = false;

  private readonly userId = computed(() => this.session.user()?.id);
  /** Sang rạp khác, đăng xuất, người khác đăng nhập: bắt đầu lại từ đầu, mật khẩu đang hiện mất theo. */
  protected readonly state = linkedSignal<string, State>({ source: () => `${this.tenantId()} ${this.userId()}`, computation: () => ({}) });
  protected readonly none = NONE;

  constructor() {
    effect(() => {
      if (this.ask()) untracked(() => this.invite());
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      const { question, sending, issued } = this.state();
      this.state.set({});
      // Đang gửi thì chờ có kết quả rồi mới nói.
      if (sending) return;
      if (issued) this.remind(this.target(issued), `Đã cấp mật khẩu tạm mới cho ${issued.name}. Nếu chưa kịp chép thì bạn mở rạp rồi cấp lại nhé.`);
      else if (question?.lost) this.remind(this.target(question.owner), maybe(question.owner));
    });
  }

  protected open(owner: StaffMember, before = ''): void {
    this.state.set({ question: { owner, title: `Cấp lại mật khẩu cho ${owner.name}?`, text: before + WARNING } });
  }

  protected close({ id }: StaffMember): void {
    if (this.state().sending) return;
    this.state.set({});
    this.refocus(`[data-owner="${id}"]`);
  }

  protected async reissue({ owner }: Question): Promise<void> {
    if (this.state().sending) return;
    const at = this.target(owner);
    this.state.update((s) => ({ ...s, sending: true }));
    const { ok, error } = await attempt(this.api.reissueOwnerPassword(at.tenantId, owner.id));
    if (!this.here(at)) return this.sayLate(at, error);
    // 401: đã có hộp thoại hết phiên, đăng nhập lại ở tab khác thì bấm tiếp được.
    if (error?.status === 401) return this.state.update((s) => ({ ...s, sending: false }));
    this.changed.emit();
    if (ok) return this.state.set({ issued: ok });
    if (uncertain(error)) {
      const text = `${why(error)}, chưa rõ đã cấp chưa. Mật khẩu cũ có thể đã hết dùng, bạn cấp lại để lấy mật khẩu mới nhé.`;
      this.state.set({ question: { owner, title: `Chưa nhận được mật khẩu tạm của ${owner.name}`, text, lost: true } });
      return this.refocus('[data-reissue]');
    }
    this.toast.show({ tone: 'danger', message: refusal(error, 'chủ rạp') });
    this.state.set({});
    this.refocus(`[data-owner="${owner.id}"]`);
  }

  private invite(): void {
    // Tải lại trang thì không mời lần nữa.
    void this.router.navigate([], { queryParams: { 'cap-lai': null }, queryParamsHandling: 'merge', replaceUrl: true });
    const { question, issued } = this.state();
    if (question || issued) return;
    const [first, ...others] = this.owners().filter(neverSeen);
    if (first && !others.length) return this.open(first, 'Rạp đã được tạo nhưng chưa ai thấy mật khẩu tạm. ');
    if (first) this.toast.show({ tone: 'info', message: `Rạp có ${others.length + 1} chủ rạp chưa đăng nhập lần nào. Bạn bấm Cấp lại mật khẩu tạm ở đúng người nhé.`, duration: 0 });
    else if (this.owners().some((o) => o.active)) this.toast.show({ tone: 'info', message: 'Chủ rạp đã đăng nhập rồi, không cần cấp lại mật khẩu tạm.' });
  }

  private target(owner: StaffMember): Target {
    return { tenantId: this.tenantId(), owner, userId: this.userId() };
  }

  /** Vẫn đang xem rạp đó, vẫn người đó. */
  private here({ tenantId, userId }: Target): boolean {
    return !this.gone && this.tenantId() === tenantId && this.userId() === userId;
  }

  /** Kết quả về sau khi đã rời trang; đăng xuất hoặc người khác đăng nhập thì không nói gì. */
  private sayLate(at: Target, error?: ApiError): void {
    if (this.userId() !== at.userId || error?.status === 401) return;
    const { name } = at.owner;
    if (!error) this.remind(at, `Đã cấp mật khẩu tạm mới cho ${name} nhưng chưa ai thấy. Mật khẩu cũ đã hết dùng, bạn mở rạp rồi cấp lại nhé.`);
    else this.remind(at, uncertain(error) ? maybe(at.owner) : `Chưa cấp lại được mật khẩu cho ${name}. ${refusal(error, 'chủ rạp')}`);
  }

  private remind({ tenantId }: Target, message: string): void {
    this.toast.show({ tone: 'warning', message, action: 'Mở rạp', onAction: () => void this.router.navigate(['/rap', tenantId]), duration: 0 });
  }

  /** Nút vừa bấm biến mất hoặc đang khóa làm rơi focus thì đưa về nút này. */
  private refocus(selector: string): void {
    afterNextRender(
      () => {
        const now = document.activeElement;
        if (!now || now === document.body || now.matches('[disabled]')) this.host.querySelector<HTMLElement>(selector)?.focus();
      },
      { injector: this.injector },
    );
  }
}

const maybe = ({ name }: StaffMember) => `Chưa rõ đã cấp lại mật khẩu cho ${name} chưa. Mật khẩu cũ có thể đã hết dùng, bạn mở rạp rồi cấp lại nhé.`;
