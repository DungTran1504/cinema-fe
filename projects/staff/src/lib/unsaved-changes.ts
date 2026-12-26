import { computed, DestroyRef, inject, Injectable, Signal, signal } from '@angular/core';
import { CanDeactivateFn, NavigationSkipped, Router } from '@angular/router';
import { SessionStore } from './session.store';

interface Question {
  answer: Promise<boolean>;
  resolve: (leave: boolean) => void;
}

interface Tracked {
  dirty: Signal<boolean>;
  note?: Signal<string | undefined>;
}

/** Thay đổi chưa lưu của trang đang mở. Hộp hỏi là `app-unsaved-dialog`, đặt một lần ở khung. */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly tracked = signal<readonly Tracked[]>([]);
  private readonly dirty = computed(() => this.tracked().some((t) => t.dirty()));
  private readonly question = signal<Question | null>(null);

  readonly asking = computed(() => this.question() !== null);
  /** Lời trong hộp hỏi, kèm chỗ chưa lưu nếu trang có nói. */
  readonly text = computed(() => [...this.tracked().map((t) => t.dirty() && t.note?.()), 'Rời trang này thì mất các thay đổi vừa làm.'].filter(Boolean).join(' '));

  constructor() {
    // Bấm Back rồi Forward lúc đang hỏi: đã về lại trang này, không còn gì để hỏi.
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationSkipped) this.answer(false);
    });
  }

  /** Gọi trong constructor của trang; trang đóng thì tự thôi theo dõi. `note`: câu nói rõ chỗ chưa lưu không thấy trên màn. */
  track(dirty: Signal<boolean>, destroyRef: DestroyRef, note?: Signal<string | undefined>): void {
    const warn = (e: Event) => {
      if (dirty()) e.preventDefault();
    };
    this.tracked.update((all) => [...all, { dirty, note }]);
    window.addEventListener('beforeunload', warn);
    destroyRef.onDestroy(() => {
      window.removeEventListener('beforeunload', warn);
      this.tracked.update((all) => all.filter((t) => t.dirty !== dirty));
      // Trang đã đóng mà câu hỏi còn đó (vd. hết phiên lúc đang hỏi) thì bỏ, để không hiện lại sau khi đăng nhập.
      if (!this.dirty()) this.answer(true);
    });
  }

  /** true: rời được. Đang hỏi sẵn thì chung câu trả lời với lần hỏi đó. */
  confirm(): Promise<boolean> {
    if (!this.dirty()) return Promise.resolve(true);
    const open = this.question();
    if (open) return open.answer;
    let resolve!: (leave: boolean) => void;
    const answer = new Promise<boolean>((r) => (resolve = r));
    this.question.set({ answer, resolve });
    return answer;
  }

  answer(leave: boolean): void {
    this.question()?.resolve(leave);
    this.question.set(null);
  }
}

/** Cho trang có form. Hết phiên thì không lưu được nữa nên không giữ người dùng lại. */
export const unsavedGuard: CanDeactivateFn<unknown> = () => inject(SessionStore).state() !== 'in' || inject(UnsavedChanges).confirm();
