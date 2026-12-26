import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, linkedSignal, output } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, PlatformApi } from '@cinema/api-client';
import { attempt, SessionStore, UnsavedChanges } from '@cinema/staff';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, IconDirective, StatusBadgeComponent, ToastService } from '@cinema/ui';
import { KeyJob, keyTrouble, refusal, uncertain, webhookBadge } from './tenant.model';

const SHOW_MS = 30_000;
const MASK = '•'.repeat(16);
const SYNCED = 'Đã đồng bộ lại, ba nơi đang dùng cùng một khóa';

interface State {
  /** Khóa vừa tạo; chỉ nằm ở đây. */
  secret?: string;
  shown?: boolean;
  asking?: boolean;
  busy?: KeyJob;
  /** Lời nhắc bấm Đồng bộ lại. */
  trouble?: string;
}

/** Rạp và người bấm, chốt lúc gửi: trả lời có thể về sau khi đã sang rạp khác. */
interface Target {
  id: string;
  name: string;
  userId?: string;
  /** Lời nhắc đang có từ lần trước. */
  trouble?: string;
}

/** Merchant thanh toán của một rạp. Khóa bí mật chỉ có trong lời trả lời lúc tạo lại, nên không nơi nào khác được giữ. */
@Component({
  selector: 'app-merchant-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, IconDirective, StatusBadgeComponent],
  styles: `
    :host { display: contents; }
    .mc-body { gap: 16px; padding: 18px 20px; }
    .mc-body.is-old { opacity: 0.6; }
    .mc-field { gap: 6px; }
    .mc-label { font-weight: 600; }
    .mc-icon { border: 0; background: transparent; }
    /* Khóa dài hơn ô thì xuống dòng, để chép tay được. */
    .pf-secret .mc-key.is-shown { padding: 6px 0; overflow-wrap: anywhere; white-space: normal; }
    .mc-foot { padding-top: 14px; border-top: 1px solid var(--line); }
    .mc-foot .ad-cap { flex: 1; }
    .mc-bad { color: var(--danger); }
    .mc-strip { align-items: center; }
  `,
  template: `
    @let s = state();
    <section class="ad-card" aria-labelledby="tn-pay">
      <div class="ad-cardhead">
        <h2 id="tn-pay" class="ad-h2">Merchant thanh toán thử nghiệm</h2>
        <span class="ad-spacer"></span>
        @if (badge(); as b) {
          <span title="24 giờ qua"><cb-status-badge [tone]="b.tone" icon="webhook">{{ b.text }}</cb-status-badge></span>
        }
      </div>
      <div class="ad-col mc-body" [class.is-old]="offline()">
        @if (s.trouble) {
          <div class="ad-banner ad-banner--danger mc-strip" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="mc-bad"></svg>
            <span class="ad-spacer">{{ s.trouble }}</span>
            <button cbButton data-resync size="sm" icon="refresh-cw" [disabled]="offline() || !!s.busy" [loading]="s.busy === 'resync'" (click)="send('resync')">Đồng bộ lại</button>
          </div>
        }
        <div class="ad-col mc-field">
          <span class="mc-label">Mã merchant</span>
          <div class="pf-secret">
            <span #codeBox>{{ code() }}</span>
            <button type="button" class="ad-iconbtn mc-icon" aria-label="Sao chép mã merchant" (click)="copy('Mã merchant', code(), codeBox)"><svg cbIcon name="copy" [size]="16"></svg></button>
          </div>
        </div>
        <div class="ad-col mc-field">
          <span class="mc-label">Khóa bí mật</span>
          <div class="pf-secret">
            <span #keyBox data-key class="mc-key" [class.is-shown]="s.shown" [attr.aria-hidden]="s.shown ? null : 'true'">{{ s.shown ? s.secret : mask }}</span>
            @if (s.secret) {
              <button type="button" class="ad-iconbtn mc-icon" aria-label="Hiện khóa bí mật" [attr.aria-pressed]="!!s.shown" (click)="show(!s.shown)"><svg cbIcon [name]="s.shown ? 'eye-off' : 'eye'" [size]="16"></svg></button>
              <button type="button" class="ad-iconbtn mc-icon" data-copy-key aria-label="Sao chép khóa bí mật" (click)="copy('Khóa bí mật', s.secret, keyBox)"><svg cbIcon name="copy" [size]="16"></svg></button>
            }
          </div>
          <span class="ad-cap">{{ s.secret ? 'Khóa mới chỉ xem được tới khi bạn rời trang này, và tự che sau 30 giây.' : 'Khóa chỉ hiện một lần, ngay sau khi tạo lại.' }}</span>
        </div>
        <div class="ad-row mc-foot">
          <span class="ad-cap">Tạo lại khóa: khóa cũ ngừng hoạt động ngay.</span>
          <button cbButton data-regenerate size="sm" icon="refresh-cw" [disabled]="offline() || s.busy === 'resync'" (click)="set({ asking: true })">Tạo lại khóa</button>
        </div>
      </div>
    </section>
    @if (s.asking) {
      <cb-dialog tone="warning" icon="triangle-alert" title="Tạo lại khóa bí mật?" description="Khóa cũ ngừng hoạt động ngay. Giao dịch đang chờ vẫn được xử lý bằng khóa mới."
        [dismissible]="!s.busy" (dismiss)="set({ asking: false })">
        <ng-container cbActions>
          <button cbButton data-autofocus [disabled]="!!s.busy" (click)="set({ asking: false })">Hủy</button>
          <button cbButton variant="primary" [disabled]="offline()" [loading]="!!s.busy" (click)="send('regenerate')">Tạo lại khóa</button>
        </ng-container>
      </cb-dialog>
    }
  `,
})
export class MerchantCardComponent {
  readonly tenantId = input.required<string>();
  /** Tên rạp, để lời nhắc sau khi rời trang nói rõ là của rạp nào. */
  readonly name = input.required<string>();
  readonly code = input.required<string>();
  readonly webhooks = input.required<{ sent: number; total: number } | null>();
  readonly offline = input(false);
  readonly changed = output<void>();

