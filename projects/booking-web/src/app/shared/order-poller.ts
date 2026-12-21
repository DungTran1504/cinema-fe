import { InjectionToken } from '@angular/core';
import { OrderView, toApiError } from '@cinema/api-client';

export interface PollTiming {
  poll: number;
  latePoll: number;
  late: number;
}

export const POLL_TIMING = new InjectionToken<PollTiming>('POLL_TIMING', {
  providedIn: 'root',
  factory: () => ({ poll: 2000, latePoll: 5000, late: 30_000 }),
});

/** Hỏi trạng thái đơn lặp lại, không bao giờ 2 lời gọi cùng lúc; trễ thì giãn nhịp, 403/404 thì dừng. */
export class OrderPoller {
  private stopped = false;
  private paused = false;
  private inFlight = false;
  private isLate = false;
  private next?: ReturnType<typeof setTimeout>;
  private lateTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly fetch: () => Promise<OrderView>,
    private readonly timing: PollTiming,
    private readonly on: { order(o: OrderView): void; denied(): void; late(): void },
  ) {}

  start(): void {
    this.lateTimer = setTimeout(() => {
      this.isLate = true;
      this.on.late();
    }, this.timing.late);
    void this.tick();
  }

  /** Tab ẩn: thôi hẹn lần sau (lời gọi đang chạy vẫn chạy). */
  pause(): void {
    this.paused = true;
    clearTimeout(this.next);
  }

  resume(): void {
    this.paused = false;
    if (!this.stopped && !this.inFlight) void this.tick();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.next);
    clearTimeout(this.lateTimer);
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.inFlight) return;
    this.inFlight = true;
    try {
      const o = await this.fetch();
      if (this.stopped) return;
      this.on.order(o);
    } catch (e) {
      if (this.stopped) return;
      const err = toApiError(e);
      if (err.status === 403 || err.status === 404) {
        this.stop();
        this.on.denied();
        return;
      }
    } finally {
      this.inFlight = false;
    }
    if (!this.stopped && !this.paused) {
      clearTimeout(this.next);
      this.next = setTimeout(() => void this.tick(), this.isLate ? this.timing.latePoll : this.timing.poll);
    }
  }
}
