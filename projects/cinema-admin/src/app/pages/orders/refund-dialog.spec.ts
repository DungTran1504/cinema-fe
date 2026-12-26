import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrderDetail } from '@cinema/api-client';
import { staffUser } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { counterOrder, detail, NO_SEAT, NOW, order, ORDERS_URL, refunded, uid } from './orders.fixture';
import { RefundDialogComponent } from './refund-dialog';
import { RefundTries } from './refund-tries';

const ONLINE = order(1);
const CASH = counterOrder(2, {}, ['G9', 'G10']);
const CARD = counterOrder(2, { paymentMethod: 'CARD' }, ['G9']);
const NOTE = 'Lâm Hà · Khách đổi suất';
const at = (id: string) => `${ORDERS_URL}/${id}`;
const UNSURE = 'Chưa rõ đã hủy chưa. Bạn đừng trả tiền cho khách tới khi đơn hiện Đã hoàn tiền.';

@Component({
  imports: [RefundDialogComponent],
  providers: [RefundTries],
  template: `
    <button id="open" type="button">Mở</button>
    @if (shown()) {
      <app-refund-dialog [order]="order()" [block]="block()" [offline]="offline()" (done)="log.push($event)" (recheck)="log.push('recheck')" (dismiss)="shown.set(false)" />
    }
  `,
})
class Host {
  readonly tries = inject(RefundTries);
  readonly shown = signal(false);
  readonly order = signal(ONLINE);
  readonly block = signal<string | undefined>(undefined);
  readonly offline = signal(false);
  readonly log: (OrderDetail | string)[] = [];
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code: string, details: object = {}, message = 'Lời của server') => r.flush({ code, message, details }, { status, statusText: 'x' });

async function setup(o = ONLINE) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SessionStore, useValue: { user: signal(staffUser({ name: 'Lâm Hà' })) } }],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  host.order.set(o);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const button = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('.cb-dialog button')].find((b) => text(b) === label)!;
  const box = () => $<HTMLTextAreaElement>('.cb-dialog textarea')!;
  const type = async (value: string) => {
    box().value = value;
    box().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const press = async (label: string) => {
    expect([label, button(label)?.disabled]).toEqual([label, false]);
    button(label).focus();
    button(label).click();
    await settle();
  };
  const esc = async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
  };
  const post = () => ctrl.expectOne((r) => r.method === 'POST' && r.url === `${at(host.order().id)}/refund`);
  const get = () => ctrl.expectOne((r) => r.method === 'GET' && r.url === at(host.order().id));
  /** Gõ lý do rồi bấm hủy. */
  const send = async (reason = 'Khách đổi suất') => {
    await type(reason);
    await press('Hủy và hoàn tiền');
    return post();
  };
  const alert = () => text($('.cb-dialog [role="alert"]'));
  const said = () => [text($('.cb-dialog__title')), text($('.cb-dialog__desc'))];
  await settle();
  $('#open')!.focus();
  host.shown.set(true);
  await settle();
  return { host, ctrl, settle, $, button, box, type, press, esc, post, get, send, alert, said };
}

