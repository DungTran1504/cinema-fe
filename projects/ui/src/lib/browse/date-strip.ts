import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { formatDayLabel, vnDateKey } from '../format/format';
import { TodayService } from '../format/today';

/** Dải chọn ngày chiếu: mỗi ngày một nút; so ngày theo giờ VN nên khác instance cùng ngày vẫn được chọn. */
@Component({
  selector: 'cb-date-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'cb-date-strip',
    role: 'group',
    '[attr.aria-label]': 'label()',
  },
  template: `
    @for (c of chips(); track c.key) {
      <button type="button" class="cb-date" [attr.aria-pressed]="c.key === selectedKey()" [attr.aria-label]="c.aria" (click)="value.set(c.date)">
        <span class="cb-date__dow">{{ c.dow }}</span><span class="cb-date__day">{{ c.day }}</span>
      </button>
    }
  `,
})
export class DateStripComponent {
  readonly dates = input.required<Date[]>();
  readonly today = input<Date>();
  readonly label = input('Chọn ngày');
  readonly value = model<Date | undefined>();

  private readonly todaySvc = inject(TodayService);

  protected readonly selectedKey = computed(() => {
    const v = this.value();
    return v ? vnDateKey(v) : '';
  });
  protected readonly chips = computed(() => {
    const today = this.today() ?? this.todaySvc.today();
    return this.dates().map((date) => {
      const d = formatDayLabel(date, today);
      const near = d.dow === 'Hôm nay' || d.dow === 'Ngày mai';
      return { key: vnDateKey(date), date, dow: d.dow, day: d.day, aria: (near ? d.dow + ', ' : '') + d.full };
    });
  });
}
