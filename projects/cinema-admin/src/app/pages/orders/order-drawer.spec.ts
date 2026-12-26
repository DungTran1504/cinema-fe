import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrderDetail, OrderView, ServerClock, StaffRole } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { RapStore } from '../../core/rap.store';
import { CINEMAS, staffUser, TENANT } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { PrintService } from '../../shared/print.service';
import { OrderDrawerComponent } from './order-drawer';
import { counterOrder, detail, event, NO_SEAT, NOW, order, ORDERS_URL, refunded, uid, vnTime } from './orders.fixture';

const EVERY = 30_000;
const NOTE = 'Lâm Hà · Khách đổi suất';
const UNSURE = 'Chưa rõ đã hủy chưa. Bạn đừng trả tiền cho khách tới khi đơn hiện Đã hoàn tiền.';
const TAKEN = 'Đơn này đã được hủy từ trước, xem người hủy ở Lịch sử trạng thái. Bạn đừng trả tiền cho khách lần nữa.';
const PAY_CASH = 'Đã hủy đơn. Bây giờ bạn trả khách 190.000\u00a0₫ tiền mặt.';
const ONLINE = detail(order(1, { paymentId: 'PAY-20261212-48213' }));
const CASH = detail(counterOrder(2, { createdAt: vnTime('19:13') }, ['G9', 'G10']));
const CARD = detail(counterOrder(2, { paymentMethod: 'CARD' }, ['G9', 'G10']));
const PLACES = [
  { ...CINEMAS[0], address: '1 Lê Lợi, Quận 1' },
  { ...CINEMAS[1], address: '2 Võ Văn Ngân, Thủ Đức' },
];

@Component({
  imports: [OrderDrawerComponent],
  template: `
    <button id="row" type="button">Dòng</button>
    @if (id(); as x) {
      <app-order-drawer [orderId]="x" (changed)="log.push('changed')" (dismiss)="id.set('')" />
    }
  `,
})
class Host {
  readonly id = signal('');
  readonly log: string[] = [];
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code: string, details: object = {}) => r.flush({ code, message: 'Lời của server', details }, { status, statusText: 'x' });
const used = (d: OrderDetail, ...labels: string[]): OrderDetail => ({ ...d, order: { ...d.order, tickets: d.order.tickets.map((t) => (labels.includes(t.seatLabel) ? { ...t, status: 'USED' } : t)) } });
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

async function setup(roles: StaffRole[] = ['TENANT_OWNER']) {
  const user = signal(staffUser({ name: 'Lâm Hà', roles }));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SessionStore, useValue: { user, state: signal('in'), owner: computed(() => user().roles.includes('TENANT_OWNER')) } },
      { provide: RapStore, useValue: { tenant: signal(TENANT), cinemas: signal(PLACES), cinema: signal(PLACES[0]) } },
    ],
  });
  const print = vi.spyOn(PrintService.prototype, 'print').mockResolvedValue();
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  /** Lời gọi đọc đơn còn chờ. */
  const gets = () => ctrl.match((r) => r.method === 'GET' && r.url.startsWith(`${ORDERS_URL}/`)).filter((r) => !r.cancelled);
  const get = () => {
    const list = gets();
    expect(list.map((r) => r.request.url)).toHaveLength(1);
    return list[0];
  };
  const reply = async (d: OrderDetail) => {
    // mỗi lần đọc là một đối tượng mới, như thật
    get().flush(structuredClone(d));
    await settle();
  };
  const post = () => ctrl.expectOne((r) => r.method === 'POST' && r.url.endsWith('/refund'));
  const open = async (d: OrderDetail) => {
    $('#row')!.focus();
    host.id.set(d.order.id);
    await settle();
    await reply(d);
  };
  /** Tới nhịp hỏi kế tiếp. Lời gọi hủy chỉ chờ 20 giây nên lúc đang gửi thì đi nửa nhịp. */
  const beat = async (d?: OrderDetail, ms = EVERY) => {
    vi.advanceTimersByTime(ms);
    await settle();
    if (d) await reply(d);
  };
  const foot = (label: string) => $$<HTMLButtonElement>('.cb-drawer__foot button').find((b) => text(b) === label);
  const button = (label: string) => $$<HTMLButtonElement>('.cb-dialog button').find((b) => text(b) === label);
  const press = async (b: HTMLButtonElement | undefined) => {
    expect(b?.disabled).toBe(false);
    b!.focus();
    b!.click();
    await settle();
  };
  const box = () => $<HTMLTextAreaElement>('.cb-dialog textarea');
  const type = async (value: string) => {
    box()!.value = value;
    box()!.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  /** Mở hộp hủy, gõ lý do, bấm hủy. */
  const send = async (reason = 'Khách đổi suất') => {
    if (!box()) await press(foot('Hủy và hoàn tiền'));
    await type(reason);
    await press(button('Hủy và hoàn tiền'));
    return post();
  };
  const esc = async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
  };
  const section = (label: string) => $(`section[aria-label="${label}"]`)!;
  const dl = (label: string) => [...section(label).querySelectorAll('dt')].map((dt) => [text(dt), text(dt.nextElementSibling)]);
  const badges = () => $$('.od-badges .cb-badge').map(text);
  const steps = () => $$('.ad-steps li').map((li) => [text(li.querySelector('b')), text(li.querySelector('.ad-cap'))]);
  /** Dải báo trong ngăn kéo: [chữ, màu]. */
  const notice = () => {
    const b = $('.cb-drawer .od-notice');
    return b && [text(b), b.className.match(/ad-banner--(\w+)/)?.[1] ?? 'warning'];
  };
  const toasts = () => TestBed.inject(ToastService).toasts();
  await settle();
  return { host, ctrl, print, root, settle, $, $$, get, gets, reply, post, open, beat, foot, button, press, box, type, send, esc, section, dl, badges, steps, notice, toasts };
}

