import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, MovieInput, MovieStats, MovieStatus, MovieView, StaffApi } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  ButtonComponent,
  DialogComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FieldSuffixDirective,
  formatDateKey,
  formatDuration,
  IconDirective,
  PosterComponent,
  Rating,
  RATINGS,
  SkeletonComponent,
  StatusBadgeComponent,
  ToastService,
} from '@cinema/ui';
import { catchError, from, map, Observable, of, Subscription, switchMap, timeout } from 'rxjs';
import { SessionStore } from '../../core/session.store';
import { checkImage, IMAGE_ACCEPT, IMAGE_SIZE, POSTER_RULE } from '../../shared/image-file';
import { loadFailure } from '../../shared/load-failure';
import { UnsavedChanges } from '../../shared/unsaved-changes';
import { attempt, unsure, why } from '../../shared/unsure';
import {
  editInput,
  FIELD_KEYS,
  FieldErrors,
  FieldKey,
  languageOptions,
  mergeDraft,
  MovieDraft,
  parseMinutes,
  parseViDate,
  sameDraft,
  sameMovie,
  serverErrors,
  toDraft,
  toInput,
  validateMovie,
} from './movie-form.model';
import { MOVIE_STATUS } from './movies.model';

const RATING_KEYS = Object.keys(RATINGS) as Rating[];
/** Hỏi lại số suất trước khi ngừng chiếu: chờ lâu hơn thì dùng số đã biết. */
const STATS_WAIT_MS = 4000;
const OWNER_ONLY = 'Chỉ chủ rạp được cho phim ngừng chiếu hoặc chiếu lại.';
const STATUSES = Object.entries(MOVIE_STATUS).map(([value, { label }]) => ({ value, label }));
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

interface PosterResult {
  url?: string;
  note?: string;
  error?: string;
}

/** Thêm hoặc sửa một phim. Không tự hỏi lại server: chỉ so phiên bản lúc lưu. */
@Component({
  selector: 'app-movie-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    DialogComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FieldSuffixDirective,
    IconDirective,
    PosterComponent,
    SkeletonComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './movie-form.page.html',
  styleUrl: './movie-form.page.css',
})
export class MovieFormPage {
  /** Trống: thêm phim. */
  readonly id = input<string>();

