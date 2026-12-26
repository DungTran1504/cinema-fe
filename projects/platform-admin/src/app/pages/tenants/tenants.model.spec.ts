import { PlatformOverview, PlatformTenant } from '@cinema/api-client';
import { overview, tenant } from '../../core/platform.fixture';
import { cards, matches, toRow } from './tenants.model';

/** Bốn rạp của bản mẫu, tổng 18.940 vé. */
const FOUR: PlatformTenant[] = [
  tenant(),
  tenant({ id: 't2', name: 'Rạp Hải Đăng', slug: 'hai-dang', brandColor: '#f2542d', cinemaCount: 1, ticketsThisMonth: 3_215 }),
  tenant({ id: 't3', name: 'Rạp Phù Sa', slug: 'phu-sa', brandColor: '#12a594', cinemaCount: 1, ticketsThisMonth: 3_245 }),
  tenant({ id: 't4', name: 'Rạp Đồi Thông', slug: 'doi-thong', status: 'LOCKED', brandColor: '#8e4ec6', cinemaCount: 1, ticketsThisMonth: 0 }),
];
const four = (over: Partial<PlatformOverview> = {}) => cards(overview({ tenants: FOUR, ...over }));
/** Vé tháng này so với cùng kỳ tháng trước. */
const versus = (now: number, before: number) => cards(overview({ tenants: [tenant({ ticketsThisMonth: now })], previousTickets: before })).tickets;

describe('cards', () => {
  it('như bản mẫu', () => {
    expect(four()).toEqual({
      active: { value: '3 / 4', hint: '1 rạp đang khóa' },
      tickets: { label: 'Vé tháng 12', value: '18.940', delta: { value: '9%', direction: 'up' }, hint: 'so với cùng kỳ tháng 11' },
      payments: { value: '0,8%', hint: '27 / 3.412 giao dịch' },
    });
  });

  it('không rạp nào khóa', () => {
    expect(cards(overview()).active).toEqual({ value: '1 / 1', hint: 'Không rạp nào bị khóa' });
  });

  it('chưa có rạp nào mà dịch vụ vẫn chạy: vé là 0, không phải gạch', () => {
    const c = cards(overview({ tenants: [], previousTickets: 0, payments: { failed: 0, total: 0 } }));
    expect([c.active.value, c.tickets.value]).toEqual(['0 / 0', '0']);
  });

  describe('vé so với cùng kỳ tháng trước', () => {
    it.each([
      ['tăng', 109, 100, { value: '9%', direction: 'up' }],
      ['giảm', 91, 100, { value: '9%', direction: 'down' }],
      ['tăng gấp đôi', 200, 100, { value: '100%', direction: 'up' }],
      ['tháng này chưa bán vé nào', 0, 100, { value: '100%', direction: 'down' }],
      ['còn 1 vé thì chưa phải giảm hết', 1, 17_376, { value: '99%', direction: 'down' }],
      ['tăng chút ít', 17_377, 17_376, { value: '<1%', direction: 'up' }],
      ['giảm chút ít', 17_375, 17_376, { value: '<1%', direction: 'down' }],
      ['tăng rất lớn thì ghi gấp mấy lần', 18_940, 3, { value: 'gấp 6.313 lần', direction: 'up' }],
      ['mốc đổi cách ghi', 1_099, 100, { value: '999%', direction: 'up' }],
      ['mốc đổi cách ghi', 1_100, 100, { value: 'gấp 11 lần', direction: 'up' }],
    ])('%s (%i / %i)', (_name, now, before, delta) => {
      expect(versus(now, before)).toMatchObject({ delta, hint: 'so với cùng kỳ tháng 11' });
    });

    it('bằng nhau thì không có mũi tên', () => {
      expect(versus(500, 500)).toEqual({ label: 'Vé tháng 12', value: '500', hint: 'ngang cùng kỳ tháng 11' });
    });

    it('cùng kỳ chưa có vé thì không có chênh lệch', () => {
      expect(versus(500, 0)).toEqual({ label: 'Vé tháng 12', value: '500', hint: 'Cùng kỳ tháng 11 chưa có vé' });
      expect(versus(0, 0)).toEqual({ label: 'Vé tháng 12', value: '0', hint: 'Cùng kỳ tháng 11 chưa có vé' });
    });
  });

  describe('tháng theo giờ Việt Nam lúc server trả lời, không theo giờ máy', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-06-15T00:00:00Z'));
    });
    afterEach(() => vi.useRealTimers());

    it.each([
      ['phút cuối tháng 12', '2026-12-31T16:59:59Z', 'Vé tháng 12', 'tháng 11'],
      ['0 giờ ngày 1/1, ở UTC còn là tháng 12', '2026-12-31T17:00:00Z', 'Vé tháng 1', 'tháng 12'],
      ['tháng 2', '2027-02-10T05:00:00Z', 'Vé tháng 2', 'tháng 1'],
    ])('%s', (_name, asOf, label, before) => {
      expect(four({ asOf }).tickets).toMatchObject({ label, hint: `so với cùng kỳ ${before}` });
      expect(four({ asOf, previousTickets: 0 }).tickets.hint).toBe(`Cùng kỳ ${before} chưa có vé`);
    });
  });

  describe('thanh toán lỗi', () => {
    it.each([
      [27, 3_412, '0,8%'],
      [0, 3_412, '0%'],
      [1, 100_000, '<0,1%'],
      [1, 2_000, '0,1%'],
      [1, 8, '12,5%'],
      [8, 100, '8%'],
      [3_411, 3_412, '99,9%'],
      [5, 5, '100%'],
    ])('%i / %i ⇒ %s', (failed, total, value) => {
      expect(cards(overview({ payments: { failed, total } })).payments.value).toBe(value);
    });

    it('chưa có giao dịch', () => {
      expect(cards(overview({ payments: { failed: 0, total: 0 } })).payments).toEqual({ value: '—', hint: 'Chưa có giao dịch nào' });
    });
  });

  describe('dịch vụ không trả lời', () => {
    const DOWN = 'Dịch vụ đặt vé chưa trả lời';
    const down = { previousTickets: null, payments: null, stuck: null, services: { booking: false, payments: true } };

    it('đặt vé: số vé và thanh toán lỗi là gạch, rạp vẫn đếm được', () => {
      const c = cards(overview({ ...down, tenants: FOUR.map((t) => ({ ...t, ticketsThisMonth: null })) }));
      expect(c).toEqual({
        active: { value: '3 / 4', hint: '1 rạp đang khóa' },
        tickets: { label: 'Vé tháng 12', value: '—', hint: DOWN },
        payments: { value: '—', hint: DOWN },
      });
    });

    it('đặt vé chết lúc chưa có rạp nào: vẫn là gạch, không phải 0', () => {
      expect(cards(overview({ ...down, tenants: [] })).tickets).toMatchObject({ value: '—', hint: DOWN });
    });

    it('thiếu số của một rạp thì không cộng như 0', () => {
      const tenants = [tenant(), tenant({ id: 't2', ticketsThisMonth: null })];
      expect(cards(overview({ tenants })).tickets).toMatchObject({ value: '—', hint: DOWN });
    });

    it('cổng thanh toán chết không làm mất số nào: tỉ lệ lỗi do dịch vụ đặt vé đếm', () => {
      expect(four({ chaos: null, services: { booking: true, payments: false } })).toEqual(four());
    });
  });
});

