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

/** Màn 8 — Đơn không còn vé, tiền được hoàn: thanh toán đến sau khi hết giữ ghế, hoặc rạp hủy vé đã bán. */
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

  /** Phim của suất; null: chưa về, lỗi, hoặc phim ngừng chiếu (trang phim 404). */
  private readonly movieId = signal<string | null>(null);
  /** Suất đã hủy, không còn hoặc đã đóng bán: không mời chọn lại ghế. */
  protected readonly closed = signal(false);
  private seq = 0;

  /** Đã có vé rồi bị rạp hủy; đơn không giữ được ghế thì `paidAt` trống. */
  protected readonly voided = computed(() => !!this.order().paidAt);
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
    // Bản đơn mới của cùng suất thì không tải lại suất.
    const showtimeId = computed(() => this.order().showtime.id);
    effect(() => {
      const id = showtimeId();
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
    this.closed.set(false);
    try {
      const s = await firstValueFrom(this.catalog.showtime(id));
      if (my !== this.seq) return;
      this.movieId.set(s.movie.status === 'STOPPED' ? null : s.movie.id);
      this.closed.set(s.status === 'CLOSED');
    } catch (e) {
      const status = toApiError(e).status;
      if (my === this.seq && (status === 404 || status === 400)) this.closed.set(true);
    }
  }
}
