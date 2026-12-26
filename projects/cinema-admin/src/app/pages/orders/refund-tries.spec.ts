import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServerClock } from '@cinema/api-client';
import { staffUser } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { counterOrder, detail, NOW, order, refunded } from './orders.fixture';
import { RefundTries } from './refund-tries';

const COUNTER = detail(counterOrder(2));
const at = (seconds: number) => new Date(Date.parse(NOW) + seconds * 1000).toISOString();

describe('RefundTries: đơn bị hủy có phải do mình không', () => {
  const user = signal(staffUser({ name: 'Lâm Hà' }));
  let tries: RefundTries;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    user.set(staffUser({ name: 'Lâm Hà' }));
    TestBed.configureTestingModule({ providers: [RefundTries, { provide: SessionStore, useValue: { user } }] });
    tries = TestBed.inject(RefundTries);
  });
  afterEach(() => vi.useRealTimers());

  it('đúng tên, đúng lý do vừa gửi: của mình', () => {
    tries.add('Khách đổi suất');
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách đổi suất', { at: at(1) }))).toBe(true);
    // đơn online: xét lần hủy, không xét lần cổng hoàn xong
    expect(tries.mine(refunded(detail(order(1)), 'Lâm Hà · Khách đổi suất', { at: at(1) }))).toBe(true);
    expect(tries.mine(refunded(detail(order(1)), 'Lâm Hà · Khách đổi suất', { at: at(1), pending: true }))).toBe(true);
  });

  it.each([
    ['người khác, cùng lý do', 'Minh Tú · Khách đổi suất', 1],
    ['cùng tên, lý do khác', 'Lâm Hà · Khách bận', 1],
    ['cùng tên cùng lý do nhưng hủy trước lúc mình gửi (chung tài khoản)', 'Lâm Hà · Khách đổi suất', -4],
  ])('%s: không phải của mình', (_, note, seconds) => {
    tries.add('Khách đổi suất');
    expect(tries.mine(refunded(COUNTER, note, { at: at(seconds) }))).toBe(false);
  });

  it('chưa gửi lần nào, hoặc đơn chưa hủy: không phải', () => {
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách đổi suất'))).toBe(false);
    tries.add('Khách đổi suất');
    expect(tries.mine(COUNTER)).toBe(false);
  });

  it('gửi nhiều lần vì mất phản hồi: khớp lần nào cũng là của mình', () => {
    tries.add('Khách đổi suất');
    vi.setSystemTime(new Date(at(60)));
    tries.add('Khách bận');
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách đổi suất', { at: at(1) }))).toBe(true);
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách bận', { at: at(1) }))).toBe(false);
  });

  it('đồng hồ máy chạy sai: so theo giờ server; lệch vài giây vẫn nhận', () => {
    // máy chậm 10 phút
    TestBed.inject(ServerClock).observe(new Date(at(600)).toUTCString());
    tries.add('Khách đổi suất');
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách đổi suất', { at: at(598) }))).toBe(true);
    expect(tries.mine(refunded(COUNTER, 'Lâm Hà · Khách đổi suất', { at: at(300) }))).toBe(false);
  });

  it('tài khoản không có tên: server ghi Nhân viên', () => {
    user.set(staffUser({ name: ' ' }));
    tries.add('Khách đổi suất');
    expect(tries.mine(refunded(COUNTER, 'Nhân viên · Khách đổi suất'))).toBe(true);
  });
});
