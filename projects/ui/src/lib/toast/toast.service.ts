import { Injectable, signal } from '@angular/core';
import { IconName } from '../icon/icons-data';
import { Tone } from '../types';

export interface ToastInput {
  tone?: Tone;
  icon?: IconName;
  title?: string;
  message?: string;
  action?: string;
  onAction?: () => void;
  /** ms; 0 = không tự ẩn. Mặc định 4000 (--duration-toast). */
  duration?: number;
}

export interface ToastItem extends ToastInput {
  id: number;
}

/** Hàng đợi thông báo nhanh, vẽ bởi cb-toast-region. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly items = signal<ToastItem[]>([]);
  readonly toasts = this.items.asReadonly();
  private seq = 0;

  show(t: ToastInput): number {
    const id = ++this.seq;
    this.items.update((list) => [...list, { ...t, id }]);
    const ms = t.duration ?? 4000;
    if (ms > 0) setTimeout(() => this.dismiss(id), ms);
    return id;
  }

  dismiss(id: number): void {
    this.items.update((list) => list.filter((t) => t.id !== id));
  }

  /** Xoá hết, kể cả thông báo không tự ẩn. */
  clear(): void {
    this.items.set([]);
  }

  act(id: number): void {
    this.items().find((t) => t.id === id)?.onAction?.();
    this.dismiss(id);
  }
}
