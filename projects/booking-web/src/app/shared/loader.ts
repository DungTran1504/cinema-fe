import { Signal, signal } from '@angular/core';
import { ApiError, toApiError } from '@cinema/api-client';

export type LoadState<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: ApiError };

/** Tải dữ liệu theo lượt: chỉ lượt gọi mới nhất được ghi (đổi ngày/cụm liên tục khi mạng chậm). */
export function createLoader<T>(): { state: Signal<LoadState<T>>; run(fn: () => Promise<T>): Promise<void> } {
  const state = signal<LoadState<T>>({ status: 'loading' });
  let seq = 0;
  return {
    state: state.asReadonly(),
    async run(fn) {
      const my = ++seq;
      state.set({ status: 'loading' });
      try {
        const value = await fn();
        if (my === seq) state.set({ status: 'ready', value });
      } catch (e) {
        if (my === seq) state.set({ status: 'error', error: toApiError(e) });
      }
    },
  };
}
