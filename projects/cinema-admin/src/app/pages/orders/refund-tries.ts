import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { OrderDetail, ServerClock } from '@cinema/api-client';
import { SessionStore } from '../../core/session.store';

/** Đồng hồ máy so với server có thể lệch chừng này mà không biết. */
const SLACK_MS = 3000;

/**
 * Những lần gửi hủy của ngăn kéo đang mở. Server trả 200 cả khi đơn đã bị người khác hủy từ trước, nên trước khi dặn trả tiền
 * phải tự nhận ra lần hủy nào là của mình: đúng tên, đúng lý do, và không sớm hơn lúc gửi.
 */
@Injectable()
export class RefundTries {
  private readonly session = inject(SessionStore);
  private readonly clock = inject(ServerClock);
  private readonly sent: { note: string; at: number }[] = [];
  /** Đã gửi mà chưa biết server đã hủy chưa. */
  readonly unsure = signal(false);
  /** Ngăn kéo đã đóng: kết quả về sau phải báo bằng cách khác. */
  closed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  /** `reason` đã dồn khoảng trắng, để giống chữ server ghi vào lịch sử. */
  add(reason: string): void {
    const name = this.session.user()?.name.trim();
    this.sent.push({ note: `${name || 'Nhân viên'} · ${reason}`, at: Date.now() + this.clock.offsetMs });
  }

  /** Lần vừa gửi bị từ chối: chắc chắn không phải nó hủy đơn. */
  drop(): void {
    this.sent.pop();
  }

  mine({ events }: OrderDetail): boolean {
    const cancel = events.find((e) => e.status === 'REFUND_PENDING' || e.status === 'REFUNDED');
    return !!cancel && this.sent.some((t) => t.note === cancel.note && Date.parse(cancel.at) >= t.at - SLACK_MS);
  }
}
