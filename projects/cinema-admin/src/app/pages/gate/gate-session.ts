import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { CheckinApi, CheckinResult, ServerClock, toApiError } from '@cinema/api-client';
import { formatTime } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { GateView, gateView } from './gate.model';

const RESULT_MS = 1500;
/** Mã vắng mặt chừng này mới tính là một lần đưa vé mới. */
const GONE_MS = 3000;
/** Mất mạng mà mã còn trong khung thì gửi lại cách lần trước ít nhất chừng này. */
const RETRY_MS = 1000;
/** Vé vừa hợp lệ mà đọc lại bằng cách kia (quét ↔ nhập tay) trong chừng này thì vẫn là lượt đó, không phải khách khác. */
const SAME_ENTRY_MS = RESULT_MS + GONE_MS;
const MAX_RECENT = 10;
/** Giờ server đo được chỉ chính xác tới vài giây; server nghẽn có thể ghi nhận sau khi máy này đã thôi chờ. */
const LOST_EARLY_MS = 5000;
const LOST_LATE_MS = 30_000;

const LOST = 'Chưa kiểm được vé. Quét lại nhé.';
const NOT_READY = 'Chưa có danh sách suất để soát. Bạn đợi chút rồi thử lại nhé.';

export interface GateConfig {
  /** Suất được phép vào; rỗng là chưa tải xong danh sách, chưa soát được. */
  showtimeIds: string[];
  cinemaId: string;
  tenant: string;
}

export interface GateLog {
  ok: boolean;
  time: string;
  text: string;
}

type Body = { qr: string } | { code: string };

const isManual = (job: Job) => 'code' in job.body;
/** Mã QR và mã gõ tay không so được với nhau, đơn và ghế trong câu trả lời thì được. */
const ticketOf = (r: CheckinResult) => (r.orderCode && r.seatLabels.length ? [r.orderCode, ...r.seatLabels].join() : null);

/** Một lần kiểm vé. */
interface Job {
  key: string;
  body: Body;
  done: Promise<void>;
  finish: () => void;
}

function newJob(key: string, body: Body): Job {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  return { key, body, done, finish };
}

/** Luồng soát vé: quét hoặc nhập mã → kiểm → hiện kết quả 1,5 giây → quét tiếp. Mỗi lúc chỉ kiểm một vé. Cung cấp ở trang. */
@Injectable()
export class GateSession {
  private readonly api = inject(CheckinApi);
  private readonly clock = inject(ServerClock);
  private readonly destroyRef = inject(DestroyRef);

  private readonly config = signal<GateConfig | null>(null);
  private readonly phaseSig = signal<'scanning' | 'checking' | 'result'>('scanning');
  private readonly viewSig = signal<GateView | null>(null);
  private readonly recentSig = signal<readonly GateLog[]>([]);
  private readonly problemSig = signal<string | null>(null);
  private readonly justSeenSig = signal(false);

  /** Đã có suất để soát. */
  readonly ready = computed(() => !!this.config()?.showtimeIds.length);
  readonly phase = this.phaseSig.asReadonly();
  readonly view = this.viewSig.asReadonly();
  /** 10 lượt gần nhất, mới nhất trước. */
  readonly recent = this.recentSig.asReadonly();
  readonly problem = this.problemSig.asReadonly();
  /** Mã đang đưa vào khung vừa được kiểm xong. */
  readonly justSeen = this.justSeenSig.asReadonly();
  /** Bảng nhập tay đang mở: không nhận mã từ camera, vẫn nhớ mã nào còn trong khung. */
  readonly paused = signal(false);
  /** Gọi mỗi khi có kết quả; mất mạng thì không gọi. */
  onChecked: (ok: boolean) => void = () => undefined;