  private readonly staff = inject(StaffApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly unsaved = inject(UnsavedChanges);
  private readonly owner = inject(SessionStore).owner;
  private readonly size = inject(IMAGE_SIZE);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly titleBox = viewChild<ElementRef<HTMLInputElement>>('titleBox');

  /** Tăng khi sang phim khác hoặc đóng trang: việc đang chờ của phim cũ thì bỏ. */
  private visit = 0;
  private loads = Subscription.EMPTY;
  private upload = Subscription.EMPTY;
  /** Các bản đã gửi mà chưa rõ kết quả: lần trước có thể ghi xong muộn. */
  private sent: MovieInput[] = [];
  /** Bản vừa gửi có thể đã nằm trên server mà màn chưa biết. */
  private readonly unclear = signal(false);
  /** Phim có trước lần gửi đầu, để nhận ra phim do chính form này thêm. */
  private known?: ReadonlySet<string>;

  protected readonly view = signal<'loading' | 'form' | 'missing' | 'error'>('loading');
  private readonly loadError = signal<ApiError | undefined>(undefined);
  protected readonly loadFailure = computed(() => loadFailure(this.loadError(), 'thông tin phim'));
  private readonly stats = signal<MovieStats | undefined>(undefined);

  /** Bản đang sửa. Thêm mất phản hồi mà phim đã có thì chuyển sang sửa phim đó. */
  protected readonly base = signal<MovieView | undefined>(undefined);
  protected readonly draft = signal<MovieDraft>(toDraft());
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  private readonly dirty = computed(() => this.uploading() || this.unclear() || !sameDraft(this.draft(), toDraft(this.base())));

  /** Rời ô hoặc bấm lưu rồi mới báo ô đó sai. */
  private readonly touched = signal<ReadonlySet<FieldKey>>(new Set());
  private readonly refused = signal<{ draft: MovieDraft; errors: FieldErrors } | undefined>(undefined);
  protected readonly errors = computed<FieldErrors>(() => {
    const [d, touched, refused] = [this.draft(), this.touched(), this.refused()];
    const local = validateMovie(d);
    // Server chê giá trị nào thì đổi giá trị đó là hết lỗi.
    const text = (k: FieldKey) => (touched.has(k) && local[k]) || (refused?.draft[k] === d[k] ? refused.errors[k] : undefined);
    return Object.fromEntries(FIELD_KEYS.map((k) => [k, text(k)]));
  });
  protected readonly failure = signal<string | undefined>(undefined);
  /** Bản mới do người khác vừa sửa; lưu lúc này sẽ đè mất. */
  protected readonly moved = signal<MovieView | undefined>(undefined);
  protected readonly posterError = signal<string | undefined>(undefined);
  protected readonly posterNote = signal<string | undefined>(undefined);
  /** Đang hỏi có ngừng chiếu khi còn suất đang bán không. */
  protected readonly stopping = signal(false);

  protected readonly canSave = computed(() => !this.saving() && !this.uploading() && !this.moved());
  protected readonly heading = computed(() => this.base()?.title ?? (this.id() ? 'Sửa phim' : 'Thêm phim'));
  protected readonly badge = computed(() => {
    const m = this.base();
    if (!m) return undefined;
    const { tone, icon, label } = MOVIE_STATUS[m.status];
    const date = m.status === 'COMING_SOON' && formatDateKey(m.releaseDate, false);
    return { tone, icon, text: date ? `${label} · ${date}` : label };
  });
  private readonly minutes = computed(() => parseMinutes(this.draft().minutes));
  protected readonly durationHint = computed(() => {
    const n = this.minutes();
    return n ? formatDuration(n, 'long') : undefined;
  });
  /** Đổi thời lượng không đổi giờ kết thúc của suất đã xếp. */
  protected readonly keptShows = computed(() => {
    const [n, m] = [this.minutes(), this.base()];
    return n && m && n !== m.durationMinutes ? this.stats()?.upcomingShows : 0;
  });
  protected readonly onSale = computed(() => this.stats()?.onSaleShows ?? 0);
  protected readonly languages = computed(() => languageOptions(this.base()?.language ?? '', this.draft().language));

  /** Không phải chủ rạp mà phim đang ngừng chiếu: chỉ xem trạng thái, các ô khác vẫn sửa được. */
  protected readonly statusLocked = computed(() => !this.owner() && this.base()?.status === 'STOPPED');
  protected readonly statuses = computed(() => STATUSES.filter((s) => s.value !== 'STOPPED' || this.owner() || this.statusLocked()));
  protected readonly statusHint = computed(() => (this.owner() ? undefined : OWNER_ONLY));
  protected readonly ratings = RATING_KEYS;
  protected readonly accept = IMAGE_ACCEPT;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.unsaved.track(this.dirty, destroyRef);
    destroyRef.onDestroy(() => this.leave());
    // /phim/a sang /phim/b vẫn là component này.
    effect(() => {
      const id = this.id();
      untracked(() => this.open(id));
    });
  }

  protected open(id = this.id()): void {
    this.leave();
    for (const s of [this.base, this.stats, this.loadError]) s.set(undefined);
    this.edit(undefined);
    this.view.set(id ? 'loading' : 'form');
    if (!id) return;
    this.loads = new Subscription();
    this.loads.add(
      this.staff.movies().subscribe({
        next: (list) => {
          const movie = list.find((m) => m.id === id);
          this.view.set(movie ? 'form' : 'missing');
          this.edit(movie);
        },
        error: (e: ApiError) => {
          this.loadError.set(e);
          this.view.set('error');
        },
      }),
    );
    // Không biết số suất thì không nhắc, không chặn.
    this.loads.add(this.staff.movieStats().subscribe({ next: (list) => this.count(list), error: () => undefined }));
  }

