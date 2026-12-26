import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OrderView } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { saveLookup } from '../../shared/lookup.store';
import { saveOrder } from '../../shared/order.store';
import { TicketImage } from './ticket-image';
import { legacyOrder, paidOrder } from './ticket.fixture';
import { TicketPage } from './ticket.page';

const URL = '/api/v1/booking/orders/o1';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('TicketPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  function setup(stored = true) {
    if (stored) saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const save = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant(), { provide: TicketImage, useValue: { save } }],
    });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const toast = TestBed.inject(ToastService);
    const f: ComponentFixture<TicketPage> = TestBed.createComponent(TicketPage);
    f.componentRef.setInput('id', 'o1');
    const el = f.nativeElement as HTMLElement;
    const settle = async () => {
      await wait(0);
      await f.whenStable();
    };
    const open = async (o: OrderView = paidOrder()) => {
      await settle();
      const r = ctrl.expectOne(URL);
      expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
      r.flush(o);
      await settle();
    };
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    const link = (text: string) => [...el.querySelectorAll('a')].find((a) => a.textContent!.trim() === text);
    const cards = () => el.querySelectorAll('cb-ticket-card');
    return { f, el, ctrl, nav, save, toast, settle, open, button, link, cards };
  }

  it('đang tải thì giữ khung vé', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    expect(el.querySelector('cb-skeleton')).not.toBeNull();
    ctrl.expectOne(URL);
  });

  it('vé đã trả', async () => {
    const { el, open, button, link, cards } = setup();
    await open();
    const text = el.textContent!;
    expect(text).toContain('Đặt vé thành công');
    expect(text).toContain('Đưa mã QR cho nhân viên soát vé ở cửa phòng chiếu.');
    expect(el.querySelector('strong')!.textContent).toBe('Một mã dùng cho cả 2 ghế');
    expect(text).toContain('— cả nhóm vào cùng một lượt quét.');
    expect(text).toContain('Mỗi người vào riêng?');
    expect(button('Tách thành 2 vé')!.type).toBe('button');
    expect(cards()).toHaveLength(1);
    expect(link('Về trang chủ rạp')!.getAttribute('href')).toBe('/?cum=c1');
    expect(link('Tra cứu vé')!.getAttribute('href')).toBe('/tra-cuu');
  });

  it('tách rồi gộp', async () => {
    const { el, open, button, cards, f } = setup();
    await open();
    button('Tách thành 2 vé')!.click();
    await f.whenStable();
    expect(cards()).toHaveLength(2);
    const strip = el.querySelector('[role="region"]')!;
    expect(strip.getAttribute('aria-label')).toBe('Các vé, lướt ngang để xem');
    expect(strip.getAttribute('tabindex')).toBe('0');
    expect(el.textContent).toContain('Mỗi vé một mã QR cho từng ghế — lướt ngang để xem từng vé.');
    expect(el.textContent).toContain('Cả nhóm vào cùng lúc?');
    button('Gộp thành 1 mã')!.click();
    await f.whenStable();
    expect(cards()).toHaveLength(1);
    expect(el.querySelector('[role="region"]')).toBeNull();
  });

  it('một ghế', async () => {
    const { el, open } = setup();
    const o = paidOrder();
    await open({ ...o, seats: [o.seats[0]], tickets: [o.tickets[0]], amount: 95000 });
    expect(el.textContent).toContain('Đưa mã QR cho nhân viên soát vé ở cửa phòng chiếu.');
    expect(el.textContent).not.toContain('Tách thành');
    expect(el.textContent).not.toContain('Một mã dùng cho cả');
  });

  it('Lưu vé', async () => {
    const { open, button, cards, save, f, toast } = setup();
    await open();
    (cards()[0].querySelector('button') as HTMLButtonElement).click();
    await f.whenStable();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ seats: ['F7', 'F8'], code: 'MX-7K3Q9P' }), 've-MX-7K3Q9P.png');

    button('Tách thành 2 vé')!.click();
    await f.whenStable();
    [...cards()[1].querySelectorAll('button')].find((b) => b.textContent!.includes('Lưu vé'))!.click();
    await f.whenStable();
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ seats: ['F8'] }), 've-MX-7K3Q9P-F8.png');

    save.mockRejectedValueOnce(new Error('canvas'));
    [...cards()[0].querySelectorAll('button')].find((b) => b.textContent!.includes('Lưu vé'))!.click();
    await wait(0);
    expect(toast.toasts()).toEqual([expect.objectContaining({ tone: 'danger', message: 'Không lưu được vé. Bạn chụp màn hình vé thay thế nhé.' })]);
  });

  it('đơn chưa trả thì sang xác nhận', async () => {
    const { open, nav } = setup();
    await open(paidOrder({ status: 'PENDING_PAYMENT' }));
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 'xac-nhan'], { replaceUrl: true });
  });

  it('đơn hết hạn thì sang thất bại', async () => {
    const { open, nav } = setup();
    await open(paidOrder({ status: 'EXPIRED' }));
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 'that-bai'], { replaceUrl: true });
  });

  it('không giữ được ghế', async () => {
    const { el, open, cards } = setup();
    await open(paidOrder({ status: 'PAID_NO_SEAT', paidAt: null }));
    expect(el.querySelector('app-no-seat')).not.toBeNull();
    expect(el.textContent).toContain('Xin lỗi, chúng tôi không giữ được ghế cho bạn');
    expect(el.textContent).not.toContain('Màn này làm ở bước');
    expect(cards()).toHaveLength(0);
  });

  it('đã hoàn tiền cũng vào màn không giữ được ghế', async () => {
    const { el, open } = setup();
    await open(paidOrder({ status: 'REFUNDED', paidAt: null, refundedAt: '2026-12-12T12:24:00Z' }));
    expect(el.querySelector('app-no-seat')).not.toBeNull();
    expect(el.textContent).toContain('Xin lỗi, chúng tôi không giữ được ghế cho bạn');
    expect(el.textContent).not.toContain('Màn này làm ở bước');
  });

  it('đơn rạp vừa hủy, đang hoàn tiền: ở lại trang vé, không còn mã QR', async () => {
    const { el, open, cards } = setup();
    await open(paidOrder({ status: 'REFUND_PENDING', qr: null }));
    expect([el.querySelector('app-no-seat h1')?.textContent, cards().length]).toEqual(['Rạp đã hủy đơn vé này', 0]);
  });

  it('không có đơn đã lưu', async () => {
    const { el, ctrl, settle, link } = setup(false);
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
    expect(link('Tra cứu vé')!.getAttribute('href')).toBe('/tra-cuu');
    ctrl.expectNone(URL);
  });

  it('403 thì không mở được', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(URL).flush({ code: 'HOLD_FORBIDDEN', message: 'x', details: {} }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
  });

  it('mất mạng thì Thử lại', async () => {
    const { el, ctrl, settle, button, cards } = setup();
    await settle();
    ctrl.expectOne(URL).error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(el.querySelector('app-offline-state')).not.toBeNull();
    button('Thử lại')!.click();
    await settle();
    ctrl.expectOne(URL).flush(paidOrder());
    await settle();
    expect(cards()).toHaveLength(1);
  });

  it('suất cũ không lộ null', async () => {
    const { el, open, cards } = setup();
    await open(legacyOrder());
    expect(cards()).toHaveLength(1);
    expect(el.textContent).not.toMatch(/null|undefined/);
  });

  it('mở vé từ tra cứu: không cần cb-order, không gọi API', async () => {
    saveLookup(paidOrder());
    const { el, ctrl, settle, cards } = setup(false);
    await settle();
    ctrl.expectNone(URL);
    expect(cards().length).toBe(1);
    expect(el.textContent).toContain('Đặt vé thành công');
  });

  it('tra cứu đơn khác thì không mở được', async () => {
    saveLookup(paidOrder({ id: 'o2' }));
    const { el, ctrl, settle, cards } = setup(false);
    await settle();
    ctrl.expectNone(URL);
    expect(cards().length).toBe(0);
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
  });
});
