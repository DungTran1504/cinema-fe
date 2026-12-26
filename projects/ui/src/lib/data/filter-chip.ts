import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { IconDirective } from '../icon/icon';

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * Chip lọc: phần vẽ như bản mẫu, bên trên phủ một <select> trong suốt.
 * `value` không có trong `options` thì chỉ hiện nhãn, không tự phát `picked`: nơi dùng quyết định bỏ lọc hay chờ danh sách về.
 */
@Component({
  selector: 'cb-filter-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: `
    :host { position: relative; display: inline-flex; min-width: 0; max-width: 100%; }
    select { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; border: 0; opacity: 0; font: 400 16px/22px var(--font-sans); }
    select:disabled { cursor: not-allowed; }
    select:hover:enabled + .cb-chip:not([aria-pressed='true']) { border-color: var(--ink-muted); }
    select:focus-visible + .cb-chip { box-shadow: var(--focus-ring); }
    select:disabled + .cb-chip { background: var(--surface-sunken); border-color: var(--line); color: var(--ink-subtle); }
    select:disabled + .cb-chip .cb-chip__k { color: inherit; }
    .cb-chip { max-width: 100%; }
    .value { overflow: hidden; text-overflow: ellipsis; }
    @media (pointer: coarse) {
      select { inset: -6px 0; height: calc(100% + 12px); }
    }
  `,
  template: `
    <select #box class="cb-select" [attr.aria-label]="label()" [disabled]="disabled()" (change)="pick(box.value)">
      @for (o of options(); track o.value) {
        <option [value]="o.value">{{ o.label }}</option>
      }
    </select>
    <!-- prettier-ignore -->
    <span class="cb-chip" aria-hidden="true" [attr.aria-pressed]="active()"><span class="cb-chip__k">{{ label() }}{{ text() ? ':' : '' }}</span>@if (text()) {<span class="value">{{ text() }}</span>}<svg cbIcon name="chevron-down" [size]="16"></svg></span>
  `,
})
export class FilterChipComponent {
  readonly label = input.required<string>();
  readonly options = input.required<FilterOption[]>();
  readonly value = input.required<string>();
  readonly active = input(false);
  readonly disabled = input(false);
  readonly picked = output<string>();

  private readonly box = viewChild.required<ElementRef<HTMLSelectElement>>('box');
  private readonly picks = signal(0);
  protected readonly text = computed(() => this.options().find((o) => o.value === this.value())?.label);

  constructor() {
    // Chạy sau khi có <option>. Không khớp mục nào thì phải để trống: đứng ở mục đầu thì chọn mục đó không có sự kiện change.
    afterRenderEffect(() => {
      this.options();
      this.picks();
      const el = this.box().nativeElement;
      if (el.value !== this.value()) el.value = this.value();
    });
  }

  protected pick(value: string): void {
    // Nơi dùng không nhận thì ô chọn trở về `value`.
    this.picks.update((n) => n + 1);
    this.picked.emit(value);
  }
}
