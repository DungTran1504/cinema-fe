import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, linkedSignal, signal } from '@angular/core';
import { ApiError, RapSettings, StaffApi } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  BrandScopeDirective,
  ButtonComponent,
  DialogComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FieldSuffixDirective,
  IconDirective,
  initials,
  SkeletonComponent,
  SwitchComponent,
  ToastService,
} from '@cinema/ui';
import { catchError, from, map, Observable, of, Subscription, switchMap } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { checkImage, IMAGE_ACCEPT, IMAGE_SIZE, LOGO_RULE } from '../../shared/image-file';
import { loadFailure } from '../../shared/load-failure';
import { UnsavedChanges } from '../../shared/unsaved-changes';
import { attempt, unsure, why } from '../../shared/unsure';
import { applied, brandReport, COLOR_RULE, holdOptions, parseHex, parseSeats, PRESETS, rebaseDraft, sameColor, sameDraft, SettingsDraft, shopHost, toDraft, toSettingsInput } from './settings.model';
import { ShopPreviewComponent } from './shop-preview';

const EMPTY: RapSettings = { logoUrl: null, brandColor: null, holdMinutes: 0, maxSeatsPerHold: 0, onlineSalesEnabled: true };
const NO_COLOR = 'Rạp chưa đặt màu, trang bán vé đang dùng màu mặc định.';
const SEATS_RULE = 'Số ghế từ 1 đến 10';
/** Tên ô ứng với trường server chê. */
const FIELD_NAMES = { holdMinutes: 'Thời gian giữ ghế', maxSeatsPerHold: 'Số ghế tối đa mỗi lượt', brandColor: 'Màu thương hiệu' };
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

interface LogoResult {
  url?: string;
  error?: string;
}

/** Cài đặt rạp, chỉ chủ rạp vào được. Đọc một lần lúc mở và một lần ngay trước khi lưu, không tự hỏi lại. */
@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsSlotDirective,
    BrandScopeDirective,
    ButtonComponent,
    DialogComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FieldSuffixDirective,
    IconDirective,
    ShopPreviewComponent,
    SkeletonComponent,
    SwitchComponent,
  ],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.css',
})
export class SettingsPage {
  private readonly staff = inject(StaffApi);
  private readonly rap = inject(RapStore);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly unsaved = inject(UnsavedChanges);
  private readonly size = inject(IMAGE_SIZE);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Rạp lúc mở trang: tab khác đăng nhập rạp khác thì phiên của tab này đổi theo. */
  private readonly tenantId = this.session.user()?.tenantId;
  private gone = false;
  private upload = Subscription.EMPTY;

  protected readonly name = computed(() => this.rap.tenant()?.name ?? '');
  protected readonly mark = computed(() => initials(this.name()));
  protected readonly cluster = computed(() => this.rap.cinema()?.name);
  protected readonly address = computed(() => shopHost(this.rap.tenant()?.slug ?? '', location.host));

  /** Bản trên server mà màn biết. */
  protected readonly base = signal<RapSettings | undefined>(undefined);
  protected readonly draft = signal<SettingsDraft>(toDraft(EMPTY));
  private readonly loadError = signal<ApiError | undefined>(undefined);
  protected readonly loadFailure = computed(() => this.loadError() && loadFailure(this.loadError(), 'cài đặt rạp'));

  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  /** Bản vừa gửi mà chưa rõ kết quả: có thể đã nằm trên server. */
  private readonly lost = signal<SettingsDraft | undefined>(undefined);
  private readonly dirty = computed(() => this.uploading() || !!this.lost() || !sameDraft(this.draft(), toDraft(this.base() ?? EMPTY)));
  protected readonly canSave = computed(() => this.dirty() && !this.saving() && !this.uploading());
  /** Đang hỏi có tạm ngưng bán online không. */
  protected readonly pausing = signal(false);
  private readonly failed = signal<string | undefined>(undefined);
  protected readonly failure = computed(() => (this.dirty() ? this.failed() : undefined));
  protected readonly logoError = signal<string | undefined>(undefined);

  /** Trống: rạp chưa đặt màu; undefined: mã chưa dùng được. */
  private readonly color = computed(() => {
    const { color } = this.draft();
    if (!color && !this.base()?.brandColor) return '';
    return brandReport(color).error ? undefined : `#${color.toLowerCase()}`;
  });
  /** Màu xem trước: đang gõ dở thì giữ màu dùng được gần nhất. */
  protected readonly shown = linkedSignal<string | undefined, string>({ source: this.color, computation: (color, last) => color ?? last?.value ?? '' });
  protected readonly pickerColor = computed(() => this.shown() || `#${PRESETS[0].hex}`);

