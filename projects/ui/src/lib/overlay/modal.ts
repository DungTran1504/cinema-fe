import { AfterViewInit, Directive, ElementRef, inject, input, OnDestroy, output } from '@angular/core';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Hành vi hộp phủ: focus vào trong, Tab xoay vòng, Esc đóng, đóng thì trả focus. */
@Directive({ selector: '[cbModal]' })
export class ModalDirective implements AfterViewInit, OnDestroy {
  readonly cbModalContained = input(false);
  readonly cbModalDismissible = input(true);
  readonly cbModalDismiss = output<void>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly prev = document.activeElement as HTMLElement | null;

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.cbModalDismissible()) {
      e.stopPropagation();
      this.cbModalDismiss.emit();
    }
    if (e.key === 'Tab') {
      const f = [...this.el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!f.length) return;
      const a = f[0];
      const b = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        b.focus();
      } else if (!e.shiftKey && document.activeElement === b) {
        e.preventDefault();
        a.focus();
      }
    }
  };

  ngAfterViewInit(): void {
    if (!this.cbModalContained()) {
      const first = this.el.querySelector<HTMLElement>('[data-autofocus]') ?? this.el.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
    }
    document.addEventListener('keydown', this.onKey);
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKey);
    if (!this.cbModalContained()) this.prev?.focus?.();
  }
}
