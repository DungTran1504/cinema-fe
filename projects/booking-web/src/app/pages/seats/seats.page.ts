import { NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Availability, BookingApi, CatalogApi, createLoader, LoadState, SeatMapSnapshot, ShowtimeDetail, ShowtimeView } from '@cinema/api-client';
import { SeatFeed, SeatsLive, SeatSocket } from '@cinema/realtime';
import { HoldTimerComponent, liveFromSnapshot, pricesOf, roomFromSnapshot, SeatData, SeatLegendComponent, SeatMapComponent, seatState, shownConnection, SummaryBarComponent } from '@cinema/seat-map';
import {
  ActionsSlotDirective,
  AgeRatingComponent,
  availabilityOf,
  ButtonComponent,
  DialogComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  formatDayLabel,
  formatDuration,
  formatLabel,
  formatTime,
  IconDirective,
  PosterComponent,
  ShowtimeChipComponent,
  ShowtimeChipData,
  SkeletonComponent,
  ToastService,
  TodayService,
  toRating,
  vnDateKey,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { OfflineStateComponent } from '../../shared/offline-state';
import { mediaSignal } from '../../shared/media';
import { availabilityMap, groupShowtimes, otherShowtimes } from '../../shared/showtimes';
import { specialText } from '../../shared/special-state';
import { loadHold } from './hold.store';
import { maxSeatsText, PendingOrder, SeatSelection } from './seat-selection';

/** Chưa có snapshot WebSocket thì 5 giây đầu vẫn coi là "Trực tiếp". */
const GRACE_MS = 5000;

interface Day {
  list: ShowtimeView[];
  avail: Map<string, Availability>;
}

type Chip = ShowtimeChipData & { id: string; href: string; format: string };

type View = { kind: 'loading' } | { kind: 'error'; offline: boolean } | { kind: 'notfound' } | { kind: 'closed' } | { kind: 'soldout' } | { kind: 'ready' };

/** Màn 3 — Chọn ghế: sơ đồ REST trước rồi theo WebSocket, giữ ghế + đồng hồ server, đổi suất trong ngày. */
@Component({
  selector: 'app-seats-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SeatSelection],
  imports: [
    NgTemplateOutlet,
    RouterLink,
    ActionsSlotDirective,
    AgeRatingComponent,
    ButtonComponent,
    DialogComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    HoldTimerComponent,
    IconDirective,
    OfflineStateComponent,
    PosterComponent,
    SeatLegendComponent,
    SeatMapComponent,
    ShowtimeChipComponent,
    SkeletonComponent,
    SummaryBarComponent,
  ],
  templateUrl: './seats.page.html',
  styleUrl: './seats.page.css',
})
export class SeatsPage {
  /** Route param :id. */
  readonly id = input.required<string>();

  private readonly catalog = inject(CatalogApi);
  private readonly booking = inject(BookingApi);
  private readonly socket = inject(SeatSocket);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly todaySvc = inject(TodayService);
  private readonly tenantStore = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly selection = inject(SeatSelection);
  protected readonly tenant = this.tenantStore.tenant;
  protected readonly maxSeats = this.tenantStore.maxSeats;
  protected readonly desktop = mediaSignal('(min-width: 960px)');

  private readonly detailL = createLoader<ShowtimeDetail>();
  private readonly seatsL = createLoader<SeatMapSnapshot>();
  private readonly dayL = createLoader<Day>();
  private readonly reload = signal(0);
  private readonly feed = signal<SeatFeed | undefined>(undefined);
  private readonly graceOver = signal(false);
  /** Nối lại: đã từng trực tiếp (có WS) rồi rớt. */
  private wasLive = false;
  private dropped = false;
  private chipsScrolledFor?: string;
  /** Phần tử cuối nhận focus trong màn. */
  private lastFocus?: Element;

  /** Đang tải suất mới (đổi suất) thì giữ suất cũ: đầu trang + chip không bị thay bằng khung xương, chip đang focus không mất. */
  protected readonly detail = linkedSignal<LoadState<ShowtimeDetail>, ShowtimeDetail | undefined>({
    source: () => this.detailL.state(),
    computation: (s, prev) => (s.status === 'loading' ? prev?.value : value(s)),
  });
  private readonly rest = computed(() => value(this.seatsL.state()));
  protected readonly snap = computed(() => this.feed()?.snapshot() ?? this.rest());
  protected readonly room = computed(() => {
    const s = this.snap();
    return s ? roomFromSnapshot(s) : undefined;
  });
  private readonly base = computed<SeatsLive>(() => {
    const f = this.feed();
    if (f?.snapshot()) return f.seats();
    const r = this.rest();
    return r ? liveFromSnapshot(r) : {};
  });
  protected readonly state = computed(() => seatState(this.base(), this.selection.mine(), this.selection.taken()));
  protected readonly connection = computed(() => {
    const f = this.feed();
    return f ? shownConnection(f.connection(), !!f.snapshot(), this.graceOver()) : 'live';
  });
  protected readonly prices = computed(() => pricesOf(this.detail()?.prices ?? {}));
  private readonly mineSeats = computed(() => {
    const mine = this.selection.mine();
    return (this.snap()?.seats ?? []).filter((s) => mine.has(s.seatId)).sort((a, b) => a.row - b.row || a.col - b.col);
  });
  protected readonly mineLabels = computed(() => this.mineSeats().map((s) => s.label));
  protected readonly total = computed(() => this.mineSeats().reduce((n, s) => n + s.price, 0));

  /** Hết vé chỉ tính một lần khi sơ đồ REST về (không theo realtime), và chỉ khi trình duyệt này không giữ ghế nào ở suất. */
  private readonly soldOut = computed(() => {
    const r = this.rest();
    return !!r && !loadHold(this.id()) && !r.seats.some((x) => x.status === 'AVAILABLE');
  });

  protected readonly view = computed<View>(() => {
    const states = [this.detailL.state(), this.seatsL.state()];
    const err = states.find((s) => s.status === 'error');
    if (err?.status === 'error') {
      // id sai dạng UUID ⇒ 400, với khách cũng là không có suất này.
      if ([400, 404].includes(err.error.status)) return { kind: 'notfound' };
      if (err.error.code === 'SALES_CLOSED') return { kind: 'closed' };
      return { kind: 'error', offline: err.error.code === 'NETWORK' };
    }
    if (states.some((s) => s.status === 'loading')) return { kind: 'loading' };
    // Phim ngừng chiếu: chỉ suất báo CLOSED, sơ đồ vẫn ON_SALE vì quầy còn bán.
    if (this.detail()?.status === 'CLOSED' || this.snap()?.salesStatus !== 'ON_SALE' || this.selection.salesClosed()) return { kind: 'closed' };
    if (this.soldOut()) return { kind: 'soldout' };
    return { kind: 'ready' };
  });

  protected readonly closed = computed(() => this.view().kind === 'closed');
  protected readonly pendingShown = computed(() => (this.view().kind === 'loading' ? undefined : this.selection.pendingOrder()));

  protected readonly rating = computed(() => toRating(this.detail()?.movie.ageRating));
  private readonly fmt = computed(() => {
    const d = this.detail();
    return d ? formatLabel(d.format, d.language, ' ') : '';
  });
  protected readonly phoneMeta = computed(() => {
    const d = this.detail();
    return d ? `${formatDuration(d.movie.durationMinutes)} · ${this.fmt()}` : '';
  });
  protected readonly deskMeta = computed(() => {
    const d = this.detail();
    return d ? [formatDuration(d.movie.durationMinutes), d.movie.genres[0]].filter(Boolean).join(' · ') : '';
  });
  protected readonly dayKey = computed(() => {
    const d = this.detail();
    return d ? vnDateKey(new Date(d.startsAt)) : '';
  });
  protected readonly dayFull = computed(() => {
    const d = this.detail();
    return d ? formatDayLabel(new Date(d.startsAt), this.todaySvc.today()).full : '';
  });
  protected readonly deskMicro = computed(() => [this.tenant()?.name, this.detail()?.cinemaName].filter(Boolean).join(' · '));
  protected readonly deskDay = computed(() => {
    const d = this.detail();
    return d ? `${this.dayFull()} · ${d.roomName} · ${this.fmt()}` : '';
  });
  protected readonly hint = computed(() => `Chạm vào ghế để giữ · tối đa ${this.maxSeats()} ghế mỗi lượt`);
  protected readonly soldoutText = computed(() => {
    const d = this.detail();
    return specialText('soldout', { time: d ? formatTime(new Date(d.startsAt)) : '', movie: d?.movie.title, cinemaName: d?.cinemaName });
  });
  /** Suất khác trong ngày còn ghế và chưa ngừng bán. */
  protected readonly altChips = computed(() => this.chips().filter((t) => t.id !== this.id() && (t.seatsLeft ?? 0) > 0 && this.bookable(t)));
  protected readonly closedDesc = computed(() => {
    const d = this.detail();
    return d
      ? `Suất ${formatTime(new Date(d.startsAt))} · ${d.movie.title} đã đóng bán trên trang này. Bạn chọn suất khác, hoặc hỏi quầy của rạp nếu còn ghế.`
      : '';
  });

  /** Về nơi chọn suất, vẫn giữ lượt giữ ghế. */
  protected readonly back = computed(() => otherShowtimes(this.detail()));
  protected readonly homeParams = computed(() => {
    const d = this.detail();
    return d ? { cum: d.cinemaId, ngay: this.dayKey() } : {};
  });

  /** Suất cùng phim/cụm/ngày; suất đang xem luôn có, số ghế còn tính theo sơ đồ sống. */
  protected readonly chips = computed<Chip[]>(() => {
    const d = this.detail();
    if (!d) return [];
    const day = value(this.dayL.state());
    const times: Chip[] = groupShowtimes(day?.list ?? [], day?.avail ?? new Map(), Date.now()).flatMap((g) =>
      g.times.map((t) => ({ ...t, id: t.id!, href: t.href!, format: g.label })),
    );
    if (!times.some((t) => t.id === d.id))
      times.push({
        id: d.id,
        time: formatTime(new Date(d.startsAt)),
        href: `/suat/${d.id}/chon-ghe`,
        format: formatLabel(d.format, d.language),
        status: d.status === 'CLOSED' ? 'closed' : undefined,
      });
    const seats = Object.values(this.state());
    return times
      .map((t) =>
        t.id === d.id && seats.length ? { ...t, seatsLeft: seats.filter((s) => s === 'available').length, capacity: seats.length } : t,
      )
      .sort((a, b) => a.time.localeCompare(b.time));
  });

  protected readonly skeletonChips = [0, 1, 2];

  constructor() {
    effect((onCleanup) => {
      const id = this.id();
      untracked(() => {
        const feed = this.socket.watch(id);
        this.feed.set(feed);
        this.wasLive = this.dropped = false;
        this.graceOver.set(false);
        const t = setTimeout(() => this.graceOver.set(true), GRACE_MS);
        void this.selection.init(id, () => feed.resync());
        onCleanup(() => {
          clearTimeout(t);
          feed.close();
        });
      });
    });
    effect(() => {
      const id = this.id();
      this.reload();
      untracked(() => {
        this.detailL.run(() => firstValueFrom(this.catalog.showtime(id)));
        this.seatsL.run(() => firstValueFrom(this.booking.seats(id)));
      });
    });
    effect(() => {
      const d = this.detail();
      if (d) untracked(() => this.dayL.run(() => this.fetchDay(d)));
    });
    // Server báo rạp vừa tắt bán online: nhả ghế cho quầy bán, ghi vào bản rạp đã tải rồi sang trang tạm ngưng.
    effect(() => {
      if (!this.selection.paused()) return;
      untracked(() => {
        void this.selection.releaseIfActive();
        this.tenantStore.pauseOnlineSales();
        void this.tenantStore.showPaused();
      });
    });
    // Đang chọn ghế thì bị đóng bán: hỏi lại suất, phim vừa ngừng chiếu thì link phải đổi.
    effect(() => {
      if (this.selection.salesClosed()) untracked(() => this.refreshDetail());
    });
    // Đóng bán khi đang giữ ghế mà chưa có đơn: nhả cho quầy bán. Còn lời gọi dở (khôi phục, hỏi đơn) thì chờ.
    effect(() => {
      if (this.closed() && !this.selection.busy()) untracked(() => void this.selection.releaseIfActive());
    });
    // Ghế 409: realtime đã báo không còn trống thì thôi giữ trong taken, lần về AVAILABLE sau hiện đúng.
    effect(() => {
      const base = this.base();
      const seen = [...this.selection.taken()].filter((id) => base[id] && base[id].status !== 'AVAILABLE');
      if (seen.length) untracked(() => this.selection.forgetTaken(seen));
    });
    // Điện thoại: hàng chip cuộn ngang, đưa suất đang xem vào giữa một lần mỗi suất.
    afterRenderEffect(() => {
      const id = this.id();
      if (this.dayL.state().status !== 'ready' || this.chipsScrolledFor === id) return;
      const row = this.host.querySelector<HTMLElement>('.seats-chips');
      const cur = row?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!row || !cur) return;
      this.chipsScrolledFor = id;
      const r = row.getBoundingClientRect();
      const c = cur.getBoundingClientRect();
      row.scrollLeft += c.left - r.left - (r.width - c.width) / 2;
    });
    // Phần tử đang focus bị huỷ khi vẽ lại (vd. sơ đồ → ngừng bán) thì focus rơi về body: đưa về chip suất đang xem.
    this.host.addEventListener('focusin', (e) => (this.lastFocus = e.target as Element));
    afterRenderEffect(() => {
      this.view();
      const last = this.lastFocus;
      if (!last || last.isConnected || document.activeElement !== document.body) return;
      const cur = this.host.querySelector<HTMLElement>('[aria-current="true"]');
      if (!cur) return;
      this.lastFocus = undefined;
      cur.focus();
    });
    // Trực tiếp → rớt → trực tiếp lại: báo một lần.
    effect(() => {
      const live = !!this.feed()?.snapshot() && this.connection() === 'live';
      untracked(() => {
        if (!live) {
          this.dropped ||= this.wasLive;
          return;
        }
        if (this.dropped) this.toast.show({ tone: 'success', message: 'Đã cập nhật sơ đồ ghế' });
        this.wasLive = true;
        this.dropped = false;
      });
    });
  }

  protected bookable(t: ShowtimeChipData): boolean {
    return t.id === this.id() || !['soldout', 'closed'].includes(availabilityOf(t));
  }

  /** Đổi sang suất khác: nhả lượt giữ (không chờ), RouterLink điều hướng. */
  protected switchTo(t: Chip, e: MouseEvent): void {
    if (t.id === this.id() || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    void this.selection.release();
  }

  protected onToggle(e: { seat: SeatData; on: boolean }): void {
    void this.selection.toggle({ id: e.seat.id, label: e.seat.label }, e.on);
  }

  protected onLimit(): void {
    this.toast.show({ tone: 'warning', message: maxSeatsText(this.maxSeats()) });
  }

  protected pendingText(p: PendingOrder): string {
    const next = this.closed() ? 'Suất này đã ngừng bán online, nếu hủy đơn thì bạn không chọn lại ghế được.' : 'Muốn đổi ghế, bạn hủy đơn này trước.';
    return `Ghế ${p.labels.join(', ')} đang chờ thanh toán ở đơn ${p.code}. ${next}`;
  }

  protected async cancelPending(): Promise<void> {
    const orderId = this.selection.pendingOrder()?.orderId;
    if ((await this.selection.cancelPending(!this.closed())) === 'paid' && orderId) void this.router.navigate(['/don', orderId, 'xac-nhan']);
  }

  protected next(): void {
    void this.router.navigate(['/suat', this.id(), 'thanh-toan']);
  }

  protected offline(v: View): boolean {
    return v.kind === 'error' && v.offline;
  }

  protected retry(): void {
    void this.tenantStore.ensure(); // lần đầu lỗi thì tải lại rạp
    this.reload.update((n) => n + 1);
  }

  /** Lỗi thì giữ bản đang có. */
  private async refreshDetail(): Promise<void> {
    const id = this.id();
    try {
      const d = await firstValueFrom(this.catalog.showtime(id));
      if (id === this.id()) this.detail.set(d);
    } catch {
      // vẫn là màn đóng bán
    }
  }

  private async fetchDay(d: ShowtimeDetail): Promise<Day> {
    const list = await firstValueFrom(this.catalog.showtimes({ cinemaId: d.cinemaId, date: vnDateKey(new Date(d.startsAt)), movieId: d.movie.id }));
    const avail = await firstValueFrom(this.booking.availability(list.map((s) => s.id)));
    return { list, avail: availabilityMap(avail) };
  }
}

function value<T>(s: LoadState<T>): T | undefined {
  return s.status === 'ready' ? s.value : undefined;
}
