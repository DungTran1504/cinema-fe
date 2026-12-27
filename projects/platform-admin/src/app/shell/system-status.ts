import { PlatformOverview } from '@cinema/api-client';
import { formatVND, IconName, Tone } from '@cinema/ui';

export interface SystemStatus {
  tone: Tone;
  icon: IconName;
  text: string;
}

const danger = (text: string): SystemStatus => ({ tone: 'danger', icon: 'circle-alert', text });
const warning = (text: string, icon: IconName = 'triangle-alert'): SystemStatus => ({ tone: 'warning', icon, text });
const num = (n: number) => formatVND(n, { unit: false });

/** Sự cố nặng nhất đang có; undefined khi chưa đủ số để nói là bình thường. Realtime chưa có số nên không kiểm. */
export function systemStatus({ services, stuck, chaos }: PlatformOverview): SystemStatus | undefined {
  if (!services.booking) return danger('Đặt vé không trả lời');
  if (!services.payments) return danger('Cổng thanh toán không trả lời');
  if (stuck?.doubleSold) return danger(`${num(stuck.doubleSold)} ghế bán trùng`);
  if (stuck?.missingTickets) return danger(`${num(stuck.missingTickets)} đơn thiếu vé`);
  if (stuck?.refunds) return warning(`${num(stuck.refunds)} đơn kẹt hoàn tiền`);
  if (stuck?.pendingOrders) return warning(`${num(stuck.pendingOrders)} đơn treo`);
  if (chaos?.on) return warning('Đang bật sự cố', 'webhook');
  return stuck ? { tone: 'success', icon: 'circle-check', text: 'Hệ thống bình thường' } : undefined;
}
