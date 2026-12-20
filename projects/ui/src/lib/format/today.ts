import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { startOfVnDay } from './format';

const DAY_MS = 86_400_000;

/** Ngày hôm nay (00:00 giờ VN) tự đổi khi qua nửa đêm, để nhãn "Hôm nay" không bị cũ. */
@Injectable({ providedIn: 'root' })
export class TodayService {
  private readonly value = signal(startOfVnDay(Date.now()));
  readonly today = this.value.asReadonly();
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') this.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
    this.schedule();
  }

  private refresh() {
    const t = startOfVnDay(Date.now());
    if (t.getTime() !== this.value().getTime()) this.value.set(t);
    this.schedule();
  }

  /** Hẹn tới nửa đêm VN kế tiếp + 1 s (máy ngủ thì visibilitychange bù). */
  private schedule() {
    clearTimeout(this.timer);
    const next = startOfVnDay(Date.now()).getTime() + DAY_MS + 1000;
    this.timer = setTimeout(() => this.refresh(), next - Date.now());
  }
}
