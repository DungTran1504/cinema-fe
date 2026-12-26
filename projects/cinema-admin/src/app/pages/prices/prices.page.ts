import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminCinemaView, ApiError, PriceBoard, PriceType, StaffApi } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  ButtonComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FieldSuffixDirective,
  formatDateKey,
  formatVND,
  IconDirective,
  SkeletonComponent,
  StatusBadgeComponent,
  TabsComponent,
  ToastService,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { moneyText, typeMoney } from '../../shared/money';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { UnsavedChanges } from '../../shared/unsaved-changes';
import { attempt, unsure, why } from '../../shared/unsure';
import { changed, differentText, Draft, PRICE_ROWS, priceError, Prices, prune, shown } from './prices.model';

const POLL_MS = 60_000;

interface Board extends PriceBoard {
  cinemaId: string;
}

/** Lần lưu của một cụm, giữ riêng để đổi cụm không hiện nhầm sang cụm khác. */
interface Work {
  saving?: boolean;
  failure?: string;
  /** Việc phải làm khi còn ở trang; rời trang thì bản sửa đã mất. */
  next?: string;
  /** Giá server không nhận, kèm lý do. */
  refused?: Partial<Record<PriceType, { value: number | null; text: string }>>;
}
const IDLE: Work = {};

