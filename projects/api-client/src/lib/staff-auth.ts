import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';
import { catchError, defer, switchMap, throwError } from 'rxjs';

/** Phiên nhân viên do app cung cấp; refresh() tự gộp các lời gọi đồng thời, lỗi thì ném ApiError. */
export interface AuthSession {
  accessToken(): string | null;
  refresh(): Promise<string>;
}

export const AUTH_SESSION = new InjectionToken<AuthSession>('AUTH_SESSION');

export const staffAuthInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/v1/') || req.url.startsWith('/api/v1/core/auth/')) return next(req);
  const session = inject(AUTH_SESSION);
  const send = (token: string) => next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
  const refreshAndSend = () => defer(() => session.refresh()).pipe(switchMap(send));
  const token = session.accessToken();
  // token vừa làm mới mà vẫn 401 thì trả lỗi luôn
  if (token === null) return refreshAndSend();
  return send(token).pipe(catchError((e: unknown) => (e instanceof HttpErrorResponse && e.status === 401 ? refreshAndSend() : throwError(() => e))));
};
