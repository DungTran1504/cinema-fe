import { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { toApiError } from '@cinema/api-client';
import { tap } from 'rxjs';
import { RapStore } from './rap.store';

/** Rạp bị khóa giữa chừng thì lời gọi ghi đầu tiên bị từ chối là lúc biết. Lỗi vẫn tới nơi gọi như thường. */
export const lockedInterceptor: HttpInterceptorFn = (req, next) => {
  const injector = inject(Injector);
  return next(req).pipe(
    tap({
      error: (e: unknown) => {
        if (toApiError(e).code === 'TENANT_LOCKED') injector.get(RapStore).noticeLock();
      },
    }),
  );
};
