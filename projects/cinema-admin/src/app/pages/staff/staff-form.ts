import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, input, OnInit, output, signal, viewChild, viewChildren } from '@angular/core';
import { AdminCinemaView, ApiError, IssuedStaff, StaffApi, StaffInput, StaffMember, StaffPatch } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective, ToastService } from '@cinema/ui';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { tidy } from '../../shared/name-key';
import { attempt, unsure, why } from '../../shared/unsure';
import { applied, emailKey, GRANTED, GrantedRole, isEmpty, lateNotice, refusal, ROLES, rolesOf, staffPatch } from './staff.model';

type Key = 'name' | 'email' | 'role' | 'cinemas';
/** Việc của nút vừa bấm, cũng là chữ trong câu báo. */
type Verb = 'tạo' | 'lưu' | 'khóa' | 'mở khóa';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Hộp mời hoặc sửa một nhân viên; danh sách tự làm mới không đụng tới những gì đang điền. */
@Component({
  selector: 'app-staff-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective],
  styles: `
    :host { display: contents; }
    /* Màn thấp: cuộn trong hộp thay vì mất nút lưu. */
    :host ::ng-deep .cb-dialog { max-height: 100%; overflow-y: auto; }
    .sm-form { display: flex; flex-direction: column; gap: 14px; margin-top: 4px; text-align: left; }
    .sm-group { gap: 8px; }
    .sm-label { font-weight: 600; }
    .sm-roles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .sm-row { flex-wrap: wrap; gap: 8px; }
    .sm-cluster { flex-direction: row; align-items: center; gap: 8px; max-width: 100%; overflow-wrap: anywhere; }
    .sm-cluster svg { flex: none; }
    .sm-bad { color: var(--danger); }
  `,
  template: `
    <cb-dialog icon="users" [title]="edit() ? 'Sửa nhân viên' : 'Mời nhân viên'" [description]="edit() ? undefined : intro" [dismissible]="!busy()" [backdropDismiss]="false" (dismiss)="close()">
      <form id="sm-form" class="sm-form" novalidate (submit)="$event.preventDefault(); save()">
        <cb-text-field label="Họ tên" [error]="errors().name">
          <input #nameBox cbInput data-autofocus required type="text" maxlength="80" autocomplete="off" [readOnly]="!!busy()" [value]="name()" (input)="name.set(nameBox.value); forget('name')" />
        </cb-text-field>
        <cb-text-field label="Email" prefixIcon="user" [error]="errors().email">
          <input #emailBox cbInput required type="email" maxlength="254" autocomplete="off" autocapitalize="none" spellcheck="false" [disabled]="!!edit()" [readOnly]="!!busy()"
            [value]="email()" (input)="email.set(emailBox.value); forget('email')" />
        </cb-text-field>
        <div class="ad-col sm-group">
          <span class="sm-label" id="sm-role">Vai trò</span>
          <div class="sm-roles" role="radiogroup" aria-labelledby="sm-role" aria-describedby="sm-role-hint sm-role-error">
            @for (r of roles; track r.id; let i = $index) {
              <button #roleBox type="button" class="ad-pick" role="radio" [attr.aria-checked]="role() === r.id" [tabIndex]="role() === r.id || (!role() && i === 0) ? 0 : -1"
                [disabled]="!!busy()" (click)="pickRole(r.id)" (keydown)="stepRole($event, i)"><b>{{ r.name }}</b><span class="ad-cap">{{ r.short }}</span></button>
            }
          </div>
          @if (edit()) {
            <span class="ad-cap" id="sm-role-hint">{{ many() }}Thay đổi có hiệu lực trong vòng 15 phút.</span>
          }
          @if (errors().role; as text) {
            <span class="cb-field__hint sm-bad" id="sm-role-error"><svg cbIcon name="circle-alert" [size]="16"></svg>{{ text }}</span>
          }
        </div>
        <div class="ad-col sm-group">
          <span class="sm-label" id="sm-cinema">Cụm rạp</span>
          <div class="ad-row sm-row" role="group" aria-labelledby="sm-cinema" aria-describedby="sm-cinema-hint sm-cinema-error">
            <button #clusterBox type="button" class="ad-pick sm-cluster" role="checkbox" [attr.aria-checked]="all()" [disabled]="!!busy()" (click)="pickAll()">
              <svg cbIcon [name]="all() ? 'check' : 'plus'" [size]="16"></svg>Mọi cụm
            </button>
            @for (c of cinemas(); track c.id) {
              <button type="button" class="ad-pick sm-cluster" role="checkbox" [attr.aria-checked]="picked().has(c.id)" [disabled]="!!busy()" (click)="pickCinema(c.id)">
                <svg cbIcon [name]="picked().has(c.id) ? 'check' : 'plus'" [size]="16"></svg>{{ c.name }}
              </button>
            }
          </div>
          @if (hidden().length; as n) {
            <span class="ad-cap" id="sm-cinema-hint">Còn quyền ở {{ n }} cụm không có trong danh sách này, lưu vẫn giữ nguyên.</span>
          }
          @if (errors().cinemas; as text) {
            <span class="cb-field__hint sm-bad" id="sm-cinema-error"><svg cbIcon name="circle-alert" [size]="16"></svg>{{ text }}</span>
          }
        </div>
        @if (edit(); as m) {
          <hr class="ad-rule" />
          <div class="ad-row sm-row">
            @if (m.active) {
              @if (!m.mustChangePassword) {
                <button cbButton variant="secondary" size="sm" [disabled]="!!busy() || offline()" (click)="ask.set('reissue')">Cấp lại mật khẩu tạm</button>
              }
              <button #activeButton cbButton variant="secondary" size="sm" icon="lock" [disabled]="!!busy() || offline()" [loading]="toggling()" (click)="ask.set('active')">Khóa tài khoản</button>
            } @else {
              <span class="ad-cap ad-spacer">Tài khoản đang khóa, không đăng nhập được.</span>
              <button #activeButton cbButton variant="secondary" size="sm" icon="lock-open" [disabled]="!!busy() || offline()" [loading]="toggling()"
                (click)="dirty() ? ask.set('active') : toggle(m)">Mở khóa</button>
            }
          </div>
        }
        @if (alert(); as text) {
          <div class="ad-banner ad-banner--danger" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="sm-bad"></svg>
            <span>{{ text }}</span>
          </div>
        }
      </form>
      <ng-container cbActions>
        <button cbButton variant="ghost" [disabled]="!!busy()" (click)="close()">Hủy</button>
        <button #submit cbButton variant="primary" type="submit" form="sm-form" [icon]="edit() ? undefined : 'arrow-right'" [disabled]="!canSave()" [loading]="!!busy() && !toggling()">{{ edit() ? 'Lưu thay đổi' : 'Tạo tài khoản' }}</button>
      </ng-container>
    </cb-dialog>
    @if (question(); as q) {
      <cb-dialog [tone]="q.tone" [icon]="q.icon" [title]="q.title" [description]="q.text" (dismiss)="ask.set(undefined)">
        <ng-container cbActions>
          <button cbButton data-autofocus (click)="ask.set(undefined)">Hủy</button>
          <button cbButton [variant]="q.tone === 'danger' ? 'danger' : 'primary'" (click)="agree(q.member)">{{ q.action }}</button>
        </ng-container>
      </cb-dialog>
    }
  `,
})
export class StaffFormComponent implements OnInit {
  /** Trống: mời người mới. */
  readonly edit = input<StaffMember>();
  readonly cinemas = input.required<AdminCinemaView[]>();
  readonly offline = input(false);
  readonly saved = output<IssuedStaff | StaffMember>();
  /** Đã tạo xong nhưng mất phản hồi: chưa ai thấy mật khẩu tạm. */
  readonly lost = output<StaffMember>();
  /** Email đã mời từ trước mà chưa ai đăng nhập: có thể chưa ai thấy mật khẩu tạm. */
  readonly known = output<StaffMember>();
  /** Đã đồng ý cấp lại mật khẩu tạm cho người đang sửa. */
  readonly reissue = output<StaffMember>();
  readonly dismiss = output<void>();