  /** Ô đang gõ dở thì chưa nhắc lỗi. */
  protected readonly typing = signal<'color' | 'seats' | undefined>(undefined);
  protected readonly errors = computed(() => ({
    color: this.color() === undefined && this.typing() !== 'color' ? COLOR_RULE : undefined,
    seats: parseSeats(this.draft().seats) === null && this.typing() !== 'seats' ? SEATS_RULE : undefined,
  }));
  protected readonly report = computed(() => {
    const color = this.color();
    if (color) return { tone: 'success', icon: 'circle-check', text: brandReport(color).text } as const;
    if (this.errors().color) return undefined;
    return { tone: 'info', icon: 'info', text: color === '' ? NO_COLOR : COLOR_RULE } as const;
  });
  protected readonly swatches = computed(() => {
    const list = PRESETS.map((p) => ({ ...p, on: sameColor(p.hex, this.draft().color) }));
    const none = !list.some((s) => s.on);
    return list.map((s, i) => ({ ...s, stop: s.on || (none && i === 0) }));
  });
  protected readonly holds = computed(() => holdOptions((this.base() ?? EMPTY).holdMinutes));
  protected readonly accept = IMAGE_ACCEPT;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.unsaved.track(this.dirty, destroyRef);
    destroyRef.onDestroy(() => {
      this.gone = true;
      this.upload.unsubscribe();
    });
    void this.open();
  }

  protected async open(): Promise<void> {
    this.loadError.set(undefined);
    const { ok, error } = await attempt(this.staff.settings());
    if (this.gone) return;
    if (ok) this.adopt(ok);
    else this.loadError.set(error);
  }

  protected set<K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected typeColor(el: HTMLInputElement): void {
    const color = parseHex(el.value);
    if (color !== el.value) {
      const before = el.value.slice(0, el.selectionEnd ?? el.value.length).replace(/[\s#]/g, '').length;
      el.value = color;
      el.setSelectionRange(before, before);
    }
    this.typing.set('color');
    this.set('color', color);
  }

  protected typeSeats(value: string): void {
    this.typing.set('seats');
    this.set('seats', value);
  }

  protected stepSwatch(e: KeyboardEvent, i: number): void {
    const step = STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const next = (i + step + PRESETS.length) % PRESETS.length;
    this.set('color', PRESETS[next].hex);
    this.host.querySelectorAll<HTMLElement>('[role="radio"]')[next].focus();
  }

  protected pickLogo(el: HTMLInputElement): void {
    const file = el.files?.[0];
    // Không xóa thì chọn lại đúng file vừa lỗi sẽ không chạy.
    el.value = '';
    if (!file) return;
    this.dropUpload();
    this.uploading.set(true);
    this.upload = from(checkImage(file, this.size, LOGO_RULE))
      .pipe(switchMap(({ error }) => (error ? of<LogoResult>({ error }) : this.sendLogo(file))))
      .subscribe(({ url, error }) => {
        this.uploading.set(false);
        this.logoError.set(error);
        if (url) this.set('logoUrl', url);
      });
  }

  protected removeLogo(): void {
    this.dropUpload();
    this.set('logoUrl', null);
    // Nút Xóa sắp biến mất.
    this.host.querySelector<HTMLElement>('.st-upload')?.focus();
  }

  protected async submit(): Promise<void> {
    if (!this.canSave()) return;
    this.typing.set(undefined);
    this.failed.set(undefined);
    if (this.errors().color || this.errors().seats) return this.refocus();
    await this.check();
  }

  /** `agreed`: đã đồng ý tạm ngưng bán online. */
  private async check(agreed = false): Promise<void> {
    this.saving.set(true);
    // PUT ghi lại cả bốn ô: đọc bản mới để ô chưa đụng tới không về giá trị cũ, và để biết lần gửi trước đã ghi chưa.
    const { ok: now, error } = await attempt(this.staff.settings());
    if (this.gone) return;
    if (this.session.user()?.tenantId !== this.tenantId) return this.fail('Trình duyệt này vừa đăng nhập rạp khác nên chưa lưu.', 'Bạn tải lại trang nhé.');
    if (error) return this.refuse(error);
    this.rebase(now);
    if (!this.dirty()) return this.saved(now);
    const leaving = this.unsaved.asking();
    if (!leaving && (agreed || this.draft().online || !now.onlineSalesEnabled)) return this.send(now);
    this.saving.set(false);
    this.pausing.set(!leaving);
  }

  protected pause(): void {
    // Cú bấm thứ hai của lần bấm đúp.
    if (!this.pausing()) return;
    this.pausing.set(false);
    // Hộp hỏi có thể đã mở lâu nên đọc lại cài đặt.
    void this.check(true);
  }

  protected later(): void {
    this.pausing.set(false);
    this.refocus();
  }

  private async send(base: RapSettings): Promise<void> {
    const body = toSettingsInput(base, this.draft());
    const { ok, error } = await attempt(this.staff.saveSettings(body));
    // Đã đăng xuất trong lúc chờ.
    if (this.session.user()?.tenantId !== this.tenantId) return this.saving.set(false);
    if (ok) return this.saved(ok);
    if (error.code === 'SYNC_FAILED') return this.fail('Chưa lưu được, cài đặt vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.');
    if (!unsure(error)) return this.refuse(error);
    const { ok: now } = await attempt(this.staff.settings());
    if (now && applied(now, body)) return this.saved(now);
    if (now) this.rebase(now);
    else this.lost.set(this.draft());
    this.refuse(error);
  }

  private saved(now: RapSettings): void {
    this.toast.show({ tone: 'success', message: 'Đã lưu cài đặt' });
    // Lỗi thì khung giữ màu cũ tới lần tải trang sau, cài đặt vẫn đã lưu.
    this.rap.refreshTenant().catch(() => undefined);
    if (this.gone) return;
    this.adopt(now);
    this.saving.set(false);
    this.refocus();
  }

  private refuse(e: ApiError): void {
    // 401: đã có hộp thoại hết phiên.
    if (e.status === 401) return this.fail();
    if (unsure(e))
      return this.lost() ? this.fail(`${why(e)}, chưa rõ đã lưu chưa.`, 'Có mạng lại thì bạn bấm lưu lần nữa nhé.') : this.fail(`${why(e)} nên chưa lưu được.`, 'Bạn bấm lưu lại nhé.');
    const fields = (e.details['fields'] ?? {}) as Partial<Record<keyof typeof FIELD_NAMES, string>>;
    const bad = (Object.keys(FIELD_NAMES) as (keyof typeof FIELD_NAMES)[]).filter((k) => fields[k]).map((k) => `${FIELD_NAMES[k]} ${fields[k]}.`);
    this.fail(bad.join(' ') || e.message);
  }

  /** `retry`: lời dặn chỉ đúng khi trang còn mở. */
  private fail(text?: string, retry?: string): void {
    if (this.gone) {
      if (text) this.toast.show({ tone: 'danger', message: `Cài đặt rạp: ${text}` });
      return;
    }
    this.failed.set([text, retry].filter(Boolean).join(' ') || undefined);
    this.saving.set(false);
    this.refocus();
  }

  private adopt(now: RapSettings): void {
    this.base.set(now);
    this.draft.set(toDraft(now));
    this.lost.set(undefined);
  }

  private rebase(now: RapSettings): void {
    this.draft.update((d) => rebaseDraft(d, this.base() ?? now, now, this.lost()));
    this.base.set(now);
    this.lost.set(undefined);
  }

  private sendLogo(file: File): Observable<LogoResult> {
    return this.staff.uploadMedia(file).pipe(
      map(({ url }) => ({ url })),
      catchError((e: ApiError) => {
        const said = (e.details['fields'] as { file?: string } | undefined)?.file ?? e.message;
        return of({ error: unsure(e) ? `${why(e)} nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.` : said });
      }),
    );
  }

  private dropUpload(): void {
    this.upload.unsubscribe();
    this.uploading.set(false);
    this.logoError.set(undefined);
  }

  /** Tới ô sai đầu tiên. Không có ô sai mà nút vừa khóa làm rơi focus thì về nút dùng tiếp được. */
  private refocus(): void {
    afterNextRender(
      () => {
        const $ = (sel: string) => this.host.querySelector<HTMLElement>(sel);
        const now = document.activeElement;
        const bad = $('[aria-invalid="true"]');
        if (bad) bad.focus();
        else if (!now || now === document.body || now.matches(':disabled')) ($('.st-save:not(:disabled)') ?? $('.st-upload'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
