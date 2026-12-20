import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { tap } from 'rxjs';

const NOISE_MS = 2000;

/** Độ lệch giờ server − giờ máy, đo từ header Date của phản hồi API (chính xác tới giây). */
@Injectable({ providedIn: 'root' })
export class ServerClock {
  private offset = 0;

  get offsetMs(): number {
    return this.offset;
  }

  /** Header Date thiếu/hỏng thì giữ độ lệch cũ; lệch dưới 2 giây là nhiễu (Date cắt tới giây + độ trễ mạng). */
  observe(date: string | null): void {
    const t = date ? Date.parse(date) : NaN;
    if (Number.isNaN(t)) return;
    const d = t - Date.now();
    this.offset = Math.abs(d) < NOISE_MS ? 0 : d;
  }

  /** Mốc giờ của server (ISO) đổi sang giờ máy, so được với Date.now(). */
  toClientMs(serverIso: string): number {
    return Date.parse(serverIso) - this.offset;
  }
}

export const serverTimeInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const clock = inject(ServerClock);
  return next(req).pipe(
    tap((e) => {
      if (e instanceof HttpResponse) clock.observe(e.headers.get('Date'));
    }),
  );
};
