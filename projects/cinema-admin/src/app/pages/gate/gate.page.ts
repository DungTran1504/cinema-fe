import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CheckinApi, createLoader, LoadState, ServerClock } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  BottomSheetComponent,
  ButtonComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  FooterSlotDirective,
  IconDirective,
  initials,
  SkeletonComponent,
  startOfVnDay,
  ToastService,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { hasRole, MANAGERS, SELLERS } from '../../core/staff.guard';
import { DayShow, dayNote, DayShowsLoader } from '../../shared/day-shows';
import { pollWhileVisible } from '../../shared/poll';
import { feedbackText, GateFeedback } from './feedback';
import { GateSession } from './gate-session';
import { defaultShow } from './gate.model';
import { CameraState, QrScanner } from './qr-scanner';

const STATS_MS = 15_000;
const DAY_MS = 5 * 60_000;
/** Giá trị của `Tất cả suất hôm nay`, trùng với kết quả của defaultShow. */
const ALL = 'all';

const CAMERA_OFF: Record<Exclude<CameraState, 'on'>, string> = {
  starting: 'Đang bật camera…',
  denied: 'Chưa được phép dùng camera. Bật quyền camera cho trang này rồi chạm để thử lại.',
  none: 'Không tìm thấy camera. Bạn nhập mã tay nhé.',
  insecure: 'Trình duyệt chỉ mở camera khi trang chạy qua HTTPS. Bạn nhập mã tay nhé.',
  error: 'Camera gặp lỗi. Chạm để thử lại, hoặc bạn nhập mã tay nhé.',
};
const REOPEN: CameraState[] = ['denied', 'none', 'error'];

interface Day {
  cinemaId: string;
  /** 00:00 của ngày đã tải. */
  start: number;
  list: DayShow[];
}

interface Choice {
  id: string;
  /** Trang tự chọn, không phải người soát vé. */
  auto: boolean;
  /** Vừa thay cho suất trước đó. */
  moved: boolean;
}

interface Guests {
  key: string;
  in: number;
  all: number;
}

/** Soát vé ở cửa phòng chiếu: chọn suất · camera tự quét · kết quả phủ màn · nhập mã tay. */
@Component({
  selector: 'app-gate-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [QrScanner, GateSession, GateFeedback],
  imports: [
    RouterLink,
    ActionsSlotDirective,
    BottomSheetComponent,
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    FooterSlotDirective,
    IconDirective,
    SkeletonComponent,
  ],
  templateUrl: './gate.page.html',
  styleUrl: './gate.page.css',
})
export class GatePage {
  private readonly checkin = inject(CheckinApi);
  private readonly clock = inject(ServerClock);
  private readonly days = inject(DayShowsLoader);
  private readonly rap = inject(RapStore);
  protected readonly router = inject(Router);
  private readonly scanner = inject(QrScanner);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  protected readonly gate = inject(GateSession);
  protected readonly feedback = inject(GateFeedback);

  protected readonly cinemas = this.rap.cinemas;
  protected readonly cinema = this.rap.cinema;
  private readonly cinemaId = computed(() => this.cinema()?.id);
  protected readonly avatar = computed(() => initials(this.session.user()?.name ?? ''));
  /** Màn để lùi về; người chỉ soát vé thì không có. */
  protected readonly back = computed(() => {
    const roles = this.session.user()?.roles;
    if (hasRole(roles, MANAGERS)) return { path: '/tong-quan', label: 'Về trang quản trị' };
    return hasRole(roles, SELLERS) ? { path: '/quay', label: 'Về Bán tại quầy' } : undefined;
  });
  protected readonly loggingOut = signal(false);

  // Suất hôm nay
  private readonly dayL = createLoader<Day>();
  protected readonly reloading = computed(() => this.dayL.state().status === 'loading');
  /** Đang tải lại hoặc tải lại lỗi thì vẫn giữ danh sách cũ. */
  private readonly day = linkedSignal<LoadState<Day>, Day | undefined>({
    source: () => this.dayL.state(),
    computation: (s, prev) => (s.status === 'ready' ? s.value : prev?.value),
  });
  private readonly list = computed<DayShow[] | undefined>(() => {
    const id = this.cinemaId();
    if (!id) return [];
    const d = this.day();
    return d?.cinemaId === id ? d.list : undefined;
  });
  protected readonly listState = computed(() => {
    const list = this.list();
    if (list) return list.length ? 'ready' : 'empty';
    const s = this.dayL.state();
    return s.status !== 'error' ? 'loading' : s.error.code === 'NETWORK' ? 'offline' : 'error';
  });

  /** Người soát vé đã chọn thì giữ khi còn trong danh sách; suất trang tự chọn thì giữ tới khi hết phim. */
  private readonly choice = linkedSignal<DayShow[] | undefined, Choice | undefined>({
    source: () => this.list(),
    computation: (list, prev) => {
      if (!list?.length) return undefined;
      const now = this.serverNow();
      const cur = prev?.value;
      const show = list.find((s) => s.id === cur?.id);
      if (cur && (cur.auto ? show && show.endMs > now : show || cur.id === ALL)) return cur;
      const id = defaultShow(list, now);
      return { id, auto: true, moved: !!cur && cur.id !== id };
    },
  });
  protected readonly chosen = computed(() => this.choice()?.id);
  protected readonly options = computed(() => {
    const now = this.serverNow();
    const shows = (this.list() ?? []).map((s) => ({ id: s.id, label: [s.time, s.title, s.room, dayNote(s.startMs, now)].filter(Boolean).join(' · ') }));
    return [...shows, { id: ALL, label: 'Tất cả suất hôm nay' }];
  });
  private readonly showtimeIds = computed(() => {
    const id = this.chosen();
    return !id ? [] : id === ALL ? (this.list() ?? []).map((s) => s.id) : [id];
  });