  private readonly staff = inject(StaffApi);
  private readonly rap = inject(RapStore);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly userId = this.session.user()?.id;
  private readonly injector = inject(Injector);
  private readonly nameBox = viewChild.required<ElementRef<HTMLElement>>('nameBox');
  private readonly emailBox = viewChild.required<ElementRef<HTMLElement>>('emailBox');
  private readonly roleBoxes = viewChildren<ElementRef<HTMLElement>>('roleBox');
  private readonly clusterBox = viewChild.required<ElementRef<HTMLElement>>('clusterBox');
  private readonly activeButton = viewChild('activeButton', { read: ElementRef<HTMLElement> });
  private readonly submit = viewChild.required('submit', { read: ElementRef<HTMLElement> });
  private gone = false;
  /** Email đã gửi tạo mà mất phản hồi. Ngay trước mỗi lần gửi, danh sách chưa có email đó. */
  private readonly sent = new Set<string>();

  protected readonly intro = 'Hệ thống tạo mật khẩu tạm, hiệu lực 48 giờ. Bạn gửi cho nhân viên, họ tự đặt mật khẩu ở lần đăng nhập đầu tiên.';
  protected readonly roles = GRANTED.map((id) => ({ id, ...ROLES[id] }));
  protected readonly name = signal('');
  protected readonly email = signal('');
  /** Trống khi sửa: tài khoản có nhiều vai trò và chưa chọn lại. */
  protected readonly role = signal<GrantedRole | undefined>(undefined);
  protected readonly all = signal(false);
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly errors = signal<Partial<Record<Key, string>>>({});
  private readonly failure = signal<string | undefined>(undefined);
  protected readonly busy = signal<Verb | undefined>(undefined);
  protected readonly toggling = computed(() => this.busy() === 'khóa' || this.busy() === 'mở khóa');
  protected readonly ask = signal<'active' | 'reissue' | undefined>(undefined);

