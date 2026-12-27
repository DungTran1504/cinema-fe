import { DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ApiError, mapApiError, networkError, ServerClock } from '@cinema/api-client';
import { defer, Subscription, throwError, timeout } from 'rxjs';
import { SessionStore } from './session.store';
import { pollWhileVisible } from './poll';

/** Server treo quá mức này coi như mất mạng, nếu không thì nhịp sau không bao giờ được hỏi. */
const TIMEOUT_MS = 15_000;
const OFFLINE_AFTER = 3;

export type LiveStatus = 'loading' | 'ready' | 'stale' | 'offline' | 'error';

/** Dữ liệu tự làm mới của một trang, tạo trong constructor hoặc field của trang. Mỗi lúc chỉ có một lời gọi cho khóa đang xem. */
export class LiveData<T> {
  private readonly clock = inject(ServerClock);
  private readonly dataSig = signal<T | undefined>(undefined);
  private readonly atSig = signal<number | undefined>(undefined);
  private readonly errorSig = signal<ApiError | undefined>(undefined);
  private readonly statusSig = signal<LiveStatus>('loading');

  readonly data = this.dataSig.asReadonly();
  /** Giờ server lúc nhận bản đang hiện. */
  readonly at = this.atSig.asReadonly();
  readonly error = this.errorSig.asReadonly();
  readonly status = this.statusSig.asReadonly();

  private key?: string;
  /** Số lần hỏi lỗi liên tiếp. */
  private fails = 0;
  private request = Subscription.EMPTY;
  private running?: Promise<void>;
  private queued?: Promise<void>;

  constructor(
    private readonly fetch: (key: string) => Promise<T>,
    everyMs: number,
  ) {
    const session = inject(SessionStore);
    const stop = pollWhileVisible(() => {
      if (this.key !== undefined && !this.running) void this.run(this.key);
    }, everyMs);
    // Tab đang ẩn thì thôi: hiện lại sẽ tự hỏi.
    const ask = () => {
      if (document.visibilityState !== 'hidden') void this.reload();
    };
    window.addEventListener('online', ask);
    window.addEventListener('offline', ask);
    inject(DestroyRef).onDestroy(() => {
      stop();
      window.removeEventListener('online', ask);
      window.removeEventListener('offline', ask);
      this.key = undefined;
      this.cancel();
    });
    // Đăng nhập lại mà vẫn ở trang này (tab khác đã đăng nhập).
    effect(() => {
      if (session.state() === 'in' && untracked(this.error)?.status === 401) untracked(() => void this.reload());
    });
  }

  open(key: string): void {
    if (key !== this.key) {
      this.cancel();
      this.key = key;
      this.clear();
      this.errorSig.set(undefined);
    }
    void this.reload();
  }

  /** Xong khi đã có bản hỏi sau lúc gọi: lượt đang chạy có thể đã đọc trước khi vừa lưu, nên chờ nó rồi hỏi thêm. */
  reload(): Promise<void> {
    if (this.key === undefined) return Promise.resolve();
    if (this.dataSig() === undefined) this.statusSig.set('loading');
    if (this.queued) return this.queued;
    if (!this.running) return this.run(this.key);
    const next: Promise<void> = this.running.then(() => {
      if (this.queued !== next || this.key === undefined) return;
      this.queued = undefined;
      return this.run(this.key);
    });
    return (this.queued = next);
  }

  /** Vừa ghi xong: hiện ngay giá trị mới, bỏ lượt đang chạy vì có thể đã đọc trước lúc ghi. Gọi `reload()` sau đó. */
  patch(change: (value: T) => T): void {
    const now = this.dataSig();
    if (now === undefined) return;
    this.cancel();
    this.dataSig.set(change(now));
  }

  private run(key: string): Promise<void> {
    return (this.running = new Promise((done) => {
      this.request = defer(() => this.fetch(key))
        .pipe(timeout({ first: TIMEOUT_MS, with: () => throwError(networkError) }), mapApiError())
        .subscribe({ next: (v) => this.accept(v), error: (e: ApiError) => this.fail(e) });
      this.request.add(() => {
        this.running = undefined;
        done();
      });
    }));
  }

  /** Bỏ lượt đang chạy; ai đang chờ reload() thì được trả lời ngay. */
  private cancel(): void {
    this.queued = undefined;
    this.request.unsubscribe();
  }

  private clear(): void {
    this.dataSig.set(undefined);
    this.atSig.set(undefined);
  }

  private accept(value: T): void {
    this.fails = 0;
    this.dataSig.set(value);
    this.atSig.set(Date.now() + this.clock.offsetMs);
    this.errorSig.set(undefined);
    this.statusSig.set('ready');
  }

  private fail(e: ApiError): void {
    // 401, 403 là server có trả lời, không phải mất mạng.
    const refused = e.status === 401 || e.status === 403;
    this.fails = refused ? 0 : this.fails + 1;
    if (e.status === 403) this.clear();
    this.errorSig.set(e);
    if (!refused && (this.fails >= OFFLINE_AFTER || !navigator.onLine)) this.statusSig.set('offline');
    else this.statusSig.set(this.dataSig() === undefined ? 'error' : 'stale');
  }
}
