import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, IssuedStaff, NewTenant, PlatformApi, PlatformTenant, ServerClock } from '@cinema/api-client';
import { attempt, checkImage, IMAGE_ACCEPT, IMAGE_SIZE, LOGO_RULE, SessionStore, shopHost, TempPasswordComponent, tidy, UnsavedChanges, unsure, why } from '@cinema/staff';
import { ButtonComponent, contrast, deriveBrand, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, ToastService } from '@cinema/ui';
import { PlatformData } from '../../core/platform-data';
import { cleanSlug, SLUG_RULE, slugProblem, slugReserved, slugTaken, typable } from './slug';

const KEYS = ['name', 'ownerName', 'ownerEmail', 'slug'] as const;
type Key = (typeof KEYS)[number];
type Draft = Record<Key, string>;
type Errors = Partial<Record<Key, string>>;

const EMPTY: Draft = { name: '', ownerName: '', ownerEmail: '', slug: '' };
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Màu gợi ý của d5-TenantNew, ô đầu chọn sẵn. */
const COLORS = [
  { hex: '#e5484d', label: 'Đỏ hồng' },
  { hex: '#2f80ed', label: 'Xanh dương' },
  { hex: '#f2542d', label: 'Cam đỏ' },
  { hex: '#12a594', label: 'Xanh ngọc' },
  { hex: '#8e4ec6', label: 'Tím' },
  { hex: '#f5d90a', label: 'Vàng chanh' },
];
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
/** Giờ server đo từ header Date chỉ chính xác vài giây. */
const CLOCK_SLACK_MS = 60_000;

/** Một lần bấm Tạo rạp. */
interface Send {
  body: NewTenant;
  logo?: File;
  /** Giờ server lúc bấm: rạp có từ trước đó thì không phải do lần này tạo. */
  at: number;
}

type Named = Pick<PlatformTenant, 'id' | 'name'>;

type Outcome =
  | { kind: 'created'; tenant: Named; owner: IssuedStaff }
  /** Rạp đã có mà chưa ai thấy mật khẩu tạm. */
  | { kind: 'unseen'; tenant: PlatformTenant; send: Send }
  | { kind: 'unknown' }
  | { kind: 'absent'; error: ApiError }
  | { kind: 'refused'; errors: Errors; text?: string };

const refused = (errors: Errors, text?: string): Outcome => ({ kind: 'refused', errors, text });

/** Server từ chối, chắc chắn chưa tạo. */
function refusal(e: ApiError, slug: string): Outcome {
  // 401: đã có hộp thoại hết phiên.
  if (e.status === 401) return refused({});
  if (e.code === 'SLUG_TAKEN') return refused({ slug: slugTaken(slug) });
  if (e.code === 'SLUG_RESERVED') return refused({ slug: slugReserved(slug) });
  if (e.code === 'SLUG_INVALID') return refused({ slug: SLUG_RULE });
  if (e.code === 'SYNC_FAILED') return refused({}, 'Chưa tạo được rạp. Dịch vụ đặt vé hoặc cổng thanh toán chưa nhận, bạn thử lại sau nhé.');
  const { name, ownerName, ownerEmail } = fieldsOf(e);
  const errors: Errors = {
    ...(name && { name: `Tên rạp ${name}` }),
    ...(ownerName && { ownerName: `Tên chủ rạp ${ownerName}` }),
    ...(ownerEmail && { ownerEmail: `Email ${ownerEmail}` }),
  };
  return Object.keys(errors).length ? refused(errors) : refused({}, e.message);
}

/** Sửa form sau lần bấm đã tạo ra rạp: rạp vẫn mang giá trị cũ. Email là quan trọng nhất vì chủ rạp đăng nhập bằng nó. */
function outdated(tenant: Named, was: NewTenant, now: NewTenant): string | undefined {
  const [slug, email, owner] = [was.slug !== now.slug, was.ownerEmail.toLowerCase() !== now.ownerEmail.toLowerCase(), was.ownerName !== now.ownerName];
  if (!slug && !email && !owner && was.name === now.name) return undefined;
  return [
    `Lần bấm trước đã tạo xong ${tenant.name} (${was.slug}), nên ${slug ? `chưa tạo ${now.slug}` : 'chỗ bạn sửa sau đó chưa được lưu'}.`,
    ...(owner ? [`Tên chủ rạp đang là ${was.ownerName}.`] : []),
    ...(email ? [`Email đăng nhập của chủ rạp là ${was.ownerEmail}, không phải ${now.ownerEmail}.`] : []),
  ].join(' ');
}

