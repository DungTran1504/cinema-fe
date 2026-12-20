import { HttpErrorResponse } from '@angular/common/http';
import { ERROR_KINDS } from '@cinema/ui';
import { catchError, OperatorFunction, throwError } from 'rxjs';

const NETWORK_MESSAGE = `${ERROR_KINDS.offline.title}. ${ERROR_KINDS.offline.description}`;
const GENERIC_MESSAGE = ERROR_KINDS.error.description;

/** Lỗi API thống nhất: body `{code, message, details}` của backend, hoặc mã tự đặt (NETWORK, HTTP_<status>, UNKNOWN). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function networkError(): ApiError {
  return new ApiError(0, 'NETWORK', NETWORK_MESSAGE);
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (!(e instanceof HttpErrorResponse)) return new ApiError(0, 'UNKNOWN', GENERIC_MESSAGE);
  if (e.status === 0) return networkError();
  const body = e.error as { code?: unknown; message?: unknown; details?: unknown } | null;
  if (body && typeof body === 'object' && typeof body.code === 'string')
    return new ApiError(
      e.status,
      body.code,
      typeof body.message === 'string' ? body.message : GENERIC_MESSAGE,
      body.details && typeof body.details === 'object' ? (body.details as Record<string, unknown>) : {},
    );
  return new ApiError(e.status, `HTTP_${e.status}`, GENERIC_MESSAGE);
}

export function mapApiError<T>(): OperatorFunction<T, T> {
  return catchError((e: unknown) => throwError(() => toApiError(e)));
}