  private readonly api = inject(PlatformApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private gone = false;
  private timer?: ReturnType<typeof setTimeout>;

  private readonly userId = computed(() => this.session.user()?.id);
  /** Sang rạp khác, đăng xuất, người khác đăng nhập: bắt đầu lại từ đầu, khóa cũ mất theo. */
  protected readonly state = linkedSignal<string, State>({ source: () => `${this.tenantId()} ${this.userId()}`, computation: () => ({}) });
  protected readonly badge = computed(() => webhookBadge(this.webhooks()));
  protected readonly mask = MASK;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const pending = computed(() => (this.state().busy ? 'Khóa bí mật đang gửi dở.' : this.state().trouble));
    // Tải lại trang hay đăng xuất thì lời nhắc ở thông báo cũng mất.
    inject(UnsavedChanges).track(computed(() => !!pending()), destroyRef, pending);
    destroyRef.onDestroy(() => {
      this.gone = true;
      clearTimeout(this.timer);
      const { trouble, busy } = this.state();
      this.state.set({});
      // Đang gửi thì chờ có kết quả rồi mới nói.
      if (trouble && !busy) this.remind(this.target(), trouble);
    });
  }

  protected set(patch: Partial<State>): void {
    this.state.update((s) => ({ ...s, ...patch }));
  }

  protected show(shown: boolean): void {
    clearTimeout(this.timer);
    this.set({ shown });
    if (shown) this.timer = setTimeout(() => this.set({ shown: false }), SHOW_MS);
  }

  protected async copy(what: string, value: string, box: HTMLElement): Promise<void> {
    const at = this.target();
    try {
      await navigator.clipboard.writeText(value);
      this.toast.show({ tone: 'success', message: `Đã sao chép ${what.toLowerCase()}` });
    } catch {
      if (!this.here(at)) return;
      if (value === this.state().secret) this.show(true);
      this.draw(() => getSelection()?.selectAllChildren(box));
      this.toast.show({ tone: 'warning', message: `Trình duyệt không cho sao chép. ${what} đã được bôi chọn, bạn tự chép nhé.`, duration: 8000 });
    }
  }

