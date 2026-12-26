import { ApiError } from '@cinema/api-client';
import { Q1, TD } from '../rooms/rooms.fixture';
import { ANH, DUYEN, HAI, member, OWNER } from './staff.fixture';
import { applied, avatarOf, clusterText, emailKey, GRANTED, lastSeen, refusal, ROLES, staffPatch, staffState } from './staff.model';

const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-12T12:12:00Z');
const HOUR = 3_600_000;
const temp = (leftMs: number) => ({ ...DUYEN, tempPasswordExpiresAt: new Date(NOW + leftMs).toISOString() });

describe('vai trò', () => {
  it('đủ bốn vai trò, chữ và màu như bản thiết kế', () => {
    expect(ROLES).toEqual({
      TENANT_OWNER: { tone: 'brand', icon: 'building-2', name: 'Chủ rạp', short: 'Toàn quyền', sees: 'Mọi màn, mọi cụm, cài đặt và nhân viên.' },
      CINEMA_MANAGER: { tone: 'info', icon: 'calendar-clock', name: 'Quản lý cụm', short: 'Vận hành cụm được giao', sees: 'Lịch chiếu, phòng, giá, đơn hàng của cụm được giao.' },
      CASHIER: { tone: 'neutral', icon: 'store', name: 'Thu ngân', short: 'Bán tại quầy', sees: 'Chỉ Bán tại quầy và đơn của mình.' },
      TICKET_CHECKER: { tone: 'neutral', icon: 'scan-line', name: 'Soát vé', short: 'Quét vé ở cửa phòng', sees: 'Chỉ màn Soát vé trên điện thoại.' },
    });
  });

  it('không mời được chủ rạp', () => {
    expect(GRANTED).toEqual(['CINEMA_MANAGER', 'CASHIER', 'TICKET_CHECKER']);
  });
});

describe('staffState', () => {
  it('bốn trạng thái', () => {
    expect(staffState(ANH)).toEqual({ tone: 'success', icon: 'circle-check', text: 'Đang hoạt động' });
    expect(staffState(DUYEN)).toEqual({ tone: 'warning', icon: 'clock', text: 'Đã mời' });
    expect(staffState({ ...DUYEN, lastSeenAt: '2026-12-12T10:00:00Z' })).toEqual({ tone: 'warning', icon: 'clock', text: 'Chờ đổi mật khẩu' });
    expect(staffState({ ...ANH, active: false })).toEqual({ tone: 'danger', icon: 'lock', text: 'Đã khóa' });
  });

  it('đang khóa thì chỉ nói đã khóa, dù còn chờ đổi mật khẩu', () => {
    expect(staffState({ ...DUYEN, active: false }).text).toBe('Đã khóa');
  });

  it('tài khoản tạo sẵn mật khẩu, chưa đăng nhập lần nào: vẫn dùng được', () => {
    expect(staffState({ ...ANH, lastSeenAt: null }).text).toBe('Đang hoạt động');
  });
});

describe('lastSeen', () => {
  it('mật khẩu tạm: vừa cấp là 48 giờ, kể cả khi giờ server đo lệch vài giây', () => {
    expect([48 * HOUR, 48 * HOUR + 1900, 48 * HOUR - 1900].map((ms) => lastSeen(temp(ms), NOW))).toEqual(Array(3).fill('Mật khẩu tạm còn 48 giờ'));
  });

  it('mật khẩu tạm: làm tròn lên, phút cuối vẫn là 1 giờ, đúng hạn thì hết', () => {
    expect([31 * HOUR, 30.5 * HOUR, HOUR, 60_000, 1000].map((ms) => lastSeen(temp(ms), NOW))).toEqual([31, 31, 1, 1, 1].map((n) => `Mật khẩu tạm còn ${n} giờ`));
    expect([0, -1, -72 * HOUR].map((ms) => lastSeen(temp(ms), NOW))).toEqual(Array(3).fill('Mật khẩu tạm đã hết hạn'));
  });

  it('đã đăng nhập bằng mật khẩu tạm mà chưa đổi: vẫn đếm hạn', () => {
    expect(lastSeen({ ...temp(2 * HOUR), lastSeenAt: ANH.lastSeenAt }, NOW)).toBe('Mật khẩu tạm còn 2 giờ');
  });

  it('hôm nay, hôm khác theo ngày Việt Nam, đổi đúng lúc 0 giờ', () => {
    expect([lastSeen(ANH, NOW), lastSeen(HAI, NOW)]).toEqual(['18:40 hôm nay', '17:05 11/12']);
    const late = member({ lastSeenAt: '2026-12-25T16:59:00Z' });
    expect(lastSeen(late, at('2026-12-25T16:59:59Z'))).toBe('23:59 hôm nay');
    expect(lastSeen(late, at('2026-12-25T17:00:00Z'))).toBe('23:59 25/12');
    // cùng ngày UTC nhưng đã sang ngày mới ở Việt Nam
    expect(lastSeen(member({ lastSeenAt: '2026-12-25T17:30:00Z' }), at('2026-12-26T16:00:00Z'))).toBe('00:30 hôm nay');
  });

  it('chưa đăng nhập; đang khóa thì hạn mật khẩu tạm không còn ý nghĩa', () => {
    expect(lastSeen({ ...ANH, lastSeenAt: null }, NOW)).toBe('Chưa đăng nhập');
    expect(lastSeen({ ...DUYEN, active: false }, NOW)).toBe('Chưa đăng nhập');
  });
});