describe('toRow', () => {
  const row = (over: Partial<PlatformTenant> = {}, host = 'platform.x.vn') => toRow(tenant(over), host);

  it('chữ của từng cột', () => {
    expect(row()).toMatchObject({ host: 'may-xanh.x.vn', status: 'active', cinemas: '2', tickets: '12.480', created: '02/11/2026' });
    expect(row({ status: 'LOCKED' }).status).toBe('locked');
  });

  it('chưa bán vé nào là 0, dịch vụ đặt vé không trả lời là gạch', () => {
    expect([row({ ticketsThisMonth: 0 }).tickets, row({ ticketsThisMonth: null }).tickets]).toEqual(['0', '—']);
  });

  it('địa chỉ thật của trang bán vé; không suy được tên miền thì chỉ có tên miền con', () => {
    expect([row({}, 'localhost:4202').host, row({}, '127.0.0.1:4202').host]).toEqual(['may-xanh.localhost:4200', 'may-xanh']);
  });

  it('ngày tạo theo giờ Việt Nam', () => {
    expect([row({ createdAt: '2026-11-01T16:59:59Z' }).created, row({ createdAt: '2026-11-01T17:00:00Z' }).created]).toEqual(['01/11/2026', '02/11/2026']);
  });
});

describe('matches', () => {
  const t = tenant({ name: 'Rạp Hải Đăng', slug: 'cine-hd' });

  it.each([
    ['không dấu', 'hai dang', true],
    ['có dấu', 'Hải Đăng', true],
    ['dấu tách rời của máy Mac', 'Hải Đăng'.normalize('NFD'), true],
    ['một phần, chữ hoa, thừa dấu cách', '  HAI   d ', true],
    ['tên miền con', 'cine-', true],
    ['tên miền con viết hoa', 'CINE-HD', true],
    ['trống là mọi rạp', '', true],
    ['toàn dấu cách', '   ', true],
    ['rạp khác', 'may xanh', false],
    ['ký tự đặc biệt không phải mẫu tìm', '.*', false],
    ['dán địa chỉ trang bán vé', 'https://cine-hd.x.vn/phim', true],
    ['chép từ cột Tên miền con', 'cine-hd.localhost:4200', true],
    ['địa chỉ của rạp khác', 'hd.x.vn', false],
  ])('%s', (_name, query, want) => {
    expect(matches(t, query)).toBe(want);
  });

  it('tên có dấu chấm vẫn tìm được', () => {
    expect(matches(tenant({ name: 'Rạp Q.1', slug: 'quan-1' }), 'q.1')).toBe(true);
  });
});
