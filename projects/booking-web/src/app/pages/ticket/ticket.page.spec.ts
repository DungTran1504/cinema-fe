import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OrderView } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { lastLookup, saveLookup } from '../../shared/lookup.store';
import { saveOrder } from '../../shared/order.store';
import { SaveWay, TicketImage } from './ticket-image';
import { legacyOrder, paidOrder } from './ticket.fixture';
import { TicketPage } from './ticket.page';

const URL = '/api/v1/booking/orders/o1';
const LOOKUP = '/api/v1/booking/tickets/lookup';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('TicketPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  function setup(stored = true) {
    if (stored) saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const file = new File(['x'], 've.png', { type: 'image/png' });
    const picture = (way: SaveWay) => ({ file, way, src: 'data:image/png;base64,AA==', alt: 'Ảnh vé' });
    const image = { make: vi.fn().mockResolvedValue(picture('direct')), download: vi.fn(), share: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant(), { provide: TicketImage, useValue: image }],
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
    const saveCard = async (i: number) => {
      [...cards()[i].querySelectorAll('button')].find((b) => b.textContent!.includes('Lưu vé'))!.click();
      await settle();
    };
    const sheet = () => el.querySelector('.cb-sheet');
    return { f, el, ctrl, nav, image, picture, file, saveCard, sheet, toast, settle, open, button, link, cards };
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

  it('Lưu vé trên máy tính: tải thẳng, không hỏi thêm', async () => {
    const { open, button, image, file, saveCard, sheet, f } = setup();
    await open();
    await saveCard(0);
    expect(image.make).toHaveBeenCalledWith(expect.objectContaining({ seats: ['F7', 'F8'], code: 'MX-7K3Q9P' }), 've-MX-7K3Q9P.png');
    expect(image.download).toHaveBeenCalledExactlyOnceWith(file);
    expect(sheet()).toBeNull();

    button('Tách thành 2 vé')!.click();
    await f.whenStable();
    await saveCard(1);
    expect(image.make).toHaveBeenLastCalledWith(expect.objectContaining({ seats: ['F8'] }), 've-MX-7K3Q9P-F8.png');
  });

  it('không tạo được ảnh thì báo chụp màn hình', async () => {
    const { open, image, saveCard, toast } = setup();
    await open();
    image.make.mockRejectedValueOnce(new Error('canvas'));
    await saveCard(0);
    expect(toast.toasts()).toEqual([expect.objectContaining({ tone: 'danger', message: 'Không lưu được vé. Bạn chụp màn hình vé thay thế nhé.' })]);
  });

  it('Lưu vé trên điện thoại: hiện ảnh để khách tự lưu, đóng được', async () => {
    const { open, el, image, picture, saveCard, sheet, settle } = setup();
    await open();
    image.make.mockResolvedValue(picture('share'));
    await saveCard(0);
    expect(image.download).not.toHaveBeenCalled();
    expect(sheet()!.querySelector('img')!.alt).toBe('Ảnh vé');
    // iPhone trước iOS 18.4 ghim theo khung .fl thay vì theo màn hình.
    expect(sheet()!.closest('.fl')).toBeNull();
    el.querySelector<HTMLButtonElement>('.cb-sheet [aria-label="Đóng"]')!.click();
    await settle();
    expect(sheet()).toBeNull();
  });

  it('đang mở ảnh mà sang vé khác thì ảnh cũ mất', async () => {
    const { open, f, ctrl, image, picture, saveCard, sheet, settle } = setup();
    await open();
    image.make.mockResolvedValue(picture('hold'));
    await saveCard(0);
    expect(sheet()).not.toBeNull();
    saveOrder({ orderId: 'o2', holdId: 'h2', holdToken: 't2', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    f.componentRef.setInput('id', 'o2');
    await settle();
    ctrl.expectOne('/api/v1/booking/orders/o2').flush(paidOrder({ id: 'o2' }));
    await settle();
    expect(sheet()).toBeNull();
  });

  it('chưa tạo xong ảnh đã sang vé khác thì bỏ ảnh đó', async () => {
    const { open, f, ctrl, image, picture, saveCard, sheet, settle } = setup();
    await open();
    let done!: (p: ReturnType<typeof picture>) => void;
    image.make.mockReturnValue(new Promise((r) => (done = r)));
    await saveCard(0);
    saveOrder({ orderId: 'o2', holdId: 'h2', holdToken: 't2', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    f.componentRef.setInput('id', 'o2');
    await settle();
    ctrl.expectOne('/api/v1/booking/orders/o2').flush(paidOrder({ id: 'o2' }));
    await settle();
    done(picture('share'));
    await settle();
    expect(sheet()).toBeNull();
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

  it('mở vé từ tra cứu: không cần cb-order, hiện ngay bản đã lưu', async () => {
    saveLookup(paidOrder());
    const { el, ctrl, settle, cards } = setup(false);
    await settle();
    ctrl.expectNone(URL);
    expect(cards().length).toBe(1);
    expect(el.textContent).toContain('Đặt vé thành công');
  });

  describe('vé mở từ tra cứu thì tra lại một lần', () => {
    const start = async (over: Partial<OrderView> = {}) => {
      saveLookup(paidOrder(over));
      const t = setup(false);
      await t.settle();
      return t;
    };
    const cancelled = paidOrder({ status: 'REFUND_PENDING', qr: null });

    it('rạp đã hủy đơn: hết mã QR, hiện màn rạp đã hủy; bản lưu theo bản mới', async () => {
      const { el, ctrl, settle, cards } = await start();
      const r = ctrl.expectOne(LOOKUP);
      expect([r.request.method, r.request.body, r.request.urlWithParams]).toEqual(['POST', { code: 'MX-7K3Q9P', phone: '0912345678' }, LOOKUP]);
      expect(cards().length).toBe(1);
      r.flush(cancelled);
      await settle();
      expect([el.querySelector('app-no-seat h1')?.textContent, cards().length, lastLookup()?.status]).toEqual(['Rạp đã hủy đơn vé này', 0, 'REFUND_PENDING']);
      ctrl.expectNone(LOOKUP);
    });

    it('rạp hủy đơn lúc khách đang mở ảnh: ảnh vé mất theo', async () => {
      const { ctrl, image, picture, saveCard, sheet, settle } = await start();
      image.make.mockResolvedValue(picture('share'));
      await saveCard(0);
      expect(sheet()).not.toBeNull();
      ctrl.expectOne(LOOKUP).flush(cancelled);
      await settle();
      expect(sheet()).toBeNull();
    });

    it('rạp hủy đơn lúc máy đang tạo ảnh: không tải vé đã hủy', async () => {
      const { ctrl, image, picture, saveCard, settle } = await start();
      let done!: (p: ReturnType<typeof picture>) => void;
      image.make.mockReturnValue(new Promise((r) => (done = r)));
      await saveCard(0);
      ctrl.expectOne(LOOKUP).flush(cancelled);
      await settle();
      done(picture('direct'));
      await settle();
      expect(image.download).not.toHaveBeenCalled();
    });

    it('đơn đang hoàn tiền nay đã hoàn: đổi chữ tại chỗ, không tải lại suất', async () => {
      const { el, ctrl, settle } = await start({ status: 'REFUND_PENDING', qr: null });
      expect(el.textContent).not.toContain('Đã hoàn');
      ctrl.expectOne((r) => r.url.endsWith('/public/showtimes/s1'));
      ctrl.expectOne(LOOKUP).flush(paidOrder({ status: 'REFUNDED', qr: null, refundedAt: '2026-12-12T12:24:00Z' }));
      await settle();
      expect(el.textContent).toContain('Đã hoàn');
      ctrl.verify();
    });

    it('đơn vẫn còn: thay bản mới mà giữ chế độ tách vé', async () => {
      const { ctrl, settle, button, cards, el } = await start();
      button('Tách thành 2 vé')!.click();
      await settle();
      ctrl.expectOne(LOOKUP).flush(paidOrder({ cinemaId: 'c9' }));
      await settle();
      expect([cards().length, el.querySelector('.tk-actions a')!.getAttribute('href')]).toEqual([2, '/?cum=c9']);
      ctrl.verify();
    });

    it.each<[string, (r: TestRequest) => void]>([
      ['mất mạng', (r) => r.error(new ProgressEvent('error'))],
      ['tra cứu quá nhiều', (r) => r.flush({ code: 'RATE_LIMITED', message: 'Bạn tra cứu quá nhiều lần', details: {} }, { status: 429, statusText: 'x' })],
      ['máy chủ lỗi', (r) => r.flush('', { status: 502, statusText: 'x' })],
      ['không tìm thấy', (r) => r.flush({ code: 'NOT_FOUND', message: 'x', details: {} }, { status: 404, statusText: 'x' })],
    ])('%s: giữ bản đã lưu, không báo lỗi, không gọi lại', async (_name, reply) => {
      const { ctrl, settle, cards, toast, el } = await start();
      reply(ctrl.expectOne(LOOKUP));
      await settle();
      expect([cards().length, toast.toasts(), el.querySelector('[role="alert"]'), lastLookup()?.status]).toEqual([1, [], null, 'PAID']);
      ctrl.verify();
    });

    it('về muộn khi khách đã tra cứu đơn khác thì bỏ', async () => {
      const { ctrl, settle } = await start();
      saveLookup(paidOrder({ id: 'o2' }));
      ctrl.expectOne(LOOKUP).flush(cancelled);
      await settle();
      expect(lastLookup()?.id).toBe('o2');
    });

    it('bản lưu không có số điện thoại thì thôi', async () => {
      const { ctrl, cards } = await start({ phone: undefined });
      expect(cards().length).toBe(1);
      ctrl.expectNone(LOOKUP);
    });

    it('trình duyệt đã đặt vé thì hỏi đơn bằng chìa đã lưu, không tra cứu', async () => {
      saveLookup(paidOrder());
      const { ctrl, open } = setup();
      await open();
      ctrl.verify();
    });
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