describe('clusterText', () => {
  it('trống là mọi cụm; tên theo thứ tự danh sách cụm; cụm không còn thì bỏ qua', () => {
    expect(clusterText(OWNER, [Q1, TD])).toBe('Mọi cụm');
    expect(clusterText(member({ cinemaIds: ['c2', 'c1'] }), [Q1, TD])).toBe('Mây Xanh Quận 1, Mây Xanh Thủ Đức');
    expect(clusterText(member({ cinemaIds: ['x', 'c2'] }), [Q1, TD])).toBe('Mây Xanh Thủ Đức');
  });

  it('mọi cụm được giao đều không còn: không được thành "Mọi cụm" hay ô trống', () => {
    expect(clusterText(member({ cinemaIds: ['x'] }), [Q1, TD])).toBe('—');
  });
});

describe('ghi thay đổi', () => {
  it('chỉ trường khác bản cũ; thứ tự vai trò và cụm không tính', () => {
    const old = member({ roles: ['CASHIER', 'TICKET_CHECKER'], cinemaIds: ['c1', 'c2'] });
    expect(staffPatch(old, { name: old.name, roles: ['TICKET_CHECKER', 'CASHIER'], cinemaIds: ['c2', 'c1'] })).toEqual({});
    expect(staffPatch(old, { ...old, name: 'Anh' })).toEqual({ name: 'Anh' });
    expect(staffPatch(old, { ...old, roles: ['CASHIER'] })).toEqual({ roles: ['CASHIER'] });
    expect(staffPatch(old, { ...old, cinemaIds: [] })).toEqual({ cinemaIds: [] });
    expect(staffPatch(OWNER, { ...OWNER, cinemaIds: ['c1'] })).toEqual({ cinemaIds: ['c1'] });
  });

  it('nhận ra thay đổi đã nằm trên server', () => {
    expect(applied(ANH, { name: 'Ngọc Anh', cinemaIds: ['c1'] })).toBe(true);
    expect(applied(ANH, { cinemaIds: [] })).toBe(false);
    expect([applied(ANH, { active: false }), applied({ ...ANH, active: false }, { active: false })]).toEqual([false, true]);
  });

  it('email so không phân biệt hoa thường và khoảng trắng đầu cuối', () => {
    expect(emailKey('  Duyen.Le@Example.com ')).toBe('duyen.le@example.com');
  });
});

it('chữ tắt lấy hai từ cuối của tên', () => {
  expect(['Trần Quốc Việt', 'Lâm Hà', 'Phạm  Thu Hằng', 'hải', ''].map(avatarOf)).toEqual(['QV', 'LH', 'TH', 'H', '']);
});

it('server từ chối: 403, 404 nói bằng lời, lỗi khác dùng câu của server', () => {
  expect(refusal(new ApiError(403, 'FORBIDDEN', 'Không có quyền'))).toBe('Tài khoản của bạn không có quyền làm việc này.');
  expect(refusal(new ApiError(404, 'NOT_FOUND', 'Không tìm thấy'))).toBe('Không tìm thấy nhân viên này nữa.');
  expect(refusal(new ApiError(409, 'STAFF_LOCKED', 'Tài khoản đang khóa.'))).toBe('Tài khoản đang khóa.');
});