  protected readonly many = computed(() => {
    const roles = this.edit() ? rolesOf(this.edit()!) : [];
    return roles.length > 1 ? `Đang có ${roles.length} vai trò: ${roles.map((r) => r.name).join(', ')}. Chọn lại thì chỉ còn vai trò đó. ` : '';
  });
  /** Cụm được giao mà không có trong danh sách: giữ lại, không tự bỏ quyền của người ta. */
  protected readonly hidden = computed(() => [...this.picked()].filter((id) => !this.cinemas().some((c) => c.id === id)));
  private readonly draft = computed<Omit<StaffInput, 'email'>>(() => {
    const [edit, role] = [this.edit(), this.role()];
    return {
      name: this.name() === edit?.name ? edit.name : tidy(this.name()),
      roles: role ? [role] : (edit?.roles ?? []),
      cinemaIds: this.all() ? [] : [...this.cinemas().map((c) => c.id).filter((id) => this.picked().has(id)), ...this.hidden()],
    };
  });
  private readonly changes = computed<StaffPatch>(() => (this.edit() ? staffPatch(this.edit()!, this.draft()) : {}));
  protected readonly dirty = computed(() => !isEmpty(this.changes()));

  protected readonly alert = computed(() => {
    if (this.busy()) return undefined;
    return this.failure() ?? (this.offline() ? `Mất kết nối mạng. Nút ${this.edit() ? 'lưu' : 'tạo'} mở lại khi có mạng.` : undefined);
  });
  protected readonly canSave = computed(() => !this.busy() && !this.offline());
  protected readonly question = computed(() => {
    const [ask, member] = [this.ask(), this.edit()];
    if (!ask || !member) return undefined;
    const losing = this.dirty() ? ['Thay đổi chưa lưu trong hộp này sẽ mất.'] : [];
    if (ask === 'reissue') {
      const text = 'Mật khẩu đang dùng hết hiệu lực ngay, người này bị đăng xuất trong vòng 15 phút.';
      return { member, tone: 'warning', icon: 'triangle-alert', title: `Cấp lại mật khẩu tạm cho ${member.name}?`, text: [text, ...losing].join(' '), action: 'Cấp lại mật khẩu tạm' } as const;
    }
    if (!member.active) return { member, tone: 'warning', icon: 'lock-open', title: `Mở khóa tài khoản của ${member.name}?`, text: losing.join(''), action: 'Mở khóa' } as const;
    const text = 'Người này bị đăng xuất trong vòng 15 phút và không đăng nhập được nữa.';
    return { member, tone: 'danger', icon: 'lock', title: `Khóa tài khoản của ${member.name}?`, text: [text, ...losing].join(' '), action: 'Khóa tài khoản' } as const;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  ngOnInit(): void {
    const [edit, cinemas] = [this.edit(), this.cinemas()];
    if (!edit) {
      if (cinemas.length === 1) this.picked.set(new Set([cinemas[0].id]));
      return;
    }
    this.name.set(edit.name);
    this.email.set(edit.email);
    if (edit.roles.length === 1) this.role.set(GRANTED.find((r) => r === edit.roles[0]));
    this.all.set(!edit.cinemaIds.length);
    this.picked.set(new Set(edit.cinemaIds));
  }

  protected forget(key: Key): void {
    this.errors.update((e) => ({ ...e, [key]: undefined }));
  }

  protected pickRole(role: GrantedRole): void {
    this.role.set(role);
    this.forget('role');
  }

  protected stepRole(e: KeyboardEvent, i: number): void {
    const step = STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const next = (i + step + this.roles.length) % this.roles.length;
    this.pickRole(this.roles[next].id);
    this.roleBoxes()[next].nativeElement.focus();
  }

  protected pickAll(): void {
    this.all.update((on) => !on);
    this.picked.set(new Set());
    this.forget('cinemas');
  }

  protected pickCinema(id: string): void {
    this.all.set(false);
    this.picked.update((ids) => new Set(ids.has(id) ? [...ids].filter((x) => x !== id) : [...ids, id]));
    this.forget('cinemas');
  }

  /** Kiểm lại ở đây: phím Esc có thể tới trước khi hộp kịp vẽ lại. */
  protected close(): void {
    if (!this.busy()) this.dismiss.emit();
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) return;
    this.failure.set(undefined);
    this.errors.set(this.check());
    if (Object.keys(this.errors()).length) return this.focusProblem();
    const [edit, patch] = [this.edit(), this.changes()];
    if (!edit) return this.run('tạo', () => this.create());
    if (isEmpty(patch)) return this.dismiss.emit();
    await this.run('lưu', () => this.send(edit, patch, 'lưu'));
  }

  protected agree(m: StaffMember): void {
    const ask = this.ask();
    this.ask.set(undefined);
    if (ask === 'reissue') this.reissue.emit(m);
    // Cú bấm thứ hai của lần bấm đúp thì `ask` đã trống.
    else if (ask) void this.toggle(m);
  }

  protected async toggle(m: StaffMember): Promise<void> {
    if (!this.canSave()) return;
    const verb = m.active ? 'khóa' : 'mở khóa';
    await this.run(verb, () => this.send(m, { active: !m.active }, verb));
  }

  private check(): Partial<Record<Key, string>> {
    const [edit, email] = [this.edit(), this.email().trim()];
    return {
      ...(tidy(this.name()) ? {} : { name: 'Bạn nhập họ tên nhé' }),
      ...(edit || EMAIL.test(email) ? {} : { email: email ? 'Email chưa đúng dạng, ví dụ ten@email.com' : 'Bạn nhập email nhé' }),
      ...(edit || this.role() ? {} : { role: 'Bạn chọn vai trò nhé' }),
      // Server hiểu danh sách trống là mọi cụm.
      ...(this.all() || this.picked().size ? {} : { cinemas: 'Bạn chọn ít nhất một cụm nhé' }),
    };
  }

  /** `job` trả true khi hộp sắp đóng. */
  private async run(verb: Verb, job: () => Promise<boolean>): Promise<void> {
    this.failure.set(undefined);
    this.busy.set(verb);
    if ((await job()) || this.gone) return;
    this.busy.set(undefined);
    this.focusProblem(verb);
  }

  private async create(): Promise<boolean> {
    const body: StaffInput = { ...this.draft(), email: this.email().trim() };
    const key = emailKey(body.email);
    // Lần trước có thể đã tạo xong, hoặc người khác vừa thêm email này: xem danh sách mới rồi mới gửi.
    const before = await attempt(this.staff.members());
    if (this.gone) return true;
    if (before.error) return this.fail(before.error, 'tạo', this.sent.has(key));
    const known = before.ok.find((m) => emailKey(m.email) === key);
    if (known && this.sent.has(key)) return this.adopt(known, body);
    if (known?.active && known.mustChangePassword && !known.lastSeenAt) {
      this.known.emit(known);
      return true;
    }
    if (known) {
      this.errors.set({ email: 'Email này đã có trong danh sách nhân viên' });
      return false;
    }

    const { ok, error } = await attempt(this.staff.createMember(body));
    if (this.gone) return this.sayLate(`tạo tài khoản ${body.name}`, error, true);
    if (!error) {
      this.saved.emit(ok);
      return true;
    }
    if (unsure(error)) this.sent.add(key);
    // Bị từ chối vì trùng email: có khi vì chính lần gửi trước tới muộn.
    if (!this.sent.has(key)) return this.fail(error, 'tạo');
    const after = await attempt(this.staff.members());
    if (this.gone) return this.sayLate(`tạo tài khoản ${body.name}`, error, true);
    if (after.error) return this.fail(error, 'tạo', true);
    const mine = after.ok.find((m) => emailKey(m.email) === key);
    return mine ? this.adopt(mine, body) : this.fail(error, 'tạo');
  }

  /** Tài khoản do lần gửi mất phản hồi tạo ra; phần nào vừa đổi trong hộp thì sửa nốt. */
  private async adopt(m: StaffMember, body: StaffInput): Promise<boolean> {
    const patch = staffPatch(m, body);
    if (!isEmpty(patch)) {
      const { ok, error } = await attempt(this.staff.updateMember(m.id, patch));
      if (this.gone) return true;
      if (error) return this.fail(error, 'tạo', true);
      m = ok;
    }
    this.lost.emit(m);
    return true;
  }

  private async send(m: StaffMember, patch: StaffPatch, verb: Verb): Promise<boolean> {
    const { ok, error } = await attempt(this.staff.updateMember(m.id, patch));
    const what = verb === 'lưu' ? `lưu ${m.name}` : `${verb} tài khoản ${m.name}`;
    if (this.gone) return this.sayLate(what, error);
    if (!error) {
      this.saved.emit(ok);
      return true;
    }
    if (!unsure(error)) return this.fail(error, verb);
    const after = await attempt(this.staff.members());
    if (this.gone) return this.sayLate(what, error);
    if (after.error) return this.fail(error, verb, true);
    const now = after.ok.find((x) => x.id === m.id);
    if (!now || !applied(now, patch)) return this.fail(error, verb);
    this.saved.emit(now);
    return true;
  }

  /** Đã rời trang mà chưa đăng xuất: báo ở thông báo nhanh, giữ tới khi bấm đóng. */
  private sayLate(what: string, error?: ApiError, secret = false): true {
    const message = this.session.user()?.id === this.userId ? lateNotice(what, error, secret) : undefined;
    if (message) this.toast.show({ tone: 'warning', message, duration: 0 });
    return true;
  }

  private async fail(e: ApiError, verb: Verb, unknown = false): Promise<boolean> {
    if (unsure(e)) {
      const again = verb === 'tạo' ? ', không sợ tạo hai tài khoản.' : ' nhé.';
      this.failure.set(
        unknown ? `${why(e)}, chưa rõ đã ${verb} chưa. Có mạng lại thì bạn bấm ${verb} lần nữa${again}` : `${why(e)} nên chưa ${verb} được. Bạn bấm ${verb} lại nhé.`,
      );
      return false;
    }
    // 401: đã có hộp thoại hết phiên.
    if (e.status === 401) return false;
    const fields = (e.details['fields'] ?? {}) as Record<string, unknown>;
    if (fields['cinemaIds']) await this.dropMissing();
    const errors: Partial<Record<Key, string>> = {
      ...(fields['name'] ? { name: `Họ tên ${fields['name']}` } : {}),
      ...(fields['email'] ? { email: `Email ${fields['email']}` } : {}),
      ...(fields['cinemaIds'] ? { cinemas: 'Có cụm không còn thuộc rạp. Bạn xem lại rồi bấm lần nữa nhé.' } : {}),
    };
    if (Object.keys(errors).length) this.errors.set(errors);
    else this.failure.set(refusal(e));
    return false;
  }

  /** Bỏ các cụm server không còn; không hỏi được danh sách mới thì để nguyên. */
  private async dropMissing(): Promise<void> {
    const cinemas = await this.rap.refreshCinemas().catch(() => undefined);
    if (cinemas) this.picked.update((ids) => new Set([...ids].filter((id) => cinemas.some((c) => c.id === id))));
  }

  /** Lỗi thì focus về ô sai đầu tiên, không thì về nút vừa bấm (khóa nút làm rơi focus). */
  private focusProblem(verb?: Verb): void {
    afterNextRender(
      () => {
        const e = this.errors();
        const button = verb === 'khóa' || verb === 'mở khóa' ? this.activeButton() : this.submit();
        const box = e.name ? this.nameBox() : e.email ? this.emailBox() : e.role ? this.roleBoxes()[0] : e.cinemas ? this.clusterBox() : button;
        box?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
