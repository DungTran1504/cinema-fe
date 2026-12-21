import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogApi, OrderView, toApiError } from '@cinema/api-client';
import { ButtonComponent, CinemaLogoComponent, formatDateKey, formatTime, formatVND, IconDirective, StatusBadgeComponent, vnDateKey } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { loadOrder } from '../../shared/order.store';
import { clearHoldOf } from '../seats/hold.store';

/** "19:24 · 12/12/2026" theo giờ Việt Nam. */
export function refundedText(iso: string): string {
  const d = new Date(iso);
  return `${formatTime(d)} · ${formatDateKey(vnDateKey(d))}`;
}

/** Màn 8 — Không giữ được ghế: thanh toán đến sau khi hết giữ ghế, tiền được hoàn tự động. */
@Component({
  selector: 'app-no-seat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonComponent, CinemaLogoComponent, IconDirective, StatusBadgeComponent],
  templateUrl: './no-seat.html',
  styleUrl: './no-seat.css',
})
export class NoSeatComponent {
  readonly order = input.required<OrderView>();

  private readonly catalog = inject(CatalogApi);
  protected readonly tenant = inject(TenantStore).tenant;

  /** Phim của suất (null: chưa về hoặc lỗi), cancelled: suất đã hủy/không còn. */
  private readonly movieId = signal<string | null>(null);
  protected readonly cancelled = signal(false);
  private seq = 0;

  protected readonly refunded = computed(() => this.order().status === 'REFUNDED');
  protected readonly seatText = computed(() => this.order().seats.map((s) => s.label).join(', '));
  protected readonly amount = computed(() => formatVND(this.order().amount));
  protected readonly refundedAt = computed(() => {
    const at = this.order().refundedAt;
    return at ? refundedText(at) : '';
  });
  private readonly day = computed(() => vnDateKey(new Date(this.order().showtime.startsAt)));
  protected readonly otherLink = computed(() => (this.movieId() ? ['/phim', this.movieId()!] : ['/']));
  protected readonly otherParams = computed(() => (this.movieId() ? { ngay: this.day() } : { cum: this.order().cinemaId, ngay: this.day() }));

  constructor() {
    effect(() => {
      const id = this.order().showtime.id;
      untracked(() => void this.loadShowtime(id));
    });
  }

  protected again(): void {
    // Chỉ xoá lượt giữ của chính đơn này; lượt giữ khác của suất (mới hơn) giữ nguyên.
    clearHoldOf(this.order().showtime.id, loadOrder(this.order().id)?.holdId);
  }

  private async loadShowtime(id: string): Promise<void> {
    const my = ++this.seq;
    this.movieId.set(null);
    this.cancelled.set(false);
    try {
      const s = await firstValueFrom(this.catalog.showtime(id));
      if (my === this.seq) this.movieId.set(s.movie.id);
    } catch (e) {
      const status = toApiError(e).status;
      if (my === this.seq && (status === 404 || status === 400)) this.cancelled.set(true);
    }
  }
}
