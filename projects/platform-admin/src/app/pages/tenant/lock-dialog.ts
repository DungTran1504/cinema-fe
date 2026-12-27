import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injectable, Injector, input, output, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { PlatformApi, PlatformTenant, TenantStatus } from '@cinema/api-client';
import { attempt, SessionStore, why } from '@cinema/staff';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective, ToastService } from '@cinema/ui';
import { PlatformData } from '../../core/platform-data';
import { refusal, uncertain } from './tenant.model';

const TEXT = 'Trang bán vé và quầy ngừng bán ngay, trang quản trị của rạp chỉ còn xem được. Vé đã bán vẫn soát được; đơn đang chờ thanh toán vẫn trả được và ra vé.';
const VERB: Record<TenantStatus, string> = { LOCKED: 'khóa', ACTIVE: 'mở khóa' };

export interface LockResult {
  done: boolean;
  /** Vì sao chưa đổi được; trống khi hết phiên, đã có hộp thoại riêng. */
  trouble?: string;
}

/** Khóa, mở khóa một rạp. TenantPage cung cấp. */
@Injectable()
export class TenantLock {
  private readonly api = inject(PlatformApi);
  private readonly overview = inject(PlatformData).live;
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);

  /** `here`: lúc có kết quả còn đang xem rạp đó không. Không còn thì chưa đổi được cũng báo bằng thông báo, và trả undefined. */
  async set({ id, name }: PlatformTenant, status: TenantStatus, here: () => boolean): Promise<LockResult | undefined> {
    const userId = this.session.user()?.id;
    const { done, trouble, again } = await this.send(id, status);
    // Đã đăng xuất hoặc người khác đăng nhập: không phải việc của họ.
    if (this.session.user()?.id !== userId) return undefined;
    if (done) {
      this.toast.show({ tone: 'success', message: `Đã ${VERB[status]} ${name}` });
      void this.overview.reload();
    }
    if (here()) return { done, trouble: again ? `${trouble} Bạn bấm lại nhé.` : trouble };
    if (trouble) this.toast.show({ tone: 'warning', title: name, message: trouble, action: 'Mở rạp', onAction: () => void this.router.navigate(['/rap', id]), duration: 0 });
    return undefined;
  }

  private async send(id: string, status: TenantStatus): Promise<LockResult & { again?: boolean }> {
    const { error } = await attempt(this.api.setStatus(id, status));
    if (!error) return { done: true };
    if (error.status === 401) return { done: false };
    const unsynced = error.code === 'SYNC_FAILED';
    if (!unsynced && !uncertain(error)) return { done: false, trouble: refusal(error, 'rạp') };
    const { ok: now } = await attempt(this.api.tenant(id));
    if (now?.tenant.status === status) return { done: true };
    const reason = unsynced ? 'Dịch vụ đặt vé chưa nhận' : why(error);
    return { done: false, trouble: now ? `${reason} nên chưa ${VERB[status]} được.` : `${reason}, chưa rõ đã ${VERB[status]} chưa.`, again: true };
  }
}

/** Hỏi trước khi khóa: phải gõ lại tên miền con. */
@Component({
  selector: 'app-lock-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective],
  styles: `
    :host { display: contents; }
    form { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; text-align: left; }
    .lk-bad { color: var(--danger); }
  `,
  template: `
    <cb-dialog tone="danger" icon="lock" [title]="'Khóa ' + tenant().name + '?'" [description]="about" [dismissible]="!sending()" [backdropDismiss]="false" (dismiss)="close()">
      <form id="lk-form" novalidate (submit)="$event.preventDefault(); lock()">
        <cb-text-field [label]="'Gõ ' + tenant().slug + ' để xác nhận'">
          <input #box cbInput data-autofocus [mono]="true" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" [readOnly]="sending()" [value]="typed()" (input)="typed.set(box.value)" />
        </cb-text-field>
        <span class="ad-cap">Mở khóa lại được bất cứ lúc nào, dữ liệu không mất.</span>
        @if (trouble(); as text) {
          <div class="ad-banner ad-banner--danger" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="lk-bad"></svg>
            <span>{{ text }}</span>
          </div>
        }
      </form>
      <ng-container cbActions>
        <button cbButton variant="ghost" [disabled]="sending()" (click)="close()">Hủy</button>
        <button #submit cbButton variant="danger" icon="lock" type="submit" form="lk-form" [disabled]="!ready()" [loading]="sending()">Khóa rạp</button>
      </ng-container>
    </cb-dialog>
  `,
})
export class LockDialogComponent {
  readonly tenant = input.required<PlatformTenant>();
  readonly offline = input(false);
  readonly done = output<void>();
  readonly dismiss = output<void>();

  private readonly locker = inject(TenantLock);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly submit = viewChild.required('submit', { read: ElementRef<HTMLElement> });
  private gone = false;

  protected readonly about = TEXT;
  protected readonly typed = signal('');
  protected readonly sending = signal(false);
  protected readonly trouble = signal<string | undefined>(undefined);
  protected readonly ready = computed(() => !this.offline() && this.typed().trim() === this.tenant().slug);

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
    // Người khác vừa khóa, hoặc lần trước chưa rõ mà thật ra đã khóa.
    effect(() => {
      const { status, name } = this.tenant();
      if (status !== 'LOCKED' || this.sending()) return;
      untracked(() => {
        this.toast.show({ tone: 'info', message: `${name} đã được khóa` });
        this.done.emit();
      });
    });
  }

  /** Kiểm lại ở đây: phím Esc có thể tới trước khi hộp kịp vẽ lại. */
  protected close(): void {
    if (!this.sending()) this.dismiss.emit();
  }

  protected async lock(): Promise<void> {
    if (this.sending() || !this.ready()) return;
    const t = this.tenant();
    this.trouble.set(undefined);
    this.sending.set(true);
    const r = await this.locker.set(t, 'LOCKED', () => !this.gone && this.tenant().id === t.id);
    if (!r) return;
    if (r.done) return this.done.emit();
    this.sending.set(false);
    this.trouble.set(r.trouble);
    // Khóa nút lúc gửi làm rơi focus; hết phiên thì focus đang ở hộp Đăng nhập lại.
    if (r.trouble) afterNextRender(() => this.submit().nativeElement.focus(), { injector: this.injector });
  }
}