describe('OrderDrawerComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'onLine');
    document.body.replaceChildren();
  });

  describe('nội dung', () => {
    it('đơn online đủ mục như bản thiết kế', async () => {
      const t = await setup();
      await t.open(ONLINE);
      expect([text(t.$('.cb-drawer__title')), text(t.$('.cb-drawer__sub')), t.badges()]).toEqual(['Đơn MX7K3Q01', 'Online · tạo lúc 19:04, T7 12/12/2026', ['Đã thanh toán', 'Online']]);
      expect(t.$$('.cb-drawer__body h3').map(text)).toEqual(['Khách', 'Suất và vé', 'Thanh toán', 'Lịch sử trạng thái']);
      expect(t.dl('Khách')).toEqual([['Họ tên', 'Nguyễn Minh Anh'], ['Số điện thoại', '0912 345 678'], ['Email', 'minhanh@example.com']]);
      expect([...t.section('Vé').querySelectorAll(':scope > span')].map(text)).toEqual(['Hành Tinh Cuối Cùng · T13', '19:30 · T7 12/12 · Phòng 3 · 2D Phụ đề']);
      expect([...t.section('Vé').querySelectorAll('li')].map((li) => [...li.children].map(text))).toEqual([
        ['F7', 'VIP · 95.000\u00a0₫', 'Chưa soát'], ['F8', 'VIP · 95.000\u00a0₫', 'Chưa soát'],
      ]);
      expect(t.dl('Thanh toán')).toEqual([['Số tiền', '190.000\u00a0₫'], ['Cổng', 'Cổng thanh toán thử nghiệm'], ['Mã giao dịch', 'PAY-20261212-48213']]);
      expect(t.steps()).toEqual([['Tạo đơn, giữ ghế F7, F8', '19:04:11 · Tạo đơn, chờ thanh toán'], ['Đã thanh toán, phát vé', '19:05:41 · Đã thanh toán']]);
      expect(t.$$('.ad-steps__dot').map((d) => d.className)).toEqual(['ad-steps__dot', 'ad-steps__dot is-ok']);
      expect([t.$$('.cb-drawer__foot button').map(text), t.notice(), t.host.log]).toEqual([['Hủy và hoàn tiền', 'In vé'], null, []]);
    });

    it.each([
      ['Tiền mặt', CASH],
      ['Thẻ tại quầy', CARD],
    ])('đơn quầy %s: không có cổng, mã giao dịch, tên khách', async (how, d) => {
      const t = await setup();
      await t.open({ ...d, order: { ...d.order, paymentId: 'pay-quay' } });
      expect([text(t.$('.cb-drawer__sub'))?.split(' · ')[0], t.badges()]).toEqual(['Tại quầy', ['Đã thanh toán', 'Tại quầy']]);
      expect([text(t.section('Khách')), t.dl('Thanh toán')]).toEqual(['KháchKhách tại quầy', [['Số tiền', '190.000\u00a0₫'], ['Hình thức', how]]]);
      expect(t.steps()).toEqual([['Thu tiền tại quầy, phát vé', '19:05:41 · Đã thanh toán']]);
    });

    it('đơn hết hạn: không có nút, ghế không có nhãn soát', async () => {
      const t = await setup();
      const o = order(4, { status: 'EXPIRED', paidAt: null, tickets: [], email: null }, ['L4*']);
      await t.open({ order: o, events: [event('PENDING_PAYMENT', '19:04:11'), event('EXPIRED', '19:14:12', 'Hết hạn thanh toán')] });
      expect([t.badges()[0], t.$('.cb-drawer__foot'), t.$('.cb-drawer__body button')]).toEqual(['Hết hạn', null, null]);
      expect([...t.section('Vé').querySelectorAll('li')].map(text)).toEqual(['L4Đôi · 95.000\u00a0₫']);
      expect([t.dl('Khách').map(([k]) => k), t.dl('Thanh toán').map(([k]) => k)]).toEqual([['Họ tên', 'Số điện thoại'], ['Số tiền', 'Cổng']]);
      expect(t.steps()).toEqual([['Tạo đơn, giữ ghế L4', '19:04:11'], ['Hết hạn thanh toán, nhả ghế', '19:14:12 · Hết hạn thanh toán']]);
    });

    it('vé đã soát, vé đã hủy có nhãn riêng; đơn không giữ được ghế không có nút', async () => {
      const t = await setup();
      await t.open(used(ONLINE, 'F8'));
      const tickets = () => [...t.section('Vé').querySelectorAll('.cb-badge')].map(text);
      expect(tickets()).toEqual(['Chưa soát', 'Đã soát']);
      await t.beat(refunded(ONLINE, NOTE));
      expect(tickets()).toEqual(['Đã hủy', 'Đã hủy']);
      t.host.id.set('');
      await t.settle();
      await t.open({ order: NO_SEAT, events: [event('PAID_NO_SEAT', '19:07:00'), event('REFUNDED', '19:07:02', 'Đã hoàn tiền tự động')] });
      expect([t.badges()[0], t.$('.cb-drawer__foot'), t.notice()]).toEqual(['Không giữ được ghế (đã hoàn)', null, null]);
    });

    it('đơn ở cụm khác cụm đang xem: ghi tên cụm; suất năm khác: ghi năm', async () => {
      const t = await setup();
      await t.open(detail(order(1, { cinemaId: 'c2', showtime: { cinemaName: 'Mây Xanh Thủ Đức', startsAt: vnTime('00:15', '2027-01-01') } })));
      expect(text(t.section('Vé').querySelectorAll(':scope > span')[1])).toBe('00:15 · T6 01/01/2027 · Phòng 3 · 2D Phụ đề · Mây Xanh Thủ Đức');
    });

    it('suất cũ không có phân loại, định dạng: không để dấu chấm thừa', async () => {
      const t = await setup();
      await t.open(detail(order(1, { showtime: { ageRating: null, format: null, language: null } })));
      expect([...t.section('Vé').querySelectorAll(':scope > span')].map(text)).toEqual(['Hành Tinh Cuối Cùng', '19:30 · T7 12/12 · Phòng 3']);
    });

    it('đang tải có khung xương, focus đã nằm trong ngăn kéo; Esc đóng và trả focus', async () => {
      const t = await setup();
      t.$('#row')!.focus();
      t.host.id.set(uid(1));
      await t.settle();
      expect([t.$$('.cb-drawer cb-skeleton').length > 0, t.$('.cb-drawer')!.contains(document.activeElement)]).toEqual([true, true]);
      await t.esc();
      expect([t.$('.cb-drawer'), document.activeElement === t.$('#row')]).toEqual([null, true]);
    });

    it.each([
      [404, 'NOT_FOUND', 'Không tìm thấy đơn này'],
      [400, 'VALIDATION_FAILED', 'Không tìm thấy đơn này'],
      [403, 'FORBIDDEN', 'Bạn không có quyền xem trang này'],
      [503, 'X', 'Không tải được dữ liệu'],
    ])('lỗi %i báo trong ngăn kéo', async (status, code, title) => {
      const t = await setup();
      t.host.id.set(uid(1));
      await t.settle();
      refuse(t.get(), status, code);
      await t.settle();
      expect([text(t.$('.cb-drawer .cb-state__title')), t.$('.cb-drawer__foot')]).toEqual([title, null]);
      const retry = t.$$<HTMLButtonElement>('.cb-drawer button').find((b) => text(b) === 'Thử lại');
      expect(!!retry).toBe(status === 503);
      if (!retry) return;
      await t.press(retry);
      await t.reply(ONLINE);
      expect(text(t.$('.cb-drawer__title'))).toBe('Đơn MX7K3Q01');
    });

    it('mất mạng: giữ đơn cũ, ghi giờ của bản đó, khóa nút hủy; vẫn in được', async () => {
      const t = await setup();
      await t.open(ONLINE);
      setOnLine(false);
      await t.settle();
      lost(t.get());
      await t.settle();
      expect(text(t.$('.od-stale'))).toBe('Mất kết nối. Đơn bên dưới là bản lúc 19:14.');
      expect([t.foot('Hủy và hoàn tiền')!.disabled, t.foot('In vé')!.disabled]).toEqual([true, false]);
      setOnLine(true);
      await t.settle();
      await t.reply(ONLINE);
      expect([t.$('.od-stale'), t.foot('Hủy và hoàn tiền')!.disabled]).toEqual([null, false]);
    });
  });

  describe('In vé', () => {
    it('mỗi vé một tờ, tên rạp và địa chỉ theo cụm của đơn chứ không theo cụm đang xem; bỏ vé đã hủy', async () => {
      const t = await setup(['CASHIER']);
      const o: OrderView = order(1, { cinemaId: 'c2', showtime: { cinemaName: 'Mây Xanh Thủ Đức' } }, ['F7', 'F8', 'F9']);
      o.tickets = o.tickets.map((x, i) => ({ ...x, code: `MX7K3Q01-${i + 1}`, qr: `T.${i + 1}`, status: ['VALID', 'VOID', 'USED'][i] }));
      await t.open(detail(o));
      await t.press(t.foot('In vé'));
      expect(t.print).toHaveBeenCalledTimes(1);
      const slips = t.print.mock.calls[0][0];
      expect(slips.map((s) => [s.code, s.qrValue, s.cinema, s.cluster, s.address, s.printedAt])).toEqual([
        ['MX7K3Q01-1', 'T.1', 'Rạp Mây Xanh', 'Mây Xanh Thủ Đức', '2 Võ Văn Ngân, Thủ Đức', '19:14'],
        ['MX7K3Q01-3', 'T.3', 'Rạp Mây Xanh', 'Mây Xanh Thủ Đức', '2 Võ Văn Ngân, Thủ Đức', '19:14'],
      ]);
      expect(t.toasts().map((x) => x.message)).toEqual(['Đã gửi 2 vé tới máy in']);
    });

    it('bấm đúp, bấm lúc đang in: một lần in; in lỗi thì báo', async () => {
      const t = await setup();
      await t.open(ONLINE);
      let fail!: (e: Error) => void;
      t.print.mockImplementation(() => new Promise<void>((_, no) => (fail = no)));
      t.foot('In vé')!.click();
      t.foot('In vé')!.click();
      t.foot('In vé')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      await t.settle();
      expect(t.print).toHaveBeenCalledTimes(1);
      fail(new Error('bị chặn'));
      await t.settle();
      expect(t.toasts().map((x) => [x.tone, x.message])).toEqual([['danger', 'Chưa in được vé. Bạn bấm In vé lại nhé.']]);
      t.foot('In vé')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      expect(t.print).toHaveBeenCalledTimes(1);
      await t.press(t.foot('In vé'));
      expect(t.print).toHaveBeenCalledTimes(2);
    });
  });

  describe('nút Hủy và hoàn tiền', () => {
    it('thu ngân không có nút hủy, chỉ có In vé', async () => {
      const t = await setup(['CASHIER']);
      await t.open(CASH);
      expect(t.$$('.cb-drawer__foot button').map(text)).toEqual(['In vé']);
    });

    it('có vé đã soát: khóa, ghi rõ vé nào, kể cả với chủ rạp', async () => {
      const t = await setup();
      await t.open(used(ONLINE, 'F8', 'F7'));
      expect([t.foot('Hủy và hoàn tiền')!.disabled, text(t.$('.od-block')), t.foot('In vé')!.disabled]).toEqual([true, 'Vé F7, F8 đã soát nên không hủy đơn được.', false]);
    });

    it('quản lý: tới giờ chiếu thì tự khóa dù ngăn kéo vẫn mở', async () => {
      const t = await setup(['CINEMA_MANAGER']);
      const d = detail(order(1, { showtime: { startsAt: vnTime('19:14:20'.slice(0, 5)) } }));
      d.order.showtime.startsAt = new Date(Date.parse(NOW) + 20_000).toISOString();
      await t.open(d);
      expect([t.foot('Hủy và hoàn tiền')!.disabled, t.$('.od-block')]).toEqual([false, null]);
      vi.advanceTimersByTime(19_000);
      await t.settle();
      expect(t.foot('Hủy và hoàn tiền')!.disabled).toBe(false);
      vi.advanceTimersByTime(1000);
      await t.settle();
      expect([t.foot('Hủy và hoàn tiền')!.disabled, text(t.$('.od-block'))]).toEqual([true, 'Suất đã chiếu. Chỉ chủ rạp hủy được đơn này.']);
    });

    it('giờ chiếu tính theo giờ server, không theo đồng hồ máy', async () => {
      const t = await setup(['CINEMA_MANAGER']);
      // máy chậm một giờ: suất 19:30 thật ra đã chiếu
      TestBed.inject(ServerClock).observe(new Date(Date.parse(NOW) + 3_600_000).toUTCString());
      await t.open(ONLINE);
      expect(t.foot('Hủy và hoàn tiền')!.disabled).toBe(true);
    });

    it('chủ rạp hủy được cả khi suất đã chiếu', async () => {
      const t = await setup();
      vi.setSystemTime(new Date(vnTime('22:00')));
      await t.open(ONLINE);
      expect([t.foot('Hủy và hoàn tiền')!.disabled, t.$('.od-block')]).toEqual([false, null]);
    });

    it('đang mở hộp hủy mà vé vừa được soát: báo và khóa, giữ chữ và focus', async () => {
      const t = await setup();
      await t.open(ONLINE);
      await t.press(t.foot('Hủy và hoàn tiền'));
      await t.type('Khách đổi');
      const typing = t.box()!;
      typing.focus();
      await t.beat(ONLINE);
      expect([t.box() === typing, typing.value, document.activeElement === typing, t.button('Hủy và hoàn tiền')!.disabled]).toEqual([true, 'Khách đổi', true, false]);
      await t.beat(used(ONLINE, 'F7'));
      expect([t.box() === typing, typing.value, document.activeElement === typing]).toEqual([true, 'Khách đổi', true]);
      expect([text(t.$('.cb-dialog [role="alert"]')), t.button('Hủy và hoàn tiền')!.disabled]).toEqual(['Vé F7 đã soát nên không hủy đơn được.', true]);
    });

    it('server báo vé vừa soát: đọc lại đơn, nút ở ngăn kéo cũng khóa', async () => {
      const t = await setup();
      await t.open(ONLINE);
      refuse(await t.send(), 409, 'TICKET_USED', { seatLabels: ['F7'] });
      await t.settle();
      await t.reply(used(ONLINE, 'F7'));
      await t.press(t.button('Để sau'));
      expect([t.$('.cb-dialog'), t.foot('Hủy và hoàn tiền')!.disabled, text(t.$('.od-block'))]).toEqual([null, true, 'Vé F7 đã soát nên không hủy đơn được.']);
    });
  });

  describe('hủy đơn online', () => {
    it.each([
      ['hoàn xong', false, 'success', 'Đã hủy đơn MX7K3Q01 và hoàn tiền', 'Đã hoàn tiền'],
      ['cổng chưa phản hồi', true, 'warning', 'Đã hủy đơn MX7K3Q01. Cổng thanh toán chưa phản hồi, hệ thống tự hoàn tiền sau.', 'Đang hoàn tiền'],
    ])('%s: thông báo, đóng hộp, đổi trạng thái ngay, báo trang tải lại, focus còn trong ngăn kéo', async (_, pending, tone, message, badge) => {
      const t = await setup();
      await t.open(ONLINE);
      (await t.send()).flush(refunded(ONLINE, NOTE, { pending }));
      await t.settle();
      expect(t.toasts().map((x) => [x.tone, x.message])).toEqual([[tone, message]]);
      expect([t.$('.cb-dialog'), t.badges()[0], t.$('.cb-drawer__foot'), t.notice(), t.host.log]).toEqual([null, badge, null, null, ['changed']]);
      expect(t.$('.cb-drawer')!.contains(document.activeElement)).toBe(true);
      expect(t.steps().at(pending ? -1 : -2)).toEqual(['Hủy vé, đang hoàn tiền', `19:14:00 · ${NOTE}`]);
    });

    it('cổng hoàn xong lúc ngăn kéo đang mở: tự đổi, báo trang tải lại, không báo gì thêm', async () => {
      const t = await setup();
      await t.open(refunded(ONLINE, NOTE, { pending: true }));
      expect([t.badges()[0], t.host.log]).toEqual(['Đang hoàn tiền', []]);
      await t.beat(refunded(ONLINE, NOTE));
      expect([t.badges()[0], t.host.log, t.toasts(), t.notice()]).toEqual(['Đã hoàn tiền', ['changed'], [], null]);
    });

    it('mình vừa hủy, cổng hoàn xong sau đó: chỉ thông báo một lần', async () => {
      const t = await setup();
      await t.open(ONLINE);
      (await t.send()).flush(refunded(ONLINE, NOTE, { pending: true }));
      await t.settle();
      await t.beat(refunded(ONLINE, NOTE));
      expect([t.badges()[0], t.toasts().length, t.host.log]).toEqual(['Đã hoàn tiền', 1, ['changed', 'changed']]);
    });

    it('lượt đọc cũ về muộn không kéo đơn vừa hủy lại thành Đã thanh toán', async () => {
      const t = await setup();
      await t.open(ONLINE);
      await t.beat(undefined, EVERY / 2);
      const r = await t.send();
      await t.beat(undefined, EVERY / 2);
      const old = t.get();
      r.flush(refunded(ONLINE, NOTE));
      await t.settle();
      old.flush(ONLINE);
      await t.settle();
      expect([t.badges()[0], t.$('.cb-drawer__foot'), t.host.log]).toEqual(['Đã hoàn tiền', null, ['changed']]);
    });
  });

  describe('hủy đơn quầy: khi nào dặn trả tiền', () => {
    it.each([
      ['tiền mặt', CASH, PAY_CASH],
      ['thẻ', CARD, 'Đã hủy đơn. Bây giờ bạn trả khách 190.000\u00a0₫ trên máy thẻ.'],
    ])('%s: chỉ dặn sau khi server xác nhận, giữ tới khi đóng ngăn kéo', async (_, d, want) => {
      const t = await setup();
      await t.open(d);
      const r = await t.send();
      expect(text(t.$('.cb-drawer'))).not.toContain('Bây giờ bạn trả');
      r.flush(refunded(d, NOTE));
      await t.settle();
      expect([t.notice(), t.$('.cb-dialog'), t.toasts(), t.host.log]).toEqual([[want, 'success'], null, [], ['changed']]);
      expect(document.activeElement).toBe(t.$('.od-notice'));
      for (let i = 0; i < 3; i++) await t.beat(refunded(d, NOTE));
      expect(t.notice()).toEqual([want, 'success']);
      // mất quyền, mất mạng cũng không làm mất lời dặn
      await t.beat();
      refuse(t.get(), 403, 'FORBIDDEN');
      await t.settle();
      expect(t.notice()).toEqual([want, 'success']);
    });

    it('mở lại đơn đã hủy trước đó: không dặn trả tiền lần nữa', async () => {
      const t = await setup();
      await t.open(CASH);
      (await t.send()).flush(refunded(CASH, NOTE));
      await t.settle();
      await t.esc();
      expect(t.$('.cb-drawer')).toBeNull();
      await t.open(refunded(CASH, NOTE));
      expect([t.badges()[0], t.notice(), text(t.$('.cb-drawer')).includes('trả khách')]).toEqual(['Đã hoàn tiền', null, false]);
    });

    it('chưa rõ rồi đóng, mở lại thấy người khác đã hủy: nói rõ ai trả tiền, để không trả hai lần', async () => {
      const t = await setup();
      await t.open(CASH);
      const payer = () => text(t.$('.od-payer'));
      expect(payer()).toBe('');
      lost(await t.send());
      await t.settle();
      for (let i = 0; i < 2; i++) {
        lost(t.get());
        await t.settle();
      }
      expect(text(t.$('.cb-dialog'))).toContain(UNSURE);
      await t.esc();
      await t.esc();
      await t.open(refunded(CASH, 'Minh Tú · Khách đổi suất', { at: vnTime('19:14') }));
      const said = 'Minh Tú hủy đơn này lúc 19:14 và là người trả tiền cho khách. Nếu không phải bạn thì đừng trả thêm.';
      expect([t.notice(), payer()]).toEqual([null, said]);
      expect(t.$('.od-payer')!.compareDocumentPosition(t.$('.od-badges')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('dòng ai trả tiền chỉ có ở đơn quầy đã hủy, và nhường chỗ cho lời dặn vừa hiện', async () => {
      const t = await setup();
      await t.open(CASH);
      (await t.send()).flush(refunded(CASH, NOTE));
      await t.settle();
      expect([t.notice()?.[0], t.$('.od-payer')]).toEqual([PAY_CASH, null]);
      await t.esc();
      await t.open(refunded(ONLINE, NOTE));
      expect(t.$('.od-payer')).toBeNull();
    });

    it.each([
      ['quản lý khác', 'Minh Tú · Khách đổi suất', NOW],
      ['cùng tên nhưng lý do khác', 'Lâm Hà · Trùng đơn', NOW],
      ['cùng tài khoản, cùng lý do, từ trước lúc bấm', NOTE, new Date(Date.parse(NOW) - 60_000).toISOString()],
    ])('hai người cùng hủy, đơn đã bị %s hủy trước: 200 mà không dặn trả tiền', async (_, note, at) => {
      const t = await setup();
      await t.open(CASH);
      (await t.send()).flush(refunded(CASH, note, { at }));
      await t.settle();
      expect([t.notice(), t.$('.cb-dialog'), t.host.log]).toEqual([[TAKEN, 'warning'], null, ['changed']]);
      expect(text(t.$('.cb-drawer'))).not.toContain('Bây giờ bạn trả');
    });

    it('người khác hủy lúc mình đang gõ lý do: đóng hộp, dặn đừng trả', async () => {
      const t = await setup();
      await t.open(CASH);
      await t.press(t.foot('Hủy và hoàn tiền'));
      await t.type('Khách đổi suất');
      await t.beat(refunded(CASH, 'Minh Tú · Khách đổi suất'));
      expect([t.$('.cb-dialog'), t.notice(), t.host.log]).toEqual([null, [TAKEN, 'warning'], ['changed']]);
      expect(t.$('.cb-drawer')!.contains(document.activeElement)).toBe(true);
    });

    it('mất phản hồi, đọc lại thấy chính mình đã hủy: dặn trả tiền', async () => {
      const t = await setup();
      await t.open(CASH);
      lost(await t.send());
      await t.settle();
      await t.reply(refunded(CASH, NOTE));
      expect(t.notice()).toEqual([PAY_CASH, 'success']);
    });

    it('mất phản hồi, đọc lại thấy người khác đã hủy: dặn đừng trả', async () => {
      const t = await setup();
      await t.open(CASH);
      lost(await t.send());
      await t.settle();
      await t.reply(refunded(CASH, 'Minh Tú · Trùng đơn'));
      expect(t.notice()).toEqual([TAKEN, 'warning']);
    });

    it('chưa rõ đã hủy chưa: lời dặn đừng trả còn trong ngăn kéo sau khi đóng hộp; đọc lại được thì mới dặn trả', async () => {
      const t = await setup();
      await t.open(CASH);
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      // đọc lại ngay lần nữa mà vẫn mất
      lost(t.get());
      await t.settle();
      expect([text(t.$('.cb-dialog [role="alert"]')), t.notice()]).toEqual([UNSURE, null]);
      await t.press(t.button('Để sau'));
      expect(t.notice()).toEqual([UNSURE, 'danger']);
      await t.beat(refunded(CASH, NOTE));
      expect(t.notice()).toEqual([PAY_CASH, 'success']);
    });

    it('chưa rõ, đọc lại được thì đơn vẫn đã thanh toán: thôi câu chưa rõ, không dặn trả', async () => {
      const t = await setup();
      await t.open(CASH);
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      await t.reply(CASH);
      expect(text(t.$('.cb-dialog [role="alert"]'))).toBe('Mất kết nối mạng nên chưa hủy được. Bạn bấm lại nhé.');
      await t.press(t.button('Để sau'));
      expect([t.notice(), t.badges()[0]]).toEqual([null, 'Đã thanh toán']);
    });

    it('chưa rõ: lượt đọc bắt đầu từ trước lúc gửi về muộn không xóa lời dặn', async () => {
      const t = await setup();
      await t.open(CASH);
      await t.beat(undefined, EVERY / 2);
      const r = await t.send();
      await t.beat(undefined, EVERY / 2);
      const old = t.get();
      lost(r);
      await t.settle();
      lost(t.get());
      await t.settle();
      old.flush(structuredClone(CASH));
      await t.settle();
      expect(text(t.$('.cb-dialog [role="alert"]'))).toBe(UNSURE);
      // lượt đọc sau đó mới trả lời được
      await t.reply(CASH);
      expect(text(t.$('.cb-dialog [role="alert"]'))).toBe('Mất kết nối mạng nên chưa hủy được. Bạn bấm lại nhé.');
    });

    it('nhịp hỏi thấy đơn đã hủy trước khi phản hồi về: dặn một lần, phản hồi về sau không báo thêm', async () => {
      const t = await setup();
      await t.open(CASH);
      await t.beat(undefined, EVERY / 2);
      const r = await t.send();
      const done = refunded(CASH, NOTE, { at: new Date().toISOString() });
      await t.beat(done, EVERY / 2);
      expect(t.notice()).toEqual([PAY_CASH, 'success']);
      r.flush(done);
      await t.settle();
      expect([t.notice(), t.toasts(), t.host.log]).toEqual([[PAY_CASH, 'success'], [], ['changed']]);
    });

    it.each<[string, (r: TestRequest) => void, string]>([
      ['hủy xong', (r) => r.flush(refunded(CASH, NOTE)), `Đơn MX7K3Q02: ${PAY_CASH}`],
      ['người khác đã hủy', (r) => r.flush(refunded(CASH, 'Minh Tú · Trùng đơn')), `Đơn MX7K3Q02: ${TAKEN}`],
      ['bị từ chối', (r) => refuse(r, 409, 'TICKET_USED', { seatLabels: ['G9'] }), 'Đơn MX7K3Q02: Vé G9 đã soát nên không hủy đơn được.'],
    ])('rời ngăn kéo lúc đang gửi (nút Quay lại), %s: vẫn báo kết quả, giữ tới khi bấm đóng', async (_, act, want) => {
      const t = await setup();
      await t.open(CASH);
      const r = await t.send();
      t.host.id.set('');
      await t.settle();
      act(r);
      await t.settle();
      expect(t.toasts().map((x) => [x.message, x.duration])).toEqual([[want, 0]]);
    });

    it('rời ngăn kéo lúc đang gửi rồi mất phản hồi, không đọc lại được: dặn đừng trả', async () => {
      const t = await setup();
      await t.open(CASH);
      const r = await t.send();
      t.host.id.set('');
      await t.settle();
      lost(r);
      await t.settle();
      lost(t.get());
      await t.settle();
      expect(t.toasts().map((x) => x.message)).toEqual([`Đơn MX7K3Q02: ${UNSURE}`]);
    });
  });
});
