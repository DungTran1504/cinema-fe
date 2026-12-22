import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

export interface FeedbackDone {
  sound: boolean;
  vibrate: boolean;
}

interface Tone {
  hz: number;
  type: OscillatorType;
  /** Giây, tính từ lúc phát. */
  from: number;
  length: number;
}

const OK_TONES: Tone[] = [{ hz: 1200, type: 'sine', from: 0, length: 0.18 }];
/** Sóng vuông: loa điện thoại phát sóng sin trầm gần như không nghe thấy. */
const BAD_TONES: Tone[] = [0, 0.24].map((from) => ({ hz: 240, type: 'square', from, length: 0.16 }));

const nothing = () => undefined;

/** Âm báo và rung ở cửa soát vé. Cung cấp ở trang. */
@Injectable()
export class GateFeedback {
  private ctx?: AudioContext;
  private readonly supported = typeof AudioContext !== 'undefined';
  private readonly running = signal(false);

  /** Trình duyệt còn chờ người dùng chạm vào trang mới cho phát tiếng. */
  readonly locked = computed(() => this.supported && !this.running());

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.ctx?.close().catch(nothing));
  }

  /** Gọi trong cú chạm của người dùng; gọi nhiều lần không sao. */
  unlock(): void {
    try {
      this.ctx ??= this.open();
      void this.ctx.resume().catch(nothing);
    } catch {
      // máy không có loa hoặc trình duyệt chặn
    }
  }

  /** Trả về những gì máy đã làm được thật. */
  play(ok: boolean): FeedbackDone {
    return { sound: this.beep(ok ? OK_TONES : BAD_TONES), vibrate: this.buzz(ok ? [80] : [120, 80, 120]) };
  }

  private open(): AudioContext {
    const ctx = new AudioContext();
    const sync = () => this.running.set(ctx.state === 'running');
    ctx.addEventListener('statechange', sync);
    sync();
    return ctx;
  }

  private beep(tones: Tone[]): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    try {
      // Xếp tiếng lúc loa đang khoá thì các tiếng dồn lại, kêu một loạt khi mở.
      if (ctx.state !== 'running') {
        void ctx.resume().catch(nothing);
        return false;
      }
      for (const t of tones) {
        const start = ctx.currentTime + t.from;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = t.type;
        osc.frequency.value = t.hz;
        gain.gain.setValueAtTime(0.5, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + t.length);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + t.length);
      }
      return true;
    } catch {
      return false;
    }
  }

  private buzz(pattern: number[]): boolean {
    try {
      // Chrome máy tính cũng có vibrate và luôn trả true dù không có mô-tơ rung.
      return matchMedia('(any-pointer: coarse)').matches && navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }
}

/** Dòng chân màn kết quả; không phát, không rung được thì không nói gì. */
export function feedbackText(ok: boolean, done: FeedbackDone): string | null {
  const parts = [done.sound && `phát âm báo${ok ? '' : ' lỗi'}`, done.vibrate && `rung${ok ? '' : ' 2 lần'}`].filter(Boolean);
  return parts.length ? `Đã ${parts.join(' và ')}` : null;
}
