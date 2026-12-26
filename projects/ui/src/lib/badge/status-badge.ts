import { Component, computed, input } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';
import { Tone } from '../types';

/** Bộ trạng thái có sẵn: [tone, icon, nhãn]. */
export const STATUSES: Record<string, [Tone, IconName, string]> = {
  pending_payment: ['warning', 'clock', 'Chờ thanh toán'],
  paid: ['success', 'circle-check', 'Đã thanh toán'],
  expired: ['neutral', 'hourglass', 'Hết hạn'],
  cancelled: ['neutral', 'circle-x', 'Đã hủy'],
  refund_pending: ['warning', 'clock', 'Đang hoàn tiền'],
  refunded: ['info', 'rotate-ccw', 'Đã hoàn tiền'],
  paid_no_seat: ['danger', 'triangle-alert', 'Không giữ được ghế (đã hoàn)'],
  draft: ['info', 'pencil', 'Nháp'],
  on_sale: ['success', 'ticket', 'Đang bán'],
  closed: ['neutral', 'lock', 'Đã đóng'],
  show_cancelled: ['danger', 'ban', 'Đã hủy'],
  checked_in: ['success', 'check', 'Đã soát'],
  not_checked: ['neutral', 'scan-line', 'Chưa soát'],
  active: ['success', 'circle-check', 'Đang hoạt động'],
  locked: ['danger', 'lock', 'Đã khóa'],
  online: ['brand', 'globe', 'Online'],
  counter: ['neutral', 'store', 'Tại quầy'],
};

/** Nhãn trạng thái: icon + chữ + màu. icon null = bỏ icon. */
@Component({
  selector: 'cb-status-badge',
  imports: [IconDirective],
  styles: ':host { display: contents; }',
  template: `
    <span class="cb-badge" [class]="toneClass()" [class.cb-badge--lg]="size() === 'lg'"
      >@if (resolvedIcon(); as ic) {
        <svg cbIcon [name]="ic" [size]="14" [strokeWidth]="2.25"></svg>
      }<ng-content>{{ text() }}</ng-content></span
    >
  `,
})
export class StatusBadgeComponent {
  readonly status = input<string>();
  readonly tone = input<Tone>();
  readonly icon = input<IconName | null>();
  readonly size = input<'md' | 'lg'>('md');

  private readonly preset = computed(() => STATUSES[this.status() ?? '']);
  protected readonly toneClass = computed(() => {
    const t = this.tone() ?? this.preset()?.[0] ?? 'neutral';
    return t === 'neutral' ? '' : `cb-badge--${t}`;
  });
  protected readonly resolvedIcon = computed(() => (this.icon() === undefined ? this.preset()?.[1] : this.icon()));
  protected readonly text = computed(() => this.preset()?.[2] ?? this.status() ?? '');
}