describe('RefundDialogComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it.each([
    ['online', ONLINE, 'MX7K3Q01', 'Vé F7, F8 hết hiệu lực ngay, ghế được bán lại. Khách được hoàn 190.000\u00a0₫ qua cổng thanh toán.'],
    ['tiền mặt', CASH, 'MX7K3Q02', 'Vé G9, G10 hết hiệu lực ngay, ghế được bán lại. Khi hệ thống báo đã hủy, bạn trả khách 190.000\u00a0₫ tiền mặt.'],
    ['thẻ', CARD, 'MX7K3Q02', 'Vé G9 hết hiệu lực ngay, ghế được bán lại. Khi hệ thống báo đã hủy, bạn hoàn 190.000\u00a0₫ trên máy thẻ.'],
  ])('câu chữ theo cách trả tiền: %s', async (_, o, code, desc) => {
    const t = await setup(o);
    expect(t.said()).toEqual([`Hủy đơn ${code} và hoàn tiền?`, desc]);
    expect([t.$('.cb-dialog')!.getAttribute('role'), document.activeElement === t.box(), text(t.$('label'))]).toEqual(['alertdialog', true, 'Lý do*']);
  });

  it.each([
    ['trống', '', 'Bạn nhập lý do nhé'],
    ['toàn khoảng trắng', ' \n ', 'Bạn nhập lý do nhé'],
    ['quá ngắn', ' a  b ', undefined],
    ['hai ký tự', 'ab', 'Lý do từ 3 đến 200 ký tự'],
    ['quá dài', 'x'.repeat(201), 'Lý do từ 3 đến 200 ký tự'],
  ])('lý do %s', async (_, reason, want) => {
    const t = await setup();
    await t.type(reason);
    await t.press('Hủy và hoàn tiền');
    if (!want) return void expect((t.post().request.body as { reason: string }).reason).toBe('a b');
    expect([text(t.$('.cb-field__hint')), document.activeElement === t.box(), t.box().getAttribute('aria-invalid')]).toEqual([want, true, 'true']);
    t.ctrl.verify();
    // gõ tiếp thì thôi báo lỗi
    await t.type('Khách đổi suất');
    expect(t.$('.cb-field__hint')).toBeNull();
  });

  it('gửi lý do đã dồn khoảng trắng, xong thì trả đơn mới', async () => {
    const t = await setup();
    const r = await t.send('  Khách  đổi\n suất ');
    expect(r.request.body).toEqual({ reason: 'Khách đổi suất' });
    expect([t.button('Để sau').disabled, t.button('Hủy và hoàn tiền').disabled, t.button('Hủy và hoàn tiền').getAttribute('aria-busy'), t.box().readOnly]).toEqual([true, true, 'true', true]);
    const d = refunded(detail(ONLINE), NOTE);
    r.flush(d);
    await t.settle();
    expect(t.host.log).toEqual([d]);
  });

  it('bấm hai lần, hoặc Enter hai lần trên nút: một lời gọi', async () => {
    const t = await setup();
    await t.type('Khách đổi suất');
    t.button('Hủy và hoàn tiền').click();
    t.button('Hủy và hoàn tiền').click();
    t.box().form!.requestSubmit();
    await t.settle();
    t.post();
    t.ctrl.verify();
  });

  it('đang gửi thì Esc, nút đóng, bấm nền đều không đóng hộp', async () => {
    const t = await setup();
    await t.type('Khách đổi suất');
    t.button('Hủy và hoàn tiền').click();
    // chưa kịp vẽ lại
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await t.settle();
    await t.esc();
    t.$('.cb-dialog-layer .cb-scrim')!.click();
    await t.settle();
    expect([t.host.shown(), t.$('.cb-dialog__close')]).toEqual([true, null]);
    t.post();
  });

  it('Để sau, Esc đóng hộp; bấm nền thì không, để khỏi mất chữ đang gõ', async () => {
    const t = await setup();
    await t.type('Khách');
    t.$('.cb-dialog-layer .cb-scrim')!.click();
    await t.settle();
    expect(t.box().value).toBe('Khách');
    await t.press('Để sau');
    expect([t.host.shown(), document.activeElement === t.$('#open')]).toEqual([false, true]);
    t.host.shown.set(true);
    await t.settle();
    await t.esc();
    expect(t.host.shown()).toBe(false);
    t.ctrl.verify();
  });

  it.each<[string, number, string, object, string, boolean]>([
    ['vé vừa soát', 409, 'TICKET_USED', { seatLabels: ['F7', 'F8'] }, 'Vé F7, F8 đã soát nên không hủy đơn được.', true],
    ['suất vừa chiếu', 409, 'SHOWTIME_STARTED', {}, 'Suất đã chiếu. Chỉ chủ rạp hủy được đơn này.', true],
    ['đơn không còn ở trạng thái đã trả', 409, 'ORDER_NOT_PAID', {}, 'Lời của server', true],
    ['không có quyền', 403, 'FORBIDDEN', {}, 'Lời của server', false],
  ])('server từ chối, %s: nói rõ, giữ chữ đã gõ', async (_, status, code, details, want, shut) => {
    const t = await setup(CASH);
    refuse(await t.send(), status, code, details);
    await t.settle();
    expect([t.alert(), t.box().value, t.button('Hủy và hoàn tiền').disabled, t.button('Để sau').disabled]).toEqual([want, 'Khách đổi suất', shut, false]);
    expect(t.host.log).toEqual(shut ? ['recheck'] : []);
    expect(t.host.tries.unsure()).toBe(false);
    t.ctrl.verify();
  });

  it('server chê lý do: báo ở ô Lý do, focus về ô', async () => {
    const t = await setup();
    refuse(await t.send(), 400, 'VALIDATION_FAILED', { fields: { reason: 'từ 3 đến 200 ký tự' } });
    await t.settle();
    expect([text(t.$('.cb-field__hint')), t.alert(), document.activeElement === t.box()]).toEqual(['Lý do từ 3 đến 200 ký tự', '', true]);
  });

  it('hết phiên: không báo gì trong hộp, bấm lại được, không giật focus khỏi hộp Đăng nhập lại', async () => {
    const t = await setup();
    const r = await t.send();
    t.$('#open')!.focus();
    refuse(r, 401, 'SESSION_EXPIRED');
    await t.settle();
    expect([t.alert(), t.button('Hủy và hoàn tiền').disabled, document.activeElement === t.$('#open')]).toEqual(['', false, true]);
  });

  it('lần gửi bị từ chối thì không tính là của mình; lần mất phản hồi thì vẫn tính', async () => {
    const t = await setup(CASH);
    const d = refunded(detail(CASH), NOTE);
    refuse(await t.send(), 403, 'FORBIDDEN');
    await t.settle();
    expect(t.host.tries.mine(d)).toBe(false);
    await t.press('Hủy và hoàn tiền');
    lost(t.post());
    await t.settle();
    t.get().flush(detail(CASH));
    await t.settle();
    expect(t.host.tries.mine(d)).toBe(true);
  });

  describe('mất phản hồi', () => {
    it.each([
      ['cổng chưa hoàn xong', true],
      ['đã hoàn xong', false],
    ])('mất phản hồi mà đơn đã hủy thì báo xong: %s', async (_, pending) => {
      const t = await setup();
      lost(await t.send());
      await t.settle();
      const d = refunded(detail(ONLINE), NOTE, { pending });
      t.get().flush(d);
      await t.settle();
      expect([t.host.log, t.alert()]).toEqual([[d], '']);
    });

    it('server lỗi 502 hoặc quá 20 giây cũng đọc lại đơn', async () => {
      const t = await setup(CASH);
      refuse(await t.send(), 502, 'X');
      await t.settle();
      t.get().flush(detail(CASH));
      await t.settle();
      expect(t.alert()).toBe('Máy chủ đang lỗi nên chưa hủy được. Bạn bấm lại nhé.');
      await t.press('Hủy và hoàn tiền');
      t.post();
      vi.advanceTimersByTime(20_000);
      await t.settle();
      const d = refunded(detail(CASH), NOTE);
      t.get().flush(d);
      await t.settle();
      expect(t.host.log).toEqual(['recheck', d]);
    });

    it('đơn vẫn đã thanh toán: nói chưa hủy, bấm lại được', async () => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      expect(t.alert()).toBe('');
      t.get().flush(detail(CASH));
      await t.settle();
      expect([t.alert(), t.host.tries.unsure(), t.box().value]).toEqual(['Mất kết nối mạng nên chưa hủy được. Bạn bấm lại nhé.', false, 'Khách đổi suất']);
      expect(document.activeElement).toBe(t.button('Hủy và hoàn tiền'));
      await t.press('Hủy và hoàn tiền');
      t.post();
    });

    it('đơn không giữ được ghế đã hoàn (paidAt trống) không phải là đơn vừa hủy', async () => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      t.get().flush({ ...detail(CASH), order: { ...CASH, status: 'REFUNDED', paidAt: null } });
      await t.settle();
      expect(t.host.log).toEqual(['recheck']);
      expect(NO_SEAT.paidAt).toBeNull();
    });

    it('đơn quầy mất phản hồi: chưa rõ thì dặn đừng trả tiền', async () => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      expect([t.alert(), t.host.tries.unsure(), t.host.log]).toEqual([UNSURE, true, ['recheck']]);
      // bấm lại an toàn: server không hoàn lần hai
      await t.press('Hủy và hoàn tiền');
      expect(t.alert()).toBe('');
      const d = refunded(detail(CASH), NOTE);
      t.post().flush(d);
      await t.settle();
      expect([t.host.log.at(-1), t.host.tries.unsure()]).toEqual([d, false]);
    });

    it.each<[string, (r: TestRequest) => void]>([
      ['403', (r) => refuse(r, 403, 'FORBIDDEN')],
      ['401', (r) => refuse(r, 401, 'SESSION_EXPIRED')],
      ['503', (r) => refuse(r, 503, 'X')],
    ])('đọc lại đơn bị %s cũng là chưa rõ', async (_, reply) => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      reply(t.get());
      await t.settle();
      expect(t.alert()).toBe(UNSURE);
    });

    it('chưa rõ mà bấm lại bị từ chối vì hết phiên thì vẫn chưa rõ; bị từ chối vì vé đã soát thì chắc là chưa hủy', async () => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      await t.press('Hủy và hoàn tiền');
      refuse(t.post(), 401, 'SESSION_EXPIRED');
      await t.settle();
      expect(t.alert()).toBe(UNSURE);
      await t.press('Hủy và hoàn tiền');
      refuse(t.post(), 409, 'TICKET_USED', { seatLabels: ['G9'] });
      await t.settle();
      expect([t.alert(), t.host.tries.unsure()]).toEqual(['Vé G9 đã soát nên không hủy đơn được.', false]);
    });

    it('đơn online chưa rõ: tiền hoàn qua cổng nên dặn không trả tiền cho khách', async () => {
      const t = await setup();
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      expect(t.alert()).toBe('Chưa rõ đã hủy chưa. Có mạng lại thì bạn xem trạng thái đơn nhé. Tiền hoàn qua cổng thanh toán, bạn không trả cho khách.');
    });

    it('nơi mở đọc lại được đơn vẫn đã thanh toán: thôi câu chưa rõ, nói chưa hủy được', async () => {
      const t = await setup(CASH);
      lost(await t.send());
      await t.settle();
      lost(t.get());
      await t.settle();
      t.host.tries.unsure.set(false);
      await t.settle();
      expect(t.alert()).toBe('Mất kết nối mạng nên chưa hủy được. Bạn bấm lại nhé.');
    });
  });

  it('bị khóa từ ngoài lúc đang gõ: báo lý do, khóa nút, giữ chữ và focus', async () => {
    const t = await setup();
    await t.type('Khách đổi');
    t.box().focus();
    t.host.block.set('Vé F7 đã soát nên không hủy đơn được.');
    t.host.order.set({ ...ONLINE });
    await t.settle();
    expect([t.alert(), t.button('Hủy và hoàn tiền').disabled, t.box().value, document.activeElement === t.box()]).toEqual(['Vé F7 đã soát nên không hủy đơn được.', true, 'Khách đổi', true]);
    t.box().form!.requestSubmit();
    await t.settle();
    t.ctrl.verify();
  });

  it('mất mạng thì khóa nút, có mạng thì mở lại', async () => {
    const t = await setup();
    await t.type('Khách đổi suất');
    t.host.offline.set(true);
    await t.settle();
    expect([t.button('Hủy và hoàn tiền').disabled, t.alert()]).toEqual([true, 'Mất kết nối mạng. Nút hủy mở lại khi có mạng.']);
    t.box().form!.requestSubmit();
    await t.settle();
    t.ctrl.verify();
    t.host.offline.set(false);
    await t.settle();
    expect(t.button('Hủy và hoàn tiền').disabled).toBe(false);
  });

  it('dùng đúng mã đơn đang mở', async () => {
    const t = await setup(CASH);
    expect((await t.send()).request.url).toBe(`${ORDERS_URL}/${uid(2)}/refund`);
  });
});