const fieldsOf = (e: ApiError) => (e.details['fields'] ?? {}) as Partial<Record<string, string>>;

/** Tạo rạp mới. Mật khẩu tạm của chủ rạp chỉ có trong một lời trả lời, nên mất lời đó thì phải nhận ra rạp vừa tạo để mời cấp lại. */
@Component({
  selector: 'app-tenant-new-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective, IconDirective, TempPasswordComponent],
  templateUrl: './tenant-new.page.html',
  styleUrl: './tenant-new.page.css',
})
export class TenantNewPage {
  private readonly api = inject(PlatformApi);
  private readonly data = inject(PlatformData);
  private readonly live = this.data.live;
  private readonly clock = inject(ServerClock);
  private readonly session = inject(SessionStore);
  private readonly unsaved = inject(UnsavedChanges);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly size = inject(IMAGE_SIZE);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Người của lần bấm Tạo rạp gần nhất. */
  private userId = this.session.user()?.id;
  private gone = false;

  protected readonly draft = signal(EMPTY);
  protected readonly color = signal(COLORS[0].hex);
  protected readonly logo = signal<{ file: File; url: string } | undefined>(undefined);
  protected readonly logoError = signal<string | undefined>(undefined);
  private readonly checking = signal(false);
  protected readonly dragging = signal(false);
  protected readonly sending = signal(false);
  /** Các lần bấm chưa biết chắc kết quả, gồm cả lần đang gửi. */
  private readonly sent = signal<readonly Send[]>([]);
  /** Đang báo "Chưa rõ đã tạo chưa". */
  private unclear = false;
  /** Mật khẩu tạm chỉ nằm ở đây; đóng hộp, rời trang hoặc người khác đăng nhập là bỏ. Phải qua computed: phiên tự làm mới thì user là object mới. */
  protected readonly issued = linkedSignal<string | undefined, { tenant: Named; owner: IssuedStaff } | undefined>({ source: computed(() => this.session.user()?.id), computation: () => undefined });

  private readonly filled = computed(() => KEYS.some((k) => this.draft()[k]) || !!this.logo() || this.color() !== COLORS[0].hex);
  private readonly dirty = computed(() => this.sending() || this.filled());

  /** Ô đã rời, hoặc đã bấm Tạo rạp, mà chưa sửa lại. */
  private readonly touched = signal<ReadonlySet<Key>>(new Set());
  /** Giá trị server đã chê: gõ lại đúng giá trị đó thì báo lại. */
  private readonly denied = signal<readonly { key: Key; value: string; text: string }[]>([]);
  /** Tên của lần bấm chưa rõ kết quả thì chưa tính là trùng: có thể là rạp của chính mình. */
  private readonly taken = computed(() => (this.live.data()?.tenants ?? []).map((t) => t.slug).filter((slug) => !this.waiting(slug)));
  private readonly problems = computed<Errors>(() => {
    const d = this.draft();
    const email = d.ownerEmail.trim();
    return {
      name: tidy(d.name) ? undefined : 'Nhập tên rạp',
      ownerName: tidy(d.ownerName) ? undefined : 'Nhập tên chủ rạp',
      ownerEmail: EMAIL.test(email) ? undefined : email ? 'Email chưa đúng dạng, ví dụ ten@email.com' : 'Nhập email chủ rạp',
      slug: slugProblem(d.slug, this.taken()),
    };
  });
  protected readonly errors = computed<Errors>(() => {
    const [d, problems] = [this.draft(), this.problems()];
    const shown = (k: Key) => this.touched().has(k) || (k === 'slug' && !typable(d.slug));
    return Object.fromEntries(KEYS.map((k) => [k, (shown(k) && problems[k]) || this.denied().find((x) => x.key === k && x.value === d[k])?.text]));
  });

  private readonly domain = shopHost('', location.host);
  protected readonly suffix = this.domain || undefined;
  /** Địa chỉ trang bán vé khi tên miền con dùng được. */
  protected readonly address = computed(() => (this.problems().slug || this.errors().slug ? undefined : shopHost(this.draft().slug, location.host)));
  /** Danh sách cũ, hoặc chính lần bấm trước có thể đã lấy tên này, thì không dám nói còn trống. */
  protected readonly free = computed(() => {
    const [now, slug] = [this.data.fresh(), this.draft().slug];
    return !!now && !now.tenants.some((t) => t.slug === slug) && !this.waiting(slug);
  });

