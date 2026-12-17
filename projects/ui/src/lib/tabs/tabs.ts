import { Component, computed, ElementRef, inject, input, model } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';

export interface TabItem {
  value: string;
  label: string;
  count?: number;
  icon?: IconName;
}

/** Thanh phân đoạn; mũi tên trái/phải chuyển tab, chỉ tab đang chọn nhận Tab. */
@Component({
  selector: 'cb-tabs',
  imports: [IconDirective],
  host: {
    class: 'cb-tabs',
    role: 'tablist',
    '[attr.aria-label]': 'label() ?? null',
    '[class.cb-tabs--lg]': 'size() === "lg"',
    '[class.cb-tabs--block]': 'block()',
  },
  template: `
    @for (it of items(); track it.value; let i = $index) {
      <button type="button" role="tab" class="cb-tab"
        [attr.aria-selected]="it.value === current()"
        [attr.tabindex]="it.value === current() ? 0 : -1"
        (click)="select(it.value)" (keydown)="onKey($event, i)"
      >
        @if (it.icon; as ic) {
          <svg cbIcon [name]="ic" [size]="18"></svg>
        }
        {{ it.label }}
        @if (it.count !== undefined) {
          <span class="cb-tab__count">{{ it.count }}</span>
        }
      </button>
    }
  `,
})
export class TabsComponent {
  readonly items = input<TabItem[]>([]);
  readonly size = input<'md' | 'lg'>('md');
  readonly block = input(false);
  readonly label = input<string>();
  readonly value = model<string | undefined>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // value không khớp mục nào thì coi như mục đầu, để luôn có một tab nhận Tab.
  protected readonly current = computed(() => {
    const v = this.value();
    const items = this.items();
    return items.some((it) => it.value === v) ? v : items[0]?.value;
  });

  protected select(v: string): void {
    this.value.set(v);
  }

  protected onKey(e: KeyboardEvent, i: number): void {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const items = this.items();
    const j = (i + d + items.length) % items.length;
    this.select(items[j].value);
    (this.host.querySelectorAll('.cb-tab')[j] as HTMLElement | undefined)?.focus();
  }
}
