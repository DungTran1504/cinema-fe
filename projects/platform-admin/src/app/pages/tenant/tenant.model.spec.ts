import { ApiError, networkError, PlatformTenantDetail } from '@cinema/api-client';
import { owner, tenant, tenantDetail } from '../../core/platform.fixture';
import { cinemaText, keyTrouble, neverSeen, refusal, tenantInfo, uncertain, webhookBadge } from './tenant.model';

const LOCAL = { protocol: 'http:', host: 'localhost:4202' };
const info = (over: Partial<PlatformTenantDetail> = {}, at = LOCAL) => tenantInfo(tenantDetail(over), at);
const lines = (over: Partial<PlatformTenantDetail> = {}) => Object.fromEntries(info(over).lines.map((l) => [l.label, l.value]));
const error = (status: number, code = `HTTP_${status}`, message = 'Câu của server') => new ApiError(status, code, message);

describe('cinemaText', () => {
  it.each([
    [[], 'Chưa có cụm nào'],
    [['Hải Đăng Nha Trang'], '1 · Hải Đăng Nha Trang'],
    [['A', 'B', 'C'], '3 · A, B, C'],
    [['A', 'B', 'C', 'D'], '4 · A, B, C và 1 cụm nữa'],
    [['A', 'B', 'C', 'D', 'E'], '5 · A, B, C và 2 cụm nữa'],
  ])('%j ⇒ %s', (names, want) => expect(cinemaText(names)).toBe(want));
});

describe('webhookBadge', () => {
  it.each([
    [1000, 1000, 'success', '100%'],
    [996, 1000, 'success', '99,6%'],
    [99_999, 100_000, 'success', '99,9%'],
    [990, 1000, 'success', '99%'],
    [989, 1000, 'warning', '98,9%'],
    [900, 1000, 'warning', '90%'],
    [899, 1000, 'danger', '89,9%'],
    [1, 10_000, 'danger', '<0,1%'],
    [0, 5, 'danger', '0%'],
    // số đang hiện là 99% thì màu cũng phải là của 99%
    [9_896, 10_000, 'success', '99%'],
  ])('%i trên %i ⇒ %s, %s', (sent, total, tone, share) => {
    expect(webhookBadge({ sent, total })).toEqual({ tone, text: `Webhook ${share} thành công` });
  });

  it('chưa gửi lần nào, hoặc cổng không trả lời thì không có nhãn', () => {
    expect([webhookBadge({ sent: 0, total: 0 }), webhookBadge(null)]).toEqual([undefined, undefined]);
  });
});

