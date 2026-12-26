import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OrderView } from '@cinema/api-client';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { saveOrder } from '../../shared/order.store';
import { saveHold, loadHold } from '../seats/hold.store';
import { NoSeatComponent, refundedText } from './no-seat';
import { paidOrder } from './ticket.fixture';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SHOWTIME = '/api/v1/core/public/showtimes/s1';

describe('refundedText', () => {
  it('giờ · ngày theo giờ VN', () => {
    expect(refundedText('2026-12-12T12:24:00Z')).toBe('19:24 · 12/12/2026');
  });
});

describe('NoSeatComponent', () => {
  beforeEach(() => localStorage.clear());

  function setup(over: Partial<OrderView>) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant()],
    });
    const ctrl = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(NoSeatComponent);
    f.componentRef.setInput('order', paidOrder({ status: 'REFUNDED', paidAt: null, refundedAt: '2026-12-12T12:24:00Z', ...over }));
    const el = f.nativeElement as HTMLElement;
    const settle = async () => {
      await wait(0);
      await f.whenStable();
    };
    const link = (text: string) => [...el.querySelectorAll('a')].find((a) => a.textContent!.trim() === text);
    return { f, el, ctrl, settle, link };
  }

  const showtime = { id: 's1', movie: { id: 'm1' }, cinemaId: 'c1', startsAt: '2026-12-12T12:30:00Z' };

  it('đã hoàn tiền', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { el, ctrl, settle, link } = setup({});
    await settle();
    ctrl.expectOne(SHOWTIME).flush(showtime);
    await settle();
    const text = el.textContent!;
    expect(text).toContain('Xin lỗi, chúng tôi không giữ được ghế cho bạn');
    expect(text).toContain('Thanh toán của bạn đến sau khi hết thời gian giữ ghế, và ghế F7, F8 đã có người khác mua trước.');
    expect(text).toContain('Chúng tôi đã hoàn tiền tự động');
    expect(text).toContain('190.000\u00a0₫');
    expect(text).toContain('Tiền về tài khoản của bạn theo thời gian xử lý của ngân hàng.');
    expect(text).toContain('MX-7K3Q9P');
    expect(text).toContain('Đã hoàn tiền');
    expect(text).toContain('Hoàn lúc');
    expect(text).toContain('19:24 · 12/12/2026');
    expect(link('Xem suất khác')!.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
    const again = link('Chọn lại ghế suất này')!;
    expect(again.getAttribute('href')).toBe('/suat/s1/chon-ghe');
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T12:00:00Z' });
    expect(loadHold('s1')).not.toBeNull();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    again.click();
    expect(loadHold('s1')).toBeNull();
  });

  it('Chọn lại ghế không xoá lượt giữ khác của suất', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { ctrl, settle, link } = setup({});
    await settle();
    ctrl.expectOne(SHOWTIME).flush(showtime);
    await settle();
    saveHold('s1', { holdId: 'h2', holdToken: 't2', expiresAt: '2026-12-12T12:00:00Z' });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    link('Chọn lại ghế suất này')!.click();
    expect(loadHold('s1')?.holdId).toBe('h2');
  });

  it('đang hoàn tiền', async () => {
    const { el, ctrl, settle } = setup({ status: 'PAID_NO_SEAT', refundedAt: null });
    await settle();
    ctrl.expectOne(SHOWTIME).flush(showtime);
    await settle();
    const text = el.textContent!;
    expect(text).toContain('Chúng tôi đang hoàn tiền tự động');
    expect(text).not.toContain('Chúng tôi đã hoàn tiền tự động');
    expect(text).toContain('Đang hoàn tiền');
    expect(text).not.toContain('Hoàn lúc');
  });

  it.each([
    ['đang hoàn', { status: 'REFUND_PENDING', refundedAt: null }, 'Chúng tôi đang hoàn tiền', 'Đang hoàn tiền', false],
    ['đã hoàn', { status: 'REFUNDED' }, 'Chúng tôi đã hoàn tiền', 'Đã hoàn tiền', true],
  ] as [string, Partial<OrderView>, string, string, boolean][])('đơn rạp hủy: không nói là không giữ được ghế (%s)', async (_, over, line, badge, done) => {
    const { el, ctrl, settle, link } = setup({ paidAt: '2026-12-12T11:01:00Z', ...over });
    await settle();
    ctrl.expectOne(SHOWTIME).flush({ ...showtime, status: 'ON_SALE' });
    await settle();
    const q = (s: string) => el.querySelector(s)?.textContent?.trim();
    expect([q('h1'), q('.fl-p'), q('.ns-refund-line'), q('.cb-badge')]).toEqual(['Rạp đã hủy đơn vé này', 'Ghế F7, F8 không còn dùng được để vào phòng chiếu.', line, badge]);
    expect(el.textContent).toContain('190.000\u00a0₫');
    expect([el.textContent!.includes('không giữ được ghế'), el.textContent!.includes('Hoàn lúc')]).toEqual([false, done]);
    // Suất còn bán cũng không mời chọn lại ghế.
    expect([...el.querySelectorAll('.ns-actions a')].map((a) => a.textContent!.trim())).toEqual(['Xem suất khác']);
    expect(link('Xem suất khác')!.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
  });

  it('phim đã ngừng chiếu: không mời chọn lại ghế, xem suất khác ở trang chủ', async () => {
    const { ctrl, settle, link } = setup({});
    await settle();
    ctrl.expectOne(SHOWTIME).flush({ ...showtime, status: 'CLOSED', movie: { id: 'm1', status: 'STOPPED' } });
    await settle();
    expect(link('Chọn lại ghế suất này')).toBeUndefined();
    expect(link('Xem suất khác')!.getAttribute('href')).toBe('/?cum=c1&ngay=2026-12-12');
  });

  it('suất đã đóng bán: không mời chọn lại ghế, vẫn xem suất khác của phim', async () => {
    const { ctrl, settle, link } = setup({});
    await settle();
    ctrl.expectOne(SHOWTIME).flush({ ...showtime, status: 'CLOSED' });
    await settle();
    expect(link('Chọn lại ghế suất này')).toBeUndefined();
    expect(link('Xem suất khác')!.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
  });

  it('suất đã hủy', async () => {
    const { el, ctrl, settle, link } = setup({});
    await settle();
    ctrl.expectOne(SHOWTIME).flush({ code: 'NOT_FOUND', message: 'x', details: {} }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(link('Chọn lại ghế suất này')).toBeUndefined();
    expect(link('Xem suất khác')!.getAttribute('href')).toBe('/?cum=c1&ngay=2026-12-12');
    expect(el.textContent).toContain('Xin lỗi, chúng tôi không giữ được ghế cho bạn');
  });
});