  protected readonly swatches = computed(() => COLORS.map((c) => ({ ...c, on: c.hex === this.color() })));
  /** Nút trên trang bán vé với màu đang chọn. */
  protected readonly sample = computed(() => {
    const { brand, 'on-brand': ink } = deriveBrand(this.color(), 'dark');
    return { brand, ink, ratio: String(Math.round(contrast(ink, brand) * 10) / 10).replace('.', ',') };
  });

  /** Server lỗi 3 lần liền cũng là 'offline', lúc đó vẫn cho tạo. */
  protected readonly offline = computed(() => this.live.status() === 'offline' && this.live.error()?.code === 'NETWORK');
  protected readonly canSend = computed(() => !this.sending() && !this.checking() && !this.offline());
  private readonly failed = signal<string | undefined>(undefined);
  protected readonly alert = computed(() => {
    if (this.sending()) return undefined;
    const failed = this.failed();
    return this.offline() ? `${failed ?? 'Mất kết nối mạng.'} Nút Tạo rạp mở lại khi có mạng.` : failed;
  });
  protected readonly accept = IMAGE_ACCEPT;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const note = computed(() => (this.sending() ? 'Đang tạo rạp. Rời trang bây giờ thì bạn không thấy mật khẩu tạm của chủ rạp.' : undefined));
    this.unsaved.track(this.dirty, destroyRef, note);
    destroyRef.onDestroy(() => {
      this.gone = true;
      this.dropLogo();
      // Câu báo mất theo trang; đang gửi thì chờ có kết quả rồi mới nói.
      if (this.unclear && !this.sending()) this.sayLate({ kind: 'unknown' }, this.sent().at(-1)!.body);
      const shown = this.issued();
      this.issued.set(undefined);
      // Bấm Back, hoặc hết phiên lúc hộp còn mở: có thể chưa kịp chép.
      if (shown) this.remind(shown.tenant, `Đã tạo ${shown.tenant.name}. Nếu chưa kịp chép mật khẩu tạm của chủ rạp thì bạn cấp lại nhé.`);
    });
  }

  protected set(key: Key, value: string): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
    this.touched.update((all) => new Set([...all].filter((k) => k !== key)));
  }

  /** Ô còn trống thì để tới lúc bấm Tạo rạp mới nhắc. */
  protected leave(key: Key): void {
    if (this.draft()[key].trim()) this.touched.update((all) => new Set([...all, key]));
  }

  protected typeSlug(el: HTMLInputElement, e?: Event): void {
    // Bộ gõ đang ghép chữ: viết đè lúc này là mất chữ. Ghép xong có compositionend.
    if ((e as InputEvent | undefined)?.isComposing) return;
    const slug = cleanSlug(el.value, this.domain);
    if (slug !== el.value) {
      const caret = cleanSlug(el.value.slice(0, el.selectionEnd ?? el.value.length), this.domain).length;
      el.value = slug;
      el.setSelectionRange(caret, caret);
    }
    this.set('slug', slug);
  }

  protected stepColor(e: KeyboardEvent, i: number): void {
    const step = STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const next = (i + step + COLORS.length) % COLORS.length;
    this.color.set(COLORS[next].hex);
    this.host.querySelectorAll<HTMLElement>('[role="radio"]')[next].focus();
  }

  protected pickLogo(el: HTMLInputElement): void {
    const file = el.files?.[0];
    // Không xóa thì chọn lại đúng file vừa lỗi sẽ không chạy.
    el.value = '';
    void this.checkLogo(file);
  }

  /** Không chặn thì trình duyệt mở ảnh thay cho trang. */
  protected drag(e: Event, over: boolean): void {
    e.preventDefault();
    this.dragging.set(over);
  }

  protected drop(e: DragEvent): void {
    this.drag(e, false);
    void this.checkLogo(e.dataTransfer?.files[0]);
  }

  protected removeLogo(): void {
    this.dropLogo();
    // Nút Xóa sắp biến mất.
    this.host.querySelector<HTMLElement>('.ad-drop')?.focus();
  }

  protected retry(): void {
    void this.live.reload();
  }

  protected async submit(): Promise<void> {
    if (!this.canSend()) return;
    this.touched.set(new Set(KEYS));
    if (KEYS.some((k) => this.errors()[k])) return this.refocus();
    this.failed.set(undefined);
    this.unclear = false;
    const d = this.draft();
    const body: NewTenant = { name: tidy(d.name), slug: d.slug, ownerName: tidy(d.ownerName), ownerEmail: d.ownerEmail.trim(), brandColor: this.color() };
    this.userId = this.session.user()?.id;
    this.sending.set(true);
    const out = await this.create({ body, logo: this.logo()?.file, at: Date.now() + this.clock.offsetMs });
    if (this.gone) return this.sayLate(out, body);
    this.sending.set(false);
    // Người khác vừa đăng nhập ngay tại trang này: không phải việc của họ, bắt đầu lại từ đầu.
    if (!this.sameUser()) return this.clear();
    await this.show(out, d, body);
  }

  protected closeIssued(): void {
    const shown = this.issued();
    // Cú bấm thứ hai của lần bấm đúp.
    if (!shown) return;
    this.issued.set(undefined);
    void this.router.navigate(['/rap', shown.tenant.id]);
  }

  private async create(now: Send): Promise<Outcome> {
    // Lần trước chưa rõ kết quả: tìm rạp đó trước, không thì ra rạp thứ hai hoặc báo trùng tên với chính mình.
    const again = this.sent().length > 0;
    const before = again ? await this.find() : [];
    if (!Array.isArray(before)) return before;
    // Đăng xuất trong lúc tìm: không gửi bằng phiên của người khác.
    if (!this.sameUser()) return { kind: 'unknown' };

    this.sent.update((all) => [...all, now]);
    const { ok, error } = await attempt(this.api.create(now.body));
    if (ok) {
      void this.live.reload();
      void this.sendLogo(ok.id, now.logo);
      return ok.owner.tempPassword ? { kind: 'created', tenant: { id: ok.id, name: ok.name }, owner: ok.owner } : { kind: 'unseen', tenant: ok, send: now };
    }
    // SYNC_FAILED là 502 nhưng rõ kết quả: server đã bỏ lần tạo này. Dưới 400 là server nhận rồi mà không đọc được lời trả lời.
    const lost = (unsure(error) || error.status < 400) && error.code !== 'SYNC_FAILED';
    // Trùng có khi là với rạp của chính mình: lần trước ghi xong muộn, hoặc trình duyệt tự gửi lại khi kết nối cũ đứt.
    const clash = error.code === 'SLUG_TAKEN' || (again && !!fieldsOf(error)['ownerEmail']);
    const after = lost || clash ? await this.find() : [];
    if (!Array.isArray(after) && (after.kind === 'unseen' || lost || again)) return after;
    const theirs = Array.isArray(after) && after.includes(now.body.slug);
    if (lost && !theirs) return { kind: 'absent', error };
    this.sent.update((all) => all.filter((s) => s !== now && !(theirs && s.body.slug === now.body.slug)));
    return lost ? refused({ slug: slugTaken(now.body.slug) }) : refusal(error, now.body.slug);
  }

  /** Tìm rạp do các lần bấm chưa rõ kết quả tạo ra; không có thì trả các tên miền con đang dùng. */
  private async find(): Promise<Outcome | string[]> {
    const { ok: now } = await attempt(this.api.overview());
    if (!now) return { kind: 'unknown' };
    for (const send of this.sent()) {
      const tenant = now.tenants.find((t) => t.slug === send.body.slug && Date.parse(t.createdAt) >= send.at - CLOCK_SLACK_MS);
      if (!tenant) continue;
      // Người khác có thể vừa tạo đúng tên này; email chủ rạp thì không trùng được.
      const { ok: detail } = await attempt(this.api.tenant(tenant.id));
      if (!detail) return { kind: 'unknown' };
      if (!detail.owners.some((o) => o.email.toLowerCase() === send.body.ownerEmail.toLowerCase())) continue;
      void this.live.reload();
      void this.sendLogo(tenant.id, send.logo);
      return { kind: 'unseen', tenant, send };
    }
    return now.tenants.map((t) => t.slug);
  }

  private async show(out: Outcome, d: Draft, body: NewTenant): Promise<void> {
    switch (out.kind) {
      case 'created':
        this.clear();
        return this.issued.set({ tenant: out.tenant, owner: out.owner });
      case 'unseen': {
        const { tenant, send } = out;
        const message = outdated(tenant, send.body, body);
        this.clear();
        if (message) this.toast.show({ tone: 'info', message, duration: 0 });
        if (!(await this.openTenant(tenant.id))) this.remind(tenant);
        return;
      }
      case 'unknown':
        this.unclear = true;
        this.failed.set('Chưa rõ đã tạo chưa. Bạn xem lại Danh sách rạp trước khi bấm lần nữa.');
        break;
      case 'absent':
        this.failed.set(`${why(out.error)} nên chưa tạo được. Bạn bấm lại nhé.`);
        break;
      case 'refused':
        this.denied.update((all) => [...all, ...KEYS.flatMap((key) => (out.errors[key] ? [{ key, value: d[key], text: out.errors[key] }] : []))]);
        this.failed.set(out.text);
    }
    this.refocus();
  }

  /** Kết quả về sau khi đã rời trang: thông báo giữ tới khi bấm đóng. Người khác đang dùng máy thì không nói gì. */
  private sayLate(out: Outcome, body: NewTenant): void {
    if (!this.sameUser()) return;
    if (out.kind === 'created') return this.remind(out.tenant);
    if (out.kind === 'unseen') {
      const old = outdated(out.tenant, out.send.body, body);
      return this.remind(out.tenant, old && `${old} Chưa ai thấy mật khẩu tạm của chủ rạp.`);
    }
    const { name } = body;
    let message = `Chưa rõ đã tạo ${name} chưa. Nếu có trong Danh sách rạp thì bạn mở ra rồi cấp lại mật khẩu tạm cho chủ rạp nhé.`;
    if (out.kind !== 'unknown') {
      const reason = out.kind === 'absent' ? `${why(out.error)}.` : (Object.values(out.errors)[0] ?? out.text);
      if (!reason) return;
      message = `Chưa tạo được ${name}. ${reason.replace(/\.?$/, '.')}`;
    }
    this.toast.show({ tone: 'warning', message, duration: 0 });
  }

  private remind({ id, name }: Named, message = `Đã tạo ${name} nhưng chưa ai thấy mật khẩu tạm của chủ rạp.`): void {
    if (!this.sameUser()) return;
    this.toast.show({ tone: 'warning', message, action: 'Cấp lại mật khẩu', onAction: () => void this.openTenant(id), duration: 0 });
  }

  /** Trang chi tiết mở sẵn hộp mời cấp lại mật khẩu tạm. */
  private openTenant(id: string): Promise<boolean> {
    return this.router.navigate(['/rap', id], { queryParams: { 'cap-lai': 1 } }).catch(() => false);
  }

  /** Có lần bấm với tên này mà chưa biết chắc kết quả. */
  private waiting(slug: string): boolean {
    return this.sent().some((s) => s.body.slug === slug);
  }

  private sameUser(): boolean {
    return this.session.user()?.id === this.userId;
  }

  private async sendLogo(id: string, file?: File): Promise<void> {
    if (!file || !this.sameUser()) return;
    const { error } = await attempt(this.api.uploadLogo(id, file));
    if (!this.sameUser()) return;
    if (error) this.toast.show({ tone: 'warning', message: 'Đã tạo rạp nhưng chưa tải được logo. Chủ rạp tải lại ở Cài đặt rạp nhé.', duration: 0 });
    else void this.live.reload();
  }

  private async checkLogo(file?: File): Promise<void> {
    if (!file || this.sending() || this.checking()) return;
    this.checking.set(true);
    const { error } = await checkImage(file, this.size, LOGO_RULE);
    this.checking.set(false);
    if (this.gone) return;
    if (!error) this.dropLogo();
    this.logoError.set(error);
    if (!error) this.logo.set({ file, url: URL.createObjectURL(file) });
  }

  private dropLogo(): void {
    const logo = this.logo();
    if (logo) URL.revokeObjectURL(logo.url);
    this.logo.set(undefined);
    this.logoError.set(undefined);
  }

  /** Rạp đã có: bỏ những gì đã điền để hết "chưa lưu", không thì chuyển trang bị hỏi. */
  private clear(): void {
    this.draft.set(EMPTY);
    this.touched.set(new Set());
    this.denied.set([]);
    this.sent.set([]);
    this.color.set(COLORS[0].hex);
    this.dropLogo();
    // Đang hỏi có rời trang không: không còn gì để mất, và mật khẩu tạm sắp hiện ở đây.
    this.unsaved.answer(false);
  }

  /** Tới ô sai đầu tiên; không có mà nút vừa khóa làm rơi focus thì về nút đó. */
  private refocus(): void {
    afterNextRender(
      () => {
        const now = document.activeElement;
        const bad = this.host.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (bad) bad.focus();
        else if (!now || now === document.body || now.matches(':disabled')) this.host.querySelector<HTMLElement>('.tn-send')?.focus();
      },
      { injector: this.injector },
    );
  }
}
