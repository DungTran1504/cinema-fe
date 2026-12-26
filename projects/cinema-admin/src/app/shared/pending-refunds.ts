import { computed, effect, inject, Injectable, untracked } from '@angular/core';
import { OrderAdminApi } from '@cinema/api-client';
import { firstValueFrom, map } from 'rxjs';
import { RapStore } from '../core/rap.store';
import { SessionStore } from '../core/session.store';
import { hasRole, MANAGERS } from '../core/staff.guard';
import { LiveData } from './live-data';

const EVERY_MS = 60_000;

/** Số đơn của cụm đang xem còn nợ tiền khách; chỉ hỏi cho người hoàn được tiền. AdminShell cung cấp, trang trong khung dùng chung. */
@Injectable()
export class PendingRefunds {
  private readonly orders = inject(OrderAdminApi);
  private readonly rap = inject(RapStore);
  private readonly session = inject(SessionStore);
  private readonly cinemaId = computed(() => (hasRole(this.session.user()?.roles, MANAGERS) ? this.rap.cinema()?.id : undefined));
  private readonly live = new LiveData<number>(
    (cinemaId) => firstValueFrom(this.orders.list({ cinemaId, status: ['PAID_NO_SEAT', 'REFUND_PENDING'], page: 0, size: 1 }).pipe(map((p) => p.total))),
    EVERY_MS,
  );
  /** Hỏi lỗi thì là 0: số cũ có thể đã sai. */
  readonly count = computed(() => (this.cinemaId() && !this.live.error() ? (this.live.data() ?? 0) : 0));

  constructor() {
    effect(() => {
      const id = this.cinemaId();
      if (id) untracked(() => this.live.open(id));
    });
  }

  /** Vừa hủy đơn, hoặc cổng vừa hoàn xong: hỏi lại ngay. */
  reload(): void {
    void this.live.reload();
  }
}
