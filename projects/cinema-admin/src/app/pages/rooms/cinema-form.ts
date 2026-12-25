import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { AdminCinemaView, ApiError, CinemaInput, StaffApi, toApiError } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective, ToastService } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { unsure } from '../../shared/unsure';

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
const nameKey = (s: string) => tidy(s).normalize('NFC').toLocaleLowerCase('vi');
const sameCinema = (c: AdminCinemaView, r: CinemaInput) => c.name === r.name && c.address === r.address && c.openingHours === r.openingHours;

/** Hộp thêm hoặc sửa một cụm rạp; lưu xong thì RapStore đã có bản mới. */
@Component({
  selector: 'app-cinema-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective],
  styles: `
    :host { display: contents; }
    .cf-form { display: flex; flex-direction: column; gap: 14px; margin-top: 4px; text-align: left; }
    .cf-bad { color: var(--danger); }
  `,
  template: `
    <cb-dialog icon="building-2" [title]="edit() ? 'Sửa thông tin cụm' : 'Thêm cụm rạp'" [dismissible]="!busy()" [backdropDismiss]="false" (dismiss)="close()">
      <form id="cf-form" class="cf-form" novalidate (submit)="$event.preventDefault(); save()">
        <cb-text-field label="Tên cụm rạp" [required]="true" [error]="nameError()">
          <input #nameBox cbInput data-autofocus type="text" maxlength="80" autocomplete="off" [readOnly]="busy()" [value]="name()" (input)="typeName(nameBox.value)" />
        </cb-text-field>
        <cb-text-field label="Địa chỉ">
          <input #addressBox cbInput type="text" maxlength="200" autocomplete="off" [readOnly]="busy()" [value]="address()" (input)="address.set(addressBox.value)" />
        </cb-text-field>
        <cb-text-field label="Giờ mở cửa" hint="Ví dụ 08:00 – 24:00">
          <input #hoursBox cbInput type="text" maxlength="40" autocomplete="off" [readOnly]="busy()" [value]="hours()" (input)="hours.set(hoursBox.value)" />
        </cb-text-field>
        @if (alert(); as text) {
          <div class="ad-banner ad-banner--danger" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="cf-bad"></svg>
            <span>{{ text }}</span>
          </div>
        }
      </form>
      <ng-container cbActions>
        <button cbButton [disabled]="busy()" (click)="close()">Hủy</button>
        <button #submit cbButton variant="primary" type="submit" form="cf-form" [disabled]="!canSave()" [loading]="busy()">Lưu cụm rạp</button>
      </ng-container>
    </cb-dialog>
  `,
})
export class CinemaFormComponent {
  /** Trống: thêm cụm. */
  readonly edit = input<AdminCinemaView>();
  readonly offline = input(false);
  readonly saved = output<AdminCinemaView>();
  readonly dismiss = output<void>();

  private readonly staff = inject(StaffApi);
  private readonly rap = inject(RapStore);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly nameBox = viewChild.required<ElementRef<HTMLInputElement>>('nameBox');
  private readonly submit = viewChild.required('submit', { read: ElementRef<HTMLButtonElement> });
  private gone = false;

  protected readonly name = linkedSignal(() => this.edit()?.name ?? '');
  protected readonly address = linkedSignal(() => this.edit()?.address ?? '');
  protected readonly hours = linkedSignal(() => this.edit()?.openingHours ?? '');
  protected readonly busy = signal(false);
  /** Bấm lưu rồi mới nhắc ô tên trống. */
  private readonly tried = signal(false);
  private readonly failure = signal<string | undefined>(undefined);
  /** Các lần thêm mất phản hồi. `known`: cụm có trước lần gửi đầu, để nhận ra cụm do chính hộp này tạo. */
  private readonly lost = signal<{ known: ReadonlySet<string>; names: string[] }>({ known: new Set(), names: [] });