describe('tenantInfo', () => {
  it('đủ dòng theo đúng thứ tự', () => {
    const got = info({ cinemas: ['Hải Đăng Nha Trang'], rooms: 4, seats: 1486, accounts: 9, revenueThisMonth: 289_350_000, tenant: tenant({ ticketsThisMonth: 3215 }) });
    expect(got.lines).toEqual([
      { label: 'Cụm rạp', value: '1 · Hải Đăng Nha Trang' },
      { label: 'Phòng chiếu', value: '4 phòng · 1.486 ghế' },
      { label: 'Nhân viên', value: '9 tài khoản' },
      { label: 'Vé tháng này', value: '3.215' },
      { label: 'Doanh thu tháng này', value: '289.350.000\u00a0₫' },
    ]);
    expect(got.status).toBe('active');
    expect(info({ tenant: tenant({ status: 'LOCKED' }) }).status).toBe('locked');
  });

  it('không có số là gạch, 0 vẫn là 0', () => {
    expect(lines({ tenant: tenant({ ticketsThisMonth: null }), revenueThisMonth: null })).toMatchObject({ 'Vé tháng này': '—', 'Doanh thu tháng này': '—' });
    expect(lines({ tenant: tenant({ ticketsThisMonth: 0 }), revenueThisMonth: 0, rooms: 0, seats: 0, accounts: 0 })).toMatchObject({
      'Vé tháng này': '0', 'Doanh thu tháng này': '0\u00a0₫', 'Phòng chiếu': '0 phòng · 0 ghế', 'Nhân viên': '0 tài khoản',
    });
  });

  it('ngày tạo theo giờ Việt Nam, kèm địa chỉ trang bán vé', () => {
    const late = tenant({ slug: 'hai-dang', createdAt: '2026-11-17T17:30:00Z' });
    expect(info({ tenant: late }).about).toBe('hai-dang.localhost:4200 · tạo 18/11/2026');
  });

  it('link trang bán vé theo nơi đang mở; không suy được tên miền thì không có link', () => {
    expect([LOCAL, { protocol: 'https:', host: 'platform.x.vn' }, { protocol: 'http:', host: 'localhost:3000' }].map((at) => info({}, at).shopUrl)).toEqual([
      'http://may-xanh.localhost:4200',
      'https://may-xanh.x.vn',
      undefined,
    ]);
  });

  it('màu: mã gốc và màu nút ở nền sáng; chưa có hoặc hỏng thì trống', () => {
    expect(info({ tenant: tenant({ brandColor: '#f2542d' }) }).brand).toEqual({ color: '#f2542d', text: '#f2542d → nút #d93b0c' });
    expect([null, '', 'red', 'url(x)', '#12345'].map((brandColor) => info({ tenant: tenant({ brandColor }) }).brand)).toEqual(Array(5).fill(undefined));
    for (const brandColor of ['#000000', '#ffffff', '#fff', '#f5d90a']) expect(info({ tenant: tenant({ brandColor }) }).brand?.text).toMatch(/^#[0-9a-f]+ → nút #[0-9a-f]{6}$/);
  });
});

describe('lỗi', () => {
  it('chưa rõ kết quả: mất phản hồi, server hỏng giữa chừng, thân trả lời hỏng; dịch vụ khác không nhận thì rõ', () => {
    expect([networkError(), error(500), error(504), error(200), error(502, 'SYNC_FAILED'), error(401), error(409)].map(uncertain)).toEqual([true, true, true, true, false, false, false]);
  });

  it('câu từ chối: 403, 404 viết lại cho chủ nền tảng, còn lại theo server', () => {
    expect([403, 404, 409].map((s) => refusal(error(s), 'rạp'))).toEqual(['Tài khoản này không có quyền làm việc này.', 'Không tìm thấy rạp này nữa.', 'Câu của server']);
  });

  it('tạo lại khóa: hai câu của hai kiểu hỏng; bị từ chối thẳng thì khóa không đổi nên không có', () => {
    expect([error(502, 'SYNC_FAILED'), networkError(), error(500), error(403), error(401)].map((e) => keyTrouble('regenerate', e))).toEqual([
      'Chưa tạo lại được, khóa cũ vẫn dùng. Nếu rạp báo không thanh toán được thì bấm Đồng bộ lại.',
      'Chưa rõ đã tạo lại chưa. Bạn bấm Đồng bộ lại để ba nơi dùng cùng một khóa.',
      'Chưa rõ đã tạo lại chưa. Bạn bấm Đồng bộ lại để ba nơi dùng cùng một khóa.',
      undefined,
      undefined,
    ]);
  });

  it('đồng bộ lại hỏng kiểu gì cũng còn việc phải làm', () => {
    expect([error(502, 'SYNC_FAILED'), networkError(), error(500), error(403)].map((e) => keyTrouble('resync', e))).toEqual([
      'Chưa đồng bộ lại được vì dịch vụ đặt vé hoặc cổng thanh toán chưa nhận. Bạn bấm Đồng bộ lại sau ít phút nhé.',
      'Mất kết nối mạng, chưa rõ đã đồng bộ lại chưa. Bạn bấm Đồng bộ lại lần nữa nhé.',
      'Máy chủ đang lỗi, chưa rõ đã đồng bộ lại chưa. Bạn bấm Đồng bộ lại lần nữa nhé.',
      'Chưa đồng bộ lại được. Tài khoản này không có quyền làm việc này.',
    ]);
  });
});

describe('neverSeen', () => {
  it('chỉ người còn mật khẩu tạm mà chưa đăng nhập lần nào', () => {
    const seen = '2026-12-26T03:00:00Z';
    expect([owner(), owner({ lastSeenAt: seen }), owner({ mustChangePassword: false }), owner({ mustChangePassword: false, lastSeenAt: seen }), owner({ active: false })].map(neverSeen)).toEqual([
      true, false, false, false, false,
    ]);
  });
});
