import { AfterViewInit, Directive, ElementRef, inject, input, OnDestroy, output } from '@angular/core';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Chỉ lớp phủ trên cùng (không contained) xử lý Esc/Tab, để Esc không đóng cả lớp bên dưới.
const stack: ModalDirective[] = [];
const onDocKey = (e: KeyboardEvent) => stack[stack.length - 1]?.handleKey(e);

/** Hành vi hộp phủ: focus vào trong, Tab xoay vòng, Esc đóng, đóng thì trả focus. contained: không bắt phím. */
@Directive({ selector: '[cbModal]' })
export class ModalDirective implements AfterViewInit, OnDestroy {
  readonly cbModalContained = input(false);
  readonly cbModalDismissible = input(true);
  readonly cbModalDismiss = output<void>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly prev = document.activeElement as HTMLElement | null;
  private active = false;

  ngAfterViewInit(): void {
    if (this.cbModalContained()) return;
    this.active = true;
    if (!stack.length) document.addEventListener('keydown', onDocKey);
    stack.push(this);
    const first = this.el.querySelector<HTMLElement>('[data-autofocus]') ?? this.el.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
  }

  ngOnDestroy(): void {
    if (!this.active) return;
    stack.splice(stack.indexOf(this), 1);
    if (!stack.length) document.removeEventListener('keydown', onDocKey);
    this.prev?.focus?.();
  }

  handleKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      // Hộp không đóng được vẫn nuốt Esc để lớp dưới không nhận.
      e.stopPropagation();
      if (this.cbModalDismissible()) this.cbModalDismiss.emit();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...this.el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!f.length) {
      e.preventDefault();
      return;
    }
    const a = f[0];
    const b = f[f.length - 1];
    const cur = document.activeElement;
    if (!this.el.contains(cur)) {
      e.preventDefault();
      (e.shiftKey ? b : a).focus();
    } else if (e.shiftKey && cur === a) {
      e.preventDefault();
      b.focus();
    } else if (!e.shiftKey && cur === b) {
      e.preventDefault();
      a.focus();
    }
  }
}
