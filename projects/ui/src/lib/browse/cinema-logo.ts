import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** "Rạp Mây Xanh" ⇒ "MX"; một từ ⇒ 2 chữ đầu */
export function initials(name: string): string {
  const words = name.replace(/^Rạp\s+/i, '').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2)).toUpperCase();
}

@Component({
  selector: 'cb-cinema-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Logo ngang dài thì thu nhỏ, không đẩy tên rạp ra khỏi khung.
  styles: `
    .cb-logo__img { max-width: 120px; object-fit: contain; }
    :host(.cb-logo--sm) .cb-logo__img { max-width: 80px; }
  `,
  host: { class: 'cb-logo', '[class.cb-logo--sm]': 'size() === "sm"' },
  template: `
    @if (src(); as s) {
      <img class="cb-logo__img" [src]="s" alt="" />
    } @else {
      <span class="cb-logo__mark" aria-hidden="true">{{ mark() }}</span>
    }
    <span class="cb-logo__name"
      >{{ name() }}@if (sub()) {<span class="cb-logo__sub">{{ sub() }}</span>}</span
    >
  `,
})
export class CinemaLogoComponent {
  readonly name = input.required<string>();
  readonly src = input<string | null>();
  readonly sub = input<string>();
  readonly size = input<'md' | 'sm'>('md');

  protected mark() {
    return initials(this.name());
  }
}
