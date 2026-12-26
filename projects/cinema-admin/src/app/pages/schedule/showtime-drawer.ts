import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PriceType, ShowtimeView, StaffApi, toApiError } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  ButtonComponent,
  DialogComponent,
  DrawerComponent,
  FooterSlotDirective,
  formatLabel,
  formatLongDate,
  formatTime,
  formatVND,
  IconDirective,
  StatusBadgeComponent,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { unsure } from '../../shared/unsure';
import { CLEANUP_MIN, showTime, TYPE_LABELS } from './schedule.model';

const CLEANUP_MS = CLEANUP_MIN * 60_000;
const BADGES: Record<string, string> = { DRAFT: 'draft', ON_SALE: 'on_sale', CANCELLED: 'show_cancelled' };

/** Chi tiết một suất; hủy thì hỏi lại rồi gọi ngay tại đây. */
@Component({
  selector: 'app-showtime-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, DrawerComponent, FooterSlotDirective, IconDirective, RouterLink, StatusBadgeComponent],
  styles: ':host { display: contents; } .sd-bad { color: var(--danger); } .sd-orders { margin: var(--space-3) 0 0; }',
  templateUrl: './showtime-drawer.html',
})
export class ShowtimeDrawerComponent {
  readonly show = input.required<ShowtimeView>();
  /** Loại ghế phòng này bán được. */
  readonly types = input.required<PriceType[]>();
  readonly sellable = input.required<boolean>();
  /** Đang bán mà khách không mua online được, vì phim đã ngừng chiếu. */
  readonly counterOnly = input(false);
  /** Ngày của suất đã qua: không còn giờ nào để sửa sang. */
  readonly past = input(false);
  readonly offline = input(false);
  /** Trang đang gửi mở bán. */
  readonly opening = input(false);
  /** Tải lại lịch, trả về các suất mới; undefined khi tải lỗi. */
  readonly reload = input.required<() => Promise<ShowtimeView[] | undefined>>();
  readonly edit = output<void>();
  readonly open = output<void>();
  readonly cancelled = output<ShowtimeView>();
  readonly dismiss = output<void>();

  private readonly staff = inject(StaffApi);
  private gone = false;

  protected readonly badge = computed(() => BADGES[this.show().status] ?? 'closed');
  protected readonly draft = computed(() => this.show().status === 'DRAFT');
  protected readonly cancellable = computed(() => this.draft() || this.show().status === 'ON_SALE');
  protected readonly locked = computed(() => this.offline() || this.opening());
  protected readonly info = computed(() => {
    const s = this.show();
    const end = Date.parse(s.endsAt);
    const prices = this.types().map((t) => `${TYPE_LABELS[t]}\u00a0${s.prices[t] ? formatVND(s.prices[t]) : 'chưa có giá'}`);
    return {
      when: `${showTime(s)} – ${formatTime(new Date(end - CLEANUP_MS))} · ${formatLongDate(new Date(s.startsAt))}`,
      rows: [
        ['Phòng', s.roomName],
        ['Dọn phòng đến', formatTime(new Date(end))],
        ['Định dạng', s.format],
        ['Âm thanh', formatLabel('', s.language, '')],
        ['Giá vé', prices.join(' · ')],
        ...(this.counterOnly() ? [['Bán vé', 'Chỉ ở quầy, vì phim đã ngừng chiếu']] : []),
      ],
    };
  });

  protected readonly asking = signal(false);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  /** Không hủy được vì đã có đơn: kèm lối tới các đơn đó. */
  protected readonly hasOrders = signal(false);
  protected readonly askTitle = computed(() => `Hủy suất ${showTime(this.show())} ${this.show().movieTitle}?`);

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected ask(): void {
    this.error.set(undefined);
    this.hasOrders.set(false);
    this.asking.set(true);
  }

  protected keep(): void {
    if (!this.sending()) this.asking.set(false);
  }

  protected async cancel(): Promise<void> {
    if (this.sending() || this.offline()) return;
    const id = this.show().id;
    this.sending.set(true);
    this.error.set(undefined);
    this.hasOrders.set(false);
    let done: ShowtimeView | undefined;
    try {
      done = await firstValueFrom(this.staff.cancelShowtime(id));
    } catch (err) {
      const e = toApiError(err);
      this.hasOrders.set(e.code === 'HAS_TICKETS');
      if (e.code === 'SYNC_FAILED') this.error.set('Chưa hủy được, suất vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.');
      else if (unsure(e)) {
        const fresh = await this.reload()();
        done = fresh?.find((s) => s.id === id && s.status === 'CANCELLED');
        const why = e.status === 0 ? 'Mất kết nối mạng' : 'Máy chủ đang lỗi';
        if (!done) this.error.set(fresh ? `${why} nên chưa hủy được. Bạn thử lại nhé.` : `${why}, chưa rõ đã hủy chưa. Có mạng lại thì bạn xem trạng thái suất trên lịch nhé.`);
      } else if (e.status !== 401) this.error.set(e.message);
    }
    this.sending.set(false);
    if (done && !this.gone) this.cancelled.emit(done);
  }
}
