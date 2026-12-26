import { computed, DestroyRef, inject, Injectable, Signal, signal } from '@angular/core';
import { CanDeactivateFn, NavigationSkipped, Router } from '@angular/router';
import { SessionStore } from '../core/session.store';

interface Question {
  answer: Promise<boolean>;
  resolve: (leave: boolean) => void;
}

/** Thay đổi chưa lưu của trang đang mở. Hộp hỏi vẽ một lần ở AdminShell. */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly tracked = signal<readonly Signal<boolean>[]>([]);
  private readonly dirty = computed(() => this.tracked().some((d) => d()));
  private readonly question = signal<Question | null>(null);

  readonly asking = computed(() => this.question() !== null);

  constructor() {
    // Bấm Back rồi Forward lúc đang hỏi: đã về lại trang này, không còn gì để hỏi.
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationSkipped) this.answer(false);
    });
  }

  /** Gọi trong constructor của trang; trang đóng thì tự thôi theo dõi. */
  track(dirty: Signal<boolean>, destroyRef: DestroyRef): void {
    const warn = (e: Event) => {
      if (dirty()) e.preventDefault();
    };
    this.tracked.update((all) => [...all, dirty]);
    window.addEventListener('beforeunload', warn);
    destroyRef.onDestroy(() => {
      window.removeEventListener('beforeunload', warn);
      this.tracked.update((all) => all.filter((d) => d !== dirty));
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
