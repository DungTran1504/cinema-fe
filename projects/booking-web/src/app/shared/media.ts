import { DestroyRef, inject, Signal, signal } from '@angular/core';

/** Signal theo media query (vd. bố cục máy tính ≥ 960px); không có matchMedia ⇒ false. */
export function mediaSignal(query: string): Signal<boolean> {
  const mm = typeof matchMedia === 'function' ? matchMedia(query) : null;
  const s = signal(mm?.matches ?? false);
  if (mm) {
    const on = (e: { matches: boolean }) => s.set(e.matches);
    mm.addEventListener('change', on);
    inject(DestroyRef, { optional: true })?.onDestroy(() => mm.removeEventListener('change', on));
  }
  return s.asReadonly();
}
