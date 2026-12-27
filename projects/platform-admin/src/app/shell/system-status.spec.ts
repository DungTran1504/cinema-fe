import { PlatformOverview } from '@cinema/api-client';
import { overview } from '../core/platform.fixture';
import { systemStatus } from './system-status';

type Row = [string, Partial<PlatformOverview>, tone: string, icon: string];

const stuck = (over: Partial<NonNullable<PlatformOverview['stuck']>>) => ({ stuck: { refunds: 0, pendingOrders: 0, doubleSold: 0, missingTickets: 0, ...over } });

/** Theo thứ tự ưu tiên. */
const ROWS: Row[] = [
  ['Đặt vé không trả lời', { services: { booking: false, payments: true }, stuck: null, payments: null, previousTickets: null }, 'danger', 'circle-alert'],
  ['Cổng thanh toán không trả lời', { services: { booking: true, payments: false } }, 'danger', 'circle-alert'],
  ['2 ghế bán trùng', stuck({ doubleSold: 2 }), 'danger', 'circle-alert'],
  ['3 đơn thiếu vé', stuck({ missingTickets: 3 }), 'danger', 'circle-alert'],
  ['1.204 đơn kẹt hoàn tiền', stuck({ refunds: 1204 }), 'warning', 'triangle-alert'],
  ['5 đơn treo', stuck({ pendingOrders: 5 }), 'warning', 'triangle-alert'],
  ['Đang bật sự cố', { chaos: { url: 'https://pay.x.vn/admin/chaos', on: true } }, 'warning', 'webhook'],
];

/** Gộp nhiều sự cố vào một bản. */
function merge(rows: Row[]): PlatformOverview {
  return rows.reduce<PlatformOverview>((o, [, over]) => {
    const both = o.stuck && over.stuck;
    const services = { booking: o.services.booking && (over.services?.booking ?? true), payments: o.services.payments && (over.services?.payments ?? true) };
    const sum = both && {
      refunds: o.stuck!.refunds + over.stuck!.refunds,
      pendingOrders: o.stuck!.pendingOrders + over.stuck!.pendingOrders,
      doubleSold: o.stuck!.doubleSold + over.stuck!.doubleSold,
      missingTickets: o.stuck!.missingTickets + over.stuck!.missingTickets,
    };
    return { ...o, ...over, services, stuck: 'stuck' in over ? (sum ?? null) : o.stuck };
  }, overview());
}

describe('systemStatus', () => {
  it.each(ROWS)('%s', (text, over, tone, icon) => {
    expect(systemStatus(overview(over))).toEqual({ tone, icon, text });
  });

  it('nhiều sự cố cùng lúc: báo cái nặng nhất', () => {
    // bỏ dần từ trên xuống thì hiện đúng dòng kế tiếp
    const texts = ROWS.map((_, i) => systemStatus(merge(ROWS.slice(i)))?.text);
    expect(texts).toEqual(ROWS.map(([text]) => text));
  });

  it('không có gì thì mới là bình thường', () => {
    const ok = { tone: 'success', icon: 'circle-check', text: 'Hệ thống bình thường' };
    expect(systemStatus(overview())).toEqual(ok);
    // nút vặn mở được nhưng chưa bật sự cố nào
    expect(systemStatus(overview({ chaos: { url: 'https://pay.x.vn/admin/chaos', on: false } }))).toEqual(ok);
  });

  describe('đặt vé vừa khởi động, chưa đo đơn kẹt lần nào', () => {
    const measuring = { services: { booking: true, payments: true }, stuck: null };

    it('chưa biết thì không nói gì, nhất là không nói bình thường', () => {
      expect(systemStatus(overview(measuring))).toBeUndefined();
      expect(systemStatus(overview({ ...measuring, chaos: { url: 'https://pay.x.vn/admin/chaos', on: false } }))).toBeUndefined();
    });

    it('biết chắc điều khác thì vẫn báo', () => {
      const chaos = { url: 'https://pay.x.vn/admin/chaos', on: true };
      expect(systemStatus(overview({ ...measuring, chaos }))?.text).toBe('Đang bật sự cố');
      expect(systemStatus(overview({ ...measuring, services: { booking: true, payments: false } }))?.text).toBe('Cổng thanh toán không trả lời');
    });
  });
});
