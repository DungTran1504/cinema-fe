import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';

export interface StatDelta {
  value: string;
  direction: 'up' | 'down';
}

export interface StatPart {
  label: string;
  value: string;
  series?: 'online' | 'counter';
}

/** Thẻ số liệu: số đã định dạng sẵn, kèm chênh lệch, ghi chú hoặc phần tách online / tại quầy. */
@Component({
  selector: 'cb-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: ':host { display: contents; }',
  template: `
    <div class="cb-stat">
      <span class="cb-stat__label"><svg cbIcon [name]="icon()" [size]="16"></svg>{{ label() }}</span>
      <span class="cb-stat__value">{{ value() }}</span>
      @if (delta() || hint()) {
        <span class="cb-stat__row">
          @if (delta(); as d) {
            <span class="cb-stat__delta" [class]="'cb-stat__delta--' + d.direction"
              ><svg cbIcon [name]="d.direction === 'down' ? 'trending-down' : 'trending-up'" [size]="16" [strokeWidth]="2.25"></svg>{{ d.value }}</span
            >
          }
          @if (hint()) {
            <span>{{ hint() }}</span>
          }
        </span>
      }
      @if (parts(); as list) {
        <span class="cb-stat__row">
          @for (p of list; track p.label) {
            <span class="cb-stat__part"
              >@if (p.series) {
                <span class="cb-key" [class]="'cb-key--' + p.series" aria-hidden="true"></span>
              }{{ p.label }} <b>{{ p.value }}</b></span
            >
          }
        </span>
      }
    </div>
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly value = input.required<string>();
  readonly delta = input<StatDelta>();
  readonly hint = input<string>();
  readonly parts = input<StatPart[]>();
}