  protected async send(job: KeyJob): Promise<void> {
    if (this.state().busy) return;
    const at = this.target();
    this.set({ busy: job });
    const { ok, error } = await this.call(job, at);
    if (!this.here(at)) return this.sayLate(job, at, error);
    this.set({ busy: undefined });
    if (ok) return this.done(ok.secret);
    // 401: đã có hộp thoại hết phiên.
    if (error.status === 401) return;
    const trouble = keyTrouble(job, error);
    // Chưa rõ thì khóa đang xem có thể đã hết dùng.
    this.set({ asking: false, trouble: trouble ?? at.trouble, ...(job === 'regenerate' && uncertain(error) && { secret: undefined, shown: false }) });
    if (!trouble) this.toast.show({ tone: 'danger', message: refusal(error, 'rạp') });
    this.refocus('[data-resync]');
  }

  private done(secret: string | null): void {
    this.set({ asking: false, trouble: undefined });
    if (secret) {
      this.set({ secret });
      this.show(true);
    }
    this.toast.show({ tone: 'success', message: secret ? 'Đã tạo lại khóa bí mật' : SYNCED });
    this.changed.emit();
    this.refocus(secret ? '[data-copy-key]' : '[data-regenerate]', !!secret);
  }

  private call(job: KeyJob, { id }: Target) {
    return attempt<{ secret: string | null }>(job === 'regenerate' ? this.api.regenerateSecret(id) : this.api.resyncMerchant(id));
  }

  private target(): Target {
    return { id: this.tenantId(), name: this.name(), userId: this.userId(), trouble: this.state().trouble };
  }

  /** Vẫn đang xem rạp đó, vẫn người đó. */
  private here({ id, userId }: Target): boolean {
    return !this.gone && this.tenantId() === id && this.userId() === userId;
  }

  /** Kết quả về sau khi đã rời trang; đăng xuất hoặc người khác đăng nhập thì không nói gì. */
  private sayLate(job: KeyJob, at: Target, error?: ApiError): void {
    if (this.userId() !== at.userId) return;
    const title = titleOf(at);
    if (error) {
      const trouble = keyTrouble(job, error) ?? at.trouble;
      if (trouble) this.remind(at, trouble);
      else if (error.status !== 401) this.toast.show({ tone: 'warning', title, message: `Chưa tạo lại được. ${refusal(error, 'rạp')}`, duration: 0 });
    } else if (job === 'resync') {
      this.toast.show({ tone: 'success', title, message: SYNCED });
    } else {
      const message = 'Đã tạo lại xong nhưng bạn rời trang trước khi khóa mới hiện ra. Rạp vẫn thanh toán được; cần xem khóa thì bạn tạo lại lần nữa.';
      this.toast.show({ tone: 'info', title, message, action: 'Mở rạp', onAction: () => void this.router.navigate(['/rap', at.id]), duration: 0 });
    }
  }

  /** Nhắc ngoài trang, đồng bộ được ngay tại thông báo. */
  private remind(at: Target, message: string): void {
    const again = async () => this.sayLate('resync', at, (await this.call('resync', at)).error);
    this.toast.show({ tone: 'warning', title: titleOf(at), message, action: 'Đồng bộ lại', onAction: () => void again(), duration: 0 });
  }

  /** Nút vừa bấm biến mất hoặc đang khóa làm rơi focus thì đưa về nút này; `always` thì đưa về dù chưa rơi. */
  private refocus(selector: string, always = false): void {
    this.draw(() => {
      const now = document.activeElement;
      if (always || !now || now === document.body || now.matches('[disabled]')) this.host.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  private draw(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}

const titleOf = ({ name }: Target) => `Khóa bí mật của ${name}`;