  private current?: Job;
  private readonly queue: Job[] = [];
  /** Mã quét đã gửi: lần cuối còn thấy, và có phải bị báo sai suất không. */
  private readonly sent = new Map<string, { seenAt: number; wrongShow: boolean }>();
  /** Mã đã gửi mà mất phản hồi: từ lúc gửi lần đầu tới lúc thôi chờ lần cuối. */
  private readonly lost = new Map<string, { from: number; to: number }>();
  private retry = { key: '', at: 0 };
  /** Lượt hợp lệ gần nhất. */
  private entered?: { ticket: string | null; manual: boolean; at: number };
  private resultTimer?: ReturnType<typeof setTimeout>;
  private seenTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.resultTimer);
      clearTimeout(this.seenTimer);
    });
  }

  /** Suất đang soát. Gọi lại mỗi khi đổi suất, đổi cụm hoặc tải lại danh sách; đang tải thì đưa danh sách rỗng. */
  configure(c: GateConfig): void {
    const old = this.config();
    if (old && old.cinemaId === c.cinemaId && old.tenant === c.tenant && old.showtimeIds.join() === c.showtimeIds.join()) return;
    this.config.set({ ...c, showtimeIds: [...c.showtimeIds] });
    // "Sai suất" chỉ đúng với suất đã chọn lúc đó: đổi rồi thì vé còn trong khung phải được kiểm lại.
    for (const [key, s] of this.sent) if (s.wrongShow) this.sent.delete(key);
    this.setJustSeen(false);
    if (this.ready() && this.problemSig() === NOT_READY) this.problemSig.set(null);
  }

  /** Camera đang thấy mã này; gọi ở mọi khung đọc được. */
  seen(text: string): void {
    if (this.destroyRef.destroyed) return;
    const key = `qr:${text}`;
    const now = Date.now();
    const last = this.sent.get(key);
    const held = !!last && now - last.seenAt < GONE_MS;
    if (last) last.seenAt = now;
    if (this.phaseSig() !== 'scanning' || this.paused()) return;
    if (held) this.setJustSeen(true);
    else if (this.retry.key !== key || now >= this.retry.at) void this.check(newJob(key, { qr: text }));
  }

  /** Mã nhập tay. Đang kiểm hoặc đang hiện kết quả vé khác thì chờ tới lượt. Xong khi có kết quả hoặc lỗi. */
  submitCode(code: string): Promise<void> {
    const text = code.trim().toUpperCase();
    if (!text || this.destroyRef.destroyed) return Promise.resolve();
    // Server hiểu mã gõ thiếu gạch, thừa khoảng trắng.
    const key = `code:${text.replace(/[\s\-–—]/g, '')}`;
    const same = [this.current, ...this.queue].find((j) => j?.key === key);
    if (same) return same.done;
    const job = newJob(key, { code: text });
    if (this.phaseSig() === 'scanning') void this.check(job);
    else this.queue.push(job);
    return job.done;
  }

  private async check(job: Job): Promise<void> {
    const c = this.config();
    // Danh sách rỗng thì server coi mọi vé là sai suất.
    if (!c?.showtimeIds.length) {
      this.problemSig.set(NOT_READY);
      job.finish();
      return this.next();
    }
    const sentAt = Date.now();
    this.current = job;
    this.phaseSig.set('checking');
    this.setJustSeen(false);
    this.remember(job, sentAt);
    let view: GateView | undefined;
    try {
      const r = await firstValueFrom(this.api.check({ ...job.body, showtimeIds: c.showtimeIds }));
      if (this.destroyRef.destroyed) return;
      if (r.result === 'WRONG_SHOWTIME' && c !== this.config()) return await this.check(job);
      if (this.sameEntry(job, r, sentAt)) return this.skip(job);
      view = this.show(job, r, c);
    } catch (e) {
      if (!this.destroyRef.destroyed) this.fail(job, e, sentAt);
    } finally {
      job.finish();
    }
    if (view) this.onChecked(view.ok);
  }

  private show(job: Job, r: CheckinResult, c: GateConfig): GateView {
    const now = new Date(Date.now() + this.clock.offsetMs);
    const view = gateView(r, { now, cinemaId: c.cinemaId, tenant: c.tenant, manual: isManual(job), lostBefore: this.lostBefore(job, r) });
    if (view.ok) this.entered = { ticket: ticketOf(r), manual: isManual(job), at: Date.now() };
    this.lost.delete(job.key);
    const sent = this.sent.get(job.key);
    if (sent) sent.wrongShow = r.result === 'WRONG_SHOWTIME';
    this.problemSig.set(null);
    this.viewSig.set(view);
    this.phaseSig.set('result');
    this.recentSig.update((all) => [{ ok: view.ok, time: formatTime(now), text: view.log }, ...all].slice(0, MAX_RECENT));
    this.resultTimer = setTimeout(() => this.next(), RESULT_MS);
    return view;
  }

  /** Vé khác của cùng đơn, hoặc vé chưa thấy hợp lệ ở máy này, thì không phải. */
  private sameEntry(job: Job, r: CheckinResult, sentAt: number): boolean {
    const last = this.entered;
    if (r.result !== 'ALREADY_USED' || !last?.ticket || last.manual === isManual(job)) return false;
    return last.ticket === ticketOf(r) && sentAt - last.at <= SAME_ENTRY_MS;
  }

  /** Không tính là một lượt: chỉ nhắc vé vừa quét xong. */
  private skip(job: Job): void {
    this.lost.delete(job.key);
    this.problemSig.set(null);
    this.setJustSeen(true);
    this.next();
  }

  /** Không có kết quả thì không được báo vé sai: chỉ báo lỗi và cho quét lại. */
  private fail(job: Job, e: unknown, sentAt: number): void {
    const err = toApiError(e);
    const rejected = err.status >= 400 && err.status < 500;
    if (!rejected) this.lost.set(job.key, { from: this.lost.get(job.key)?.from ?? sentAt, to: Date.now() });
    this.sent.delete(job.key);
    this.retry = { key: job.key, at: sentAt + RETRY_MS };
    this.problemSig.set(rejected ? err.message : LOST);
    this.next();
  }

  private next(): void {
    this.current = undefined;
    this.viewSig.set(null);
    const job = this.queue.shift();
    if (job) void this.check(job);
    else this.phaseSig.set('scanning');
  }

  private remember(job: Job, now: number): void {
    for (const [key, s] of this.sent) if (now - s.seenAt >= GONE_MS) this.sent.delete(key);
    if ('qr' in job.body) this.sent.set(job.key, { seenAt: now, wrongShow: false });
  }

  /**
   * Giờ dùng vé rơi đúng khoảng máy này mất phản hồi; ngoài khoảng đó là vé đã dùng thật.
   * Lần mất của cách kia (quét ↔ nhập tay) không cho biết là vé nào nên chỉ so được giờ.
   */
  private lostBefore(job: Job, r: CheckinResult): boolean {
    if (!r.usedAt) return false;
    const used = this.clock.toClientMs(r.usedAt);
    return [...this.lost].some(
      ([key, l]) => (key === job.key || key.startsWith('code:') !== isManual(job)) && used >= l.from - LOST_EARLY_MS && used <= l.to + LOST_LATE_MS,
    );
  }

  private setJustSeen(on: boolean): void {
    clearTimeout(this.seenTimer);
    this.justSeenSig.set(on);
    if (on) this.seenTimer = setTimeout(() => this.justSeenSig.set(false), GONE_MS);
  }
}