  // Số khách đã vào
  private readonly counted = signal<Guests | undefined>(undefined);
  private readonly countKey = computed(() => `${this.cinemaId()}:${this.chosen()}`);
  protected readonly guests = computed(() => {
    const c = this.counted();
    if (!c || c.key !== this.countKey()) return undefined;
    return { in: c.in, all: c.all, left: c.all - c.in, percent: c.all ? (c.in / c.all) * 100 : 0 };
  });
  protected readonly countLabel = computed(() => {
    const g = this.guests();
    return g ? `Đã vào ${g.in} trên ${g.all} khách` : 'Chưa có số khách đã vào';
  });
  private asked = 0;
  private shown = 0;

  // Camera
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  protected readonly cameraOn = computed(() => this.scanner.state() === 'on');
  protected readonly hint = computed(() => {
    if (this.gate.phase() === 'checking') return 'Đang kiểm vé…';
    const state = this.scanner.state();
    if (state !== 'on') return CAMERA_OFF[state];
    return this.gate.justSeen() ? 'Vé này vừa quét xong' : 'Đưa mã QR vào khung';
  });
  protected readonly cameraLabel = computed(() => `Khung camera quét mã QR. ${this.cameraOn() ? 'Đưa mã QR vào khung, máy tự quét.' : this.hint()}`);

  /** Dòng chân màn kết quả: những gì máy đã phát, đã rung thật. */
  protected readonly done = signal<string | null>(null);

  // Nhập mã tay
  protected readonly manual = signal(false);
  protected readonly code = signal('');

  constructor() {
    this.rap.theme('dark');
    const stops = [pollWhileVisible(() => this.tick(), STATS_MS), pollWhileVisible(() => this.loadDay(), DAY_MS)];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.rap.theme('light');
    });
    afterNextRender(() => this.openCamera());

    this.gate.onChecked = (ok) => {
      this.done.set(feedbackText(ok, this.feedback.play(ok)));
      if (ok) void this.loadGuests();
    };
    effect(() => {
      const config = { showtimeIds: this.showtimeIds(), cinemaId: this.cinemaId() ?? '', tenant: this.rap.tenant()?.name ?? '' };
      untracked(() => this.gate.configure(config));
    });
    // Hết phiên thì mã còn trong khung sẽ bị từ chối liên tục.
    effect(() => this.gate.paused.set(this.manual() || this.session.state() === 'expired'));
    effect(() => {
      if (this.cinemaId()) untracked(() => this.loadDay());
    });
    const ids = computed(() => this.showtimeIds().join());
    effect(() => {
      if (ids()) untracked(() => void this.loadGuests());
    });
    effect(() => {
      const c = this.choice();
      if (c?.moved) untracked(() => this.toast.show({ tone: 'info', message: `Đã chuyển sang soát ${this.nameOf(c.id)}` }));
    });
  }

  protected pickShow(id: string): void {
    this.choice.set({ id, auto: false, moved: false });
  }

  protected pickCinema(id: string): void {
    this.rap.selectCinema(id);
  }

  protected loadDay(): void {
    const cinemaId = this.cinemaId();
    const now = this.serverNow();
    if (cinemaId) void this.dayL.run(async () => ({ cinemaId, start: startOfVnDay(now).getTime(), list: await this.days.load(cinemaId, now) }));
  }

  protected tapCamera(): void {
    this.feedback.unlock();
    if (REOPEN.includes(this.scanner.state())) this.openCamera();
  }

  protected openManual(): void {
    this.feedback.unlock();
    this.manual.set(true);
  }

  /** Mất mạng thì giữ mã đã gõ để mở lại bảng là gửi lại được. */
  protected async submit(e: Event): Promise<void> {
    e.preventDefault();
    const code = this.code();
    if (!code.trim() || !this.gate.ready()) return;
    this.manual.set(false);
    await this.gate.submitCode(code);
    if (!this.gate.problem() && this.code() === code) this.code.set('');
  }

  protected async logout(): Promise<void> {
    this.loggingOut.set(true);
    void this.session.logout();
    await this.router.navigateByUrl('/dang-nhap');
  }

  private openCamera(): void {
    void this.scanner.start(this.video().nativeElement, (text) => this.gate.seen(text));
  }

  private nameOf(id: string): string {
    const show = this.list()?.find((s) => s.id === id);
    return show ? `suất ${show.time}` : 'tất cả suất hôm nay';
  }

  private tick(): void {
    void this.loadGuests();
    const day = this.day();
    if (day && day.start !== startOfVnDay(this.serverNow()).getTime() && !this.reloading()) this.loadDay();
  }

  /** Phản hồi của suất khác hoặc về lộn thứ tự thì bỏ; lỗi thì giữ số cũ. */
  private async loadGuests(): Promise<void> {
    const ids = this.showtimeIds();
    if (!ids.length) return;
    const [key, my] = [this.countKey(), ++this.asked];
    const s = await firstValueFrom(this.checkin.stats(ids)).catch(() => undefined);
    if (!s || key !== this.countKey() || my < this.shown) return;
    this.shown = my;
    this.counted.set({ key, in: s.guestsIn, all: s.guests });
  }

  private serverNow(): number {
    return Date.now() + this.clock.offsetMs;
  }
}