  protected set<K extends FieldKey>(key: K, value: MovieDraft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected touch(key: FieldKey): void {
    this.touched.update((t) => new Set([...t, key]));
  }

  protected pickStatus(value: string): void {
    this.set('status', value as MovieStatus);
  }

  /** "1/2/2027" viết đủ thành "01/02/2027". */
  protected leaveRelease(): void {
    this.touch('release');
    const key = parseViDate(this.draft().release);
    if (key) this.set('release', formatDateKey(key));
  }

  protected onRatingKey(e: KeyboardEvent): void {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (RATING_KEYS.indexOf(this.draft().rating) + step + RATING_KEYS.length) % RATING_KEYS.length;
    this.set('rating', RATING_KEYS[i]);
    this.host.querySelectorAll<HTMLElement>('[role="radio"]')[i].focus();
  }

  protected pickPoster(el: HTMLInputElement): void {
    const file = el.files?.[0];
    // Không xóa thì chọn lại đúng file vừa lỗi sẽ không chạy.
    el.value = '';
    if (!file) return;
    this.dropUpload();
    this.uploading.set(true);
    this.upload = from(checkImage(file, this.size, POSTER_RULE))
      .pipe(switchMap(({ error, note }) => (error ? of<PosterResult>({ error }) : this.sendPoster(file, note))))
      .subscribe(({ url, note, error }) => {
        this.uploading.set(false);
        this.posterError.set(error);
        this.posterNote.set(note);
        if (url) this.set('posterUrl', url);
      });
  }

  protected removePoster(): void {
    this.dropUpload();
    this.set('posterUrl', null);
    // Nút Xóa sắp khóa.
    this.host.querySelector<HTMLElement>('.pf-upload')?.focus();
  }

  protected submit(): void {
    if (!this.canSave()) return;
    this.touched.set(new Set(FIELD_KEYS));
    this.failure.set(undefined);
    this.refused.set(undefined);
    if (Object.keys(validateMovie(this.draft())).length) return this.focusProblem();
    const base = this.base();
    if (base && base.status !== 'STOPPED' && this.draft().status === 'STOPPED') void this.askStop();
    else void this.save();
  }

  protected stopAnyway(): void {
    this.stopping.set(false);
    void this.save();
  }

  protected stopLater(): void {
    this.stopping.set(false);
    // Nút Lưu bị khóa lúc hỏi số suất nên đã mất focus.
    this.focusProblem();
  }

  /** Ô chưa đổi thì theo bản mới, ô đã đổi thì giữ. */
  protected takeNew(): void {
    const now = this.moved();
    if (!now) return;
    // Chủ rạp vừa ngừng chiếu: giữ trạng thái quản lý đã chọn thì lưu lần nào cũng bị từ chối.
    this.rebase(now, this.owner() || now.status !== 'STOPPED');
    this.moved.set(undefined);
    // Nút vừa bấm sẽ biến mất.
    this.titleBox()?.nativeElement.focus();
  }

  private rebase(now: MovieView, keepStatus: boolean): void {
    const base = this.base();
    const draft = mergeDraft(this.draft(), toDraft(base), toDraft(now));
    this.draft.set(keepStatus ? draft : { ...draft, status: now.status });
    this.base.set(now);
    if (now.version !== base?.version) this.forget();
  }

  /** Người khác có thể vừa mở bán: hỏi lại số suất rồi mới quyết định có hỏi người dùng không. */
  private async askStop(): Promise<void> {
    const visit = this.visit;
    this.saving.set(true);
    const { ok } = await attempt(this.staff.movieStats().pipe(timeout(STATS_WAIT_MS)));
    if (visit !== this.visit) return;
    if (ok) {
      // Lần hỏi lúc mở form còn chưa về thì bỏ, số đó cũ hơn.
      this.loads.unsubscribe();
      this.count(ok);
    }
    const leaving = this.unsaved.asking();
    if (!leaving && !this.onSale()) return this.save();
    this.saving.set(false);
    this.stopping.set(!leaving);
  }

  private count(list: MovieStats[]): void {
    const id = this.base()?.id ?? this.id();
    this.stats.set(list.find((s) => s.movieId === id));
  }

  private async save(): Promise<void> {
    const visit = this.visit;
    this.saving.set(true);
    const movie = await this.store(visit);
    if (movie) this.toast.show({ tone: 'success', message: `Đã lưu ${movie.title}` });
    if (visit !== this.visit) return;
    this.saving.set(false);
    if (!movie) return this.focusProblem();
    // Hết thay đổi rồi mới chuyển trang, không thì bị hỏi.
    this.edit(movie);
    await this.router.navigateByUrl('/phim');
  }

  /** Phim đã nằm trên server đúng như form, hoặc undefined kèm lý do hiện ở form. */
  private async store(visit: number): Promise<MovieView | undefined> {
    if (!this.base()) {
      // Lần thêm trước mất phản hồi: tìm phim đó trước, không thì ra phim thứ hai.
      const { ok: list, error } = await attempt(this.staff.movies());
      if (visit !== this.visit) return undefined;
      if (error) return this.fail(error, this.sent.length > 0);
      this.known ??= new Set(list.map((m) => m.id));
      const own = this.takeOwn(list);
      if (own && sameMovie(own, this.body())) return own;
    }
    for (let again = true; ; again = false) {
      const [base, body] = [this.base(), this.body()];
      const { ok, error } = await attempt(base ? this.staff.updateMovie(base.id, body) : this.staff.createMovie(body));
      if (ok) return ok;
      if (visit !== this.visit) return undefined;
      // 502 nhưng rõ kết quả: server đã bỏ lần lưu này.
      if (error.code === 'SYNC_FAILED') return this.say('Chưa lưu được, phim vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.');
      if (error.code === 'OWNER_ONLY' && base) return this.resetStatus(base, visit);
      const [lost, changed] = [unsure(error), error.code === 'MOVIE_CHANGED'];
      if (!lost && !changed) return this.refuse(error);
      this.sent.push(body);
      if (lost) this.unclear.set(true);
      const { ok: list } = await attempt(this.staff.movies());
      if (visit !== this.visit) return undefined;
      if (!list) return changed ? this.say('Phim này vừa được người khác sửa nhưng chưa tải được bản mới. Bạn bấm lưu lại nhé.') : this.fail(error, true);
      const own = this.takeOwn(list);
      if (own && sameMovie(own, this.body())) return own;
      const theirs = !own && list.find((m) => m.id === base?.id);
      if (theirs) {
        this.moved.set(theirs);
        this.unclear.set(false);
        return undefined;
      }
      // 409 chỉ vì một bản cũ của chính mình: đã có version mới, gửi tiếp một lần.
      if (lost || !again) return this.fail(error);
    }
  }

  /** Server từ chối đổi trạng thái, chắc chắn chưa lưu: trạng thái về bản của server, ô khác đã sửa thì giữ. */
  private async resetStatus(base: MovieView, visit: number): Promise<undefined> {
    const { ok: list } = await attempt(this.staff.movies());
    if (visit !== this.visit) return undefined;
    // Chưa tải được thì bản đang có vẫn đúng: server so phiên bản trước rồi mới xét quyền.
    this.rebase(list?.find((m) => m.id === base.id) ?? base, false);
    return this.say(OWNER_ONLY);
  }

  private body(): MovieInput {
    const base = this.base();
    return base ? editInput(this.draft(), base) : toInput(this.draft());
  }

  /** Bản trên server mang nội dung chính form này đã gửi, hoặc chưa ai đổi nội dung: nhận version của nó để sửa tiếp. */
  private takeOwn(list: MovieView[]): MovieView | undefined {
    const base = this.base();
    const mine = base ? [base, ...this.sent] : this.sent;
    const own = list.find((m) => (base ? m.id === base.id : !this.known?.has(m.id)) && mine.some((b) => sameMovie(m, b)));
    if (own && own.version !== base?.version) {
      this.base.set(own);
      this.forget();
    }
    return own;
  }

  private forget(): void {
    this.sent = [];
    this.unclear.set(false);
  }

  private refuse(e: ApiError): undefined {
    const errors = serverErrors(e);
    if (!Object.keys(errors).length) return this.fail(e);
    this.refused.set({ draft: this.draft(), errors });
    return undefined;
  }

  private fail(e: ApiError, unknown = false): undefined {
    // 401: đã có hộp thoại hết phiên.
    if (e.status === 401) return undefined;
    if (!unsure(e)) return this.say(e.message);
    if (!unknown) return this.say(`${why(e)} nên chưa lưu được. Bạn bấm lưu lại nhé.`);
    return this.say(`${why(e)}, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa${this.base() ? ' nhé.' : ', không sợ tạo hai phim.'}`);
  }

  private say(text: string): undefined {
    this.failure.set(text);
    return undefined;
  }

  private sendPoster(file: File, note?: string): Observable<PosterResult> {
    return this.staff.uploadMedia(file).pipe(
      map(({ url }) => ({ url, note })),
      catchError((e: ApiError) => of({ error: serverErrors(e).posterUrl ?? `${why(e)} nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.` })),
    );
  }

  private dropUpload(): void {
    this.upload.unsubscribe();
    this.uploading.set(false);
    this.posterError.set(undefined);
    this.posterNote.set(undefined);
  }

  /** Bắt đầu lại từ bản `m`. */
  private edit(m: MovieView | undefined): void {
    this.base.set(m);
    this.draft.set(toDraft(m));
    this.touched.set(new Set());
    for (const s of [this.refused, this.failure, this.moved]) s.set(undefined);
    this.saving.set(false);
    this.stopping.set(false);
    this.forget();
    this.known = undefined;
  }

  private leave(): void {
    this.visit++;
    this.loads.unsubscribe();
    this.dropUpload();
  }

  /** Tới ô lỗi đầu tiên. Không có ô lỗi mà nút Lưu vừa khóa làm rơi focus thì về nút dùng tiếp được. */
  private focusProblem(): void {
    const $ = (sel: string) => this.host.querySelector<HTMLElement>(sel);
    afterNextRender(
      () => {
        const bad = $('[aria-invalid="true"]');
        if (bad) return (bad.querySelector<HTMLElement>('[tabindex="0"]') ?? bad).focus();
        if (document.activeElement === document.body || document.activeElement?.matches(':disabled')) ($('.pf-take') ?? $('[type="submit"]'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