  private readonly taken = computed(() => {
    const self = this.findOwn(this.rap.cinemas())?.id;
    return new Set(this.rap.cinemas().filter((c) => c.id !== self).map((c) => nameKey(c.name)));
  });
  protected readonly nameError = computed(() => {
    // Đang gửi thì danh sách có thể đã có chính cụm này.
    if (this.busy()) return undefined;
    if (!tidy(this.name())) return this.tried() ? 'Bạn nhập tên cụm rạp nhé' : undefined;
    return this.taken().has(nameKey(this.name())) ? 'Rạp đã có cụm tên này' : undefined;
  });
  protected readonly alert = computed(() => {
    if (this.busy()) return undefined;
    return this.failure() ?? (this.offline() ? 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.' : undefined);
  });
  protected readonly canSave = computed(() => !this.busy() && !this.offline() && !this.nameError());

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected typeName(text: string): void {
    this.tried.set(false);
    this.name.set(text);
  }

  /** Kiểm lại ở đây: phím Esc có thể tới trước khi hộp kịp vẽ lại. */
  protected close(): void {
    if (!this.busy()) this.dismiss.emit();
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) return;
    this.tried.set(true);
    this.failure.set(undefined);
    if (this.nameError()) return this.focusProblem();
    const [edit, userId] = [this.edit(), this.session.user()?.id];
    if (edit && this.name() === edit.name && this.address() === (edit.address ?? '') && this.hours() === (edit.openingHours ?? '')) return this.dismiss.emit();
    this.busy.set(true);
    const cinema = await this.store();
    // Đã đăng xuất trong lúc chờ thì cụm này không phải của người đang dùng.
    if (cinema && this.session.user()?.id === userId) {
      this.rap.putCinema(cinema);
      this.toast.show({ tone: 'success', message: `Đã lưu ${cinema.name}` });
    }
    if (this.gone) return;
    if (cinema) return this.saved.emit(cinema);
    this.busy.set(false);
    this.focusProblem();
  }

  /** Cụm đã nằm trên server đúng như trong hộp, hoặc undefined kèm lý do. */
  private async store(): Promise<AdminCinemaView | undefined> {
    const body: CinemaInput = { name: tidy(this.name()), address: tidy(this.address()) || null, openingHours: tidy(this.hours()) || null };
    let target = this.edit();
    if (!target) {
      // Lần trước có thể đã tạo xong, hoặc người khác vừa thêm cụm cùng tên: xem danh sách mới rồi mới gửi.
      const list = await this.look();
      if (list instanceof ApiError) return this.fail(list, this.lost().names.length > 0);
      if (!this.lost().names.length) this.lost.set({ known: new Set(list.map((c) => c.id)), names: [] });
      target = this.findOwn(list);
      if (target && sameCinema(target, body)) return target;
      if (list.some((c) => c.id !== target?.id && nameKey(c.name) === nameKey(body.name))) return undefined;
    }
    try {
      return await firstValueFrom(target ? this.staff.updateCinema(target.id, body) : this.staff.createCinema(body));
    } catch (err) {
      const e = toApiError(err);
      if (!unsure(e)) return this.fail(e);
      if (!target) this.lost.update(({ known, names }) => ({ known, names: [...names, body.name] }));
      const list = await this.look();
      if (list instanceof ApiError) return this.fail(e, true);
      const now = target ? list.find((c) => c.id === target.id) : this.findOwn(list);
      return now && sameCinema(now, body) ? now : this.fail(e);
    }
  }

  private look(): Promise<AdminCinemaView[] | ApiError> {
    return this.rap.refreshCinemas().catch(toApiError);
  }

  /** Cụm đang sửa, hoặc cụm do lần thêm mất phản hồi tạo ra. */
  private findOwn(list: AdminCinemaView[]): AdminCinemaView | undefined {
    const [edit, { known, names }] = [this.edit(), this.lost()];
    return edit ? list.find((c) => c.id === edit.id) : list.find((c) => !known.has(c.id) && names.includes(c.name));
  }

  private fail(e: ApiError, unknown = false): undefined {
    // 401: đã có hộp thoại hết phiên.
    if (e.status === 401) return undefined;
    const why = e.status === 0 ? 'Mất kết nối mạng' : 'Máy chủ đang lỗi';
    if (!unsure(e)) this.failure.set(e.message);
    else if (!unknown) this.failure.set(`${why} nên chưa lưu được. Bạn bấm lưu lại nhé.`);
    else this.failure.set(`${why}, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa${this.edit() ? ' nhé.' : ', không sợ tạo hai cụm.'}`);
    return undefined;
  }

  /** Nút lưu vừa khóa làm rơi focus: về ô tên khi tên sai, không thì về nút lưu. */
  private focusProblem(): void {
    afterNextRender(() => (this.nameError() ? this.nameBox() : this.submit()).nativeElement.focus(), { injector: this.injector });
  }
}