/** Bảng giá mặc định của từng cụm và các suất sắp chiếu còn giá khác. */
@Component({
  selector: 'app-prices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FieldSuffixDirective,
    IconDirective,
    LiveIndicatorComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
    TabsComponent,
  ],
  templateUrl: './prices.page.html',
  styleUrl: './prices.page.css',
})
export class PricesPage {
  private readonly staff = inject(StaffApi);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionStore);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly rap = inject(RapStore);
  private gone = false;
  protected readonly owner = this.session.owner;
  protected readonly cinema = this.rap.cinema;
  private readonly cinemaId = computed(() => this.cinema()?.id ?? '');
  protected readonly tabs = computed(() => this.rap.cinemas().map((c) => ({ value: c.id, label: c.name })));

  protected readonly live = new LiveData<Board>(async (cinemaId) => ({ ...(await firstValueFrom(this.staff.priceBoard(cinemaId))), cinemaId }), POLL_MS);
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'bảng giá'));
  protected readonly board = computed(() => {
    const b = this.live.data();
    return b?.cinemaId === this.cinemaId() ? b : undefined;
  });

  /** Giá mới nhất trên server của các cụm đã xem. */
  private readonly known = signal<Record<string, Prices>>({});
  /** Bản đang sửa của từng cụm, chỉ gồm ô khác giá trên server. */
  private readonly drafts = signal<Record<string, Draft>>({});
  private readonly works = signal<Record<string, Work>>({});
  protected readonly work = computed(() => this.works()[this.cinemaId()] ?? IDLE);
  private readonly draft = computed(() => this.drafts()[this.cinemaId()] ?? {});
  /** Ô đang gõ dở thì chưa nhắc lỗi. */
  protected readonly typing = signal<PriceType | undefined>(undefined);

  private readonly checked = computed(() => {
    const [prices, draft, { refused }] = [this.known()[this.cinemaId()] ?? this.board()?.prices, this.draft(), this.work()];
    if (!prices) return [];
    return PRICE_ROWS.map((r) => {
      const typed = draft[r.type];
      const value = typed === undefined ? shown(prices[r.type]) : typed;
      const no = refused?.[r.type];
      return { ...r, value, error: priceError(value, prices[r.type]) ?? (no?.value === value ? no?.text : undefined) };
    });
  });
  protected readonly rows = computed(() =>
    this.checked().map((r) => ({
      ...r,
      label: `Giá ${r.name.replace('Ghế', 'ghế')} (đồng)`,
      text: moneyText(r.value),
      error: this.typing() === r.type ? undefined : r.error,
    })),
  );
  protected readonly count = computed(() => Object.keys(this.draft()).length);
  /** Ô đã khớp với server thì lời báo cũ hết đúng. */
  protected readonly alert = computed(() => (this.count() ? [this.work().failure, this.work().next].filter(Boolean).join(' ') : undefined));
  protected readonly canSave = computed(() => this.count() > 0 && !this.work().saving && !this.offline());

  protected readonly lastEdit = computed(() => {
    const b = this.board();
    if (!b?.updatedAt) return '';
    return `Sửa lần cuối ${formatDateKey(vnDateKey(new Date(b.updatedAt)))}${b.updatedBy ? ` bởi ${b.updatedBy}` : ''}`;
  });
  protected readonly different = computed(() => {
    const [list, total] = [this.board()?.different ?? [], this.board()?.differentTotal ?? 0];
    return { list: list.map((s) => ({ id: s.id, ngay: vnDateKey(new Date(s.startsAt)), ...differentText(s) })), total, more: total - list.length };
  });

  private readonly unsaved = computed(() => this.rap.cinemas().filter((c) => Object.keys(this.drafts()[c.id] ?? {}).length > 0));
  /** Chỉ nói khi có chỗ chưa lưu không nằm trên màn. */
  private readonly unsavedNote = computed(() => {
    const list = this.unsaved();
    return list.some((c) => c.id !== this.cinemaId()) ? `Bảng giá ${list.map((c) => c.name).join(', ')} chưa lưu.` : undefined;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(UnsavedChanges).track(computed(() => this.unsaved().length > 0), destroyRef, this.unsavedNote);
    destroyRef.onDestroy(() => (this.gone = true));
    effect(() => {
      const id = this.cinemaId();
      if (id) untracked(() => this.live.open(id));
    });
    effect(() => {
      const b = this.live.data();
      // Đang lưu thì lượt này có thể đã đọc trước khi ghi xong; save() tự đọc lại.
      untracked(() => b && !this.works()[b.cinemaId]?.saving && this.learn(b.cinemaId, b.prices));
    });
  }

  protected type(type: PriceType, el: HTMLInputElement): void {
    const value = typeMoney(el);
    this.typing.set(type);
    this.edit(this.cinemaId(), (d) => ({ ...d, [type]: value }));
  }

  protected reset(): void {
    const id = this.cinemaId();
    this.edit(id, () => ({}));
    this.works.update((all) => ({ ...all, [id]: IDLE }));
    this.refocus();
  }

  protected async save(): Promise<void> {
    const [cinema, userId] = [this.cinema(), this.session.user()?.id];
    if (!cinema || !this.canSave()) return;
    this.typing.set(undefined);
    if (this.checked().some((r) => r.error)) return this.refocus(true);
    const body = changed(this.known()[cinema.id], this.draft());
    this.finish(cinema, { saving: true });
    const { ok, error } = await attempt(this.staff.savePrices(cinema.id, body));
    // Đã đăng xuất trong lúc chờ thì bảng giá này không phải của người đang dùng.
    if (this.session.user()?.id !== userId) return this.finish(cinema, IDLE);
    if (ok) {
      this.saved(cinema);
      this.learn(cinema.id, ok);
      const now = this.viewing(cinema) ? await this.reread(cinema) : undefined;
      if (now) this.learn(cinema.id, now);
      return this.finish(cinema, IDLE);
    }
    if (unsure(error)) return this.checkLost(cinema, body, error);
    // 401: đã có hộp thoại hết phiên.
    if (error.status === 401) return this.finish(cinema, IDLE);
    this.finish(cinema, this.refusal(error, body));
    void this.live.reload();
  }

  /** Mất phản hồi: đọc lại rồi đối chiếu từng loại vừa gửi. */
  private async checkLost(cinema: AdminCinemaView, body: Partial<Prices>, error: ApiError): Promise<void> {
    const now = await this.reread(cinema);
    if (!now) return this.finish(cinema, { failure: `${why(error)}, chưa rõ đã lưu chưa.`, next: 'Có mạng lại thì bạn bấm lưu lần nữa nhé.' });
    this.learn(cinema.id, now);
    const sent = PRICE_ROWS.filter((r) => body[r.type] !== undefined);
    const wrong = sent.filter((r) => now[r.type] !== body[r.type]);
    if (!wrong.length) {
      this.saved(cinema);
      return this.finish(cinema, IDLE);
    }
    const right = sent.filter((r) => !wrong.includes(r)).map((r) => r.name);
    const left = wrong.map((r) => `${r.name} thì chưa, giá trên hệ thống ${now[r.type] ? `là ${formatVND(now[r.type])}` : 'còn trống'}`);
    if (!right.length) return this.finish(cinema, { failure: `${why(error)} nên chưa lưu được.`, next: 'Bạn bấm lưu lại nhé.' });
    this.finish(cinema, { failure: `${why(error)}. ${right.join(', ')} đã có giá mới; ${left.join('; ')}.`, next: 'Bạn xem rồi bấm lưu lại nhé.' });
  }

  private refusal(e: ApiError, body: Partial<Prices>): Work {
    const fields = (e.code === 'VALIDATION_FAILED' && (e.details['fields'] as Partial<Record<PriceType, string>>)) || {};
    const bad = PRICE_ROWS.filter((r) => fields[r.type] && body[r.type] !== undefined);
    if (!bad.length) return { failure: e.message };
    return { refused: Object.fromEntries(bad.map(({ type }) => [type, { value: body[type]!, text: `Giá ${fields[type]}` }])) };
  }

  private saved(cinema: AdminCinemaView): void {
    this.toast.show({ tone: 'success', message: `Đã lưu bảng giá ${cinema.name}` });
  }

  /** Ghi kết quả cho đúng cụm đã gửi; đang xem cụm khác thì báo thêm bằng thông báo nhanh. */
  private finish(cinema: AdminCinemaView, work: Work): void {
    this.works.update((all) => ({ ...all, [cinema.id]: work }));
    if (work.saving) return;
    if (this.viewing(cinema)) return this.refocus(!!work.refused);
    const text = work.failure ?? (work.refused && 'Giá không hợp lệ');
    if (!text) return;
    if (this.gone) return void this.toast.show({ tone: 'danger', message: `Bảng giá ${cinema.name}: ${text.replace(/\.?$/, '.')} Bạn mở lại Bảng giá để xem nhé.`, duration: 0 });
    this.toast.show({ tone: 'danger', message: `Bảng giá ${cinema.name}: ${[text, work.next].filter(Boolean).join(' ')}` });
  }

  private viewing(cinema: AdminCinemaView): boolean {
    return !this.gone && this.cinemaId() === cinema.id;
  }

  /** Giá trên server đọc sau lúc gọi; đọc lỗi thì undefined. */
  private async reread(cinema: AdminCinemaView): Promise<Prices | undefined> {
    if (this.viewing(cinema)) {
      await this.live.reload();
      if (this.viewing(cinema)) return this.live.status() === 'ready' ? this.board()?.prices : undefined;
    }
    // Đã sang cụm khác hoặc rời trang: LiveData không còn hỏi cụm này.
    return (await attempt(this.staff.prices(cinema.id))).ok;
  }

  private learn(id: string, prices: Prices): void {
    this.known.update((all) => ({ ...all, [id]: prices }));
    this.edit(id, (d) => d);
  }

  private edit(id: string, change: (d: Draft) => Draft): void {
    const prices = this.known()[id];
    if (prices) this.drafts.update((all) => ({ ...all, [id]: prune(prices, change(all[id] ?? {})) }));
  }

  /** Nút vừa bấm có thể đã khóa làm rơi focus. `wrong`: về ô sai đầu tiên. */
  private refocus(wrong = false): void {
    afterNextRender(
      () => {
        const $ = (sel: string) => this.host.querySelector<HTMLElement>(sel);
        const now = document.activeElement;
        const first = wrong ? $('[aria-invalid="true"]') : null;
        if (first) first.focus();
        else if (!now || now === document.body || now.matches(':disabled')) ($('.bg-save:not(:disabled)') ?? $('.bg-list input'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
