import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HoldResult, OrderView, serverTimeInterceptor } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { DayShow } from '../../shared/day-shows';
import { CounterCart } from './counter-cart';

const B = '/api/v1/booking';
const HOLDS = `${B}/holds`;
const at = (id: string) => `${HOLDS}/${id}`;
const H1 = at('h1');
const SELL = `${B}/counter/orders`;
const KEY = 'cb-pos-hold';
const EXP = '2026-12-12T12:40:00Z';
const [A1, A2, A3, A4, A5] = ['1', '2', '3', '4', '5'].map((n) => ({ id: `a${n}`, label: `A${n}` }));

const hold = (seatIds: string[], extra: Partial<HoldResult> = {}): HoldResult => ({ holdId: 'h1', holdToken: null, expiresAt: EXP, seatIds, status: 'ACTIVE', orderId: null, ...extra });
const ORDER = { id: 'o1', code: '9PUUA8UA', status: 'PAID', amount: 150000 } as OrderView;
const SOLD = hold([], { status: 'CONVERTED', orderId: 'o1' });
const VOIDED = 'Đơn 9PUUA8UA đã bị hủy, vé không còn hiệu lực. Bạn xem ở Đơn hàng trước khi trả hay thu thêm tiền nhé.';

const LAPSED = 'Đã hết giờ giữ ghế, ghế chọn trước đó đã được nhả. Bạn chọn lại ghế nhé.';
const RELEASED = 'Ghế đang giữ ở suất trước đã được nhả. Bạn chọn lại ghế nhé.';
const STILL_PAID = 'Lần thu trước chưa được ghi nhận. Khách đã trả tiền thì đừng thu lần hai.';
const NOT_SOLD = 'Đơn trước chưa được ghi nhận và ghế đã được nhả. Bạn chọn lại ghế, khách đã trả tiền thì đừng thu lần hai.';
const SHOW = { id: 's1', cinemaId: 'c1', time: '19:30' } as DayShow;

type Err = [status: number, code: string, details?: Record<string, unknown>, message?: string];
const refuse = (req: TestRequest, [status, code, details = {}, message = 'Lỗi từ máy chủ']: Err) => req.flush({ code, message, details }, { status, statusText: String(status) });
const lost = (...seatIds: string[]): Err => [409, 'SEAT_UNAVAILABLE', { seatIds }, 'Ghế vừa có người khác chọn'];
const offline = (req: TestRequest) => req.error(new ProgressEvent('error'));
/** Mã lượt giữ quầy tự sinh, gửi kèm lời gọi tạo. */
const CODE = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/) as string;
const codeOf = (req: TestRequest) => (req.request.body as { holdId: string }).holdId;

const settle = () => vi.advanceTimersByTimeAsync(0);
const saved = () => JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as unknown;
/** Bản lưu khi đã gửi thu tiền mặt mà chưa rõ kết quả. */
const unsureAt = (...seats: string[]) => ({ showtimeId: 's1', holdId: 'h1', unsure: { method: 'CASH', given: null, seats } });
const save = (showtimeId: string, holdId = 'h1') => sessionStorage.setItem(KEY, JSON.stringify({ showtimeId, holdId }));

let http: HttpTestingController | undefined;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([serverTimeInterceptor])), provideHttpClientTesting()] });
  const page = createEnvironmentInjector([CounterCart], TestBed.inject(EnvironmentInjector));
  const cart = page.get(CounterCart);
  const ctrl = (http = TestBed.inject(HttpTestingController));
  const toasts = TestBed.inject(ToastService).toasts;
  const resync = vi.fn();
  const messages = () => toasts().map((t) => t.message);
  const mine = () => [...cart.mine()].sort();
  /** Request đang chờ, đúng một cái, đúng method + đường dẫn. */
  const req = async (method: string, url: string) => {
    await settle();
    return ctrl.expectOne((r) => r.method === method && r.url === url, `${method} ${url}`);
  };
  /** Không còn request nào được gửi. */
  const quiet = async () => {
    await settle();
    ctrl.verify();
  };
  /** Đã giữ các ghế này ở suất s1, lượt giữ h1. */
  const holding = async (...seats: (typeof A1)[]) => {
    await cart.init('s1', resync);
    const p = cart.select(seats);
    (await req('POST', HOLDS)).flush(hold(seats.map((s) => s.id)));
    await p;
  };
  /** Đang giữ ghế, đã bấm Xác nhận nhưng mất phản hồi. */
  const lostReply = async (...seats: (typeof A1)[]) => {
    await holding(...seats);
    const p = cart.confirm('CASH');
    offline(await req('POST', SELL));
    expect(await p).toBeNull();
  };
  /** Tạo lượt giữ ở suất s1 mất phản hồi, hỏi lại cũng lỗi. Trả mã đã gửi. */
  const unknown = async (...seats: (typeof A1)[]) => {
    await cart.init('s1', resync);
    const p = cart.select(seats);
    const create = await req('POST', HOLDS);
    offline(create);
    offline(await req('GET', at(codeOf(create))));
    await p;
    return codeOf(create);
  };
  return { page, cart, ctrl, toasts, resync, messages, mine, req, quiet, holding, lostReply, unknown };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-12T12:30:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  const ctrl = http;
  http = undefined;
  try {
    ctrl?.verify();
  } finally {
    TestBed.resetTestingModule(); // một test sót request không kéo đổ các test sau
  }
});

describe('CounterCart: chọn ghế', () => {
  it('kéo vùng gửi một lời gọi', async () => {
    const { cart, mine, req, resync } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2, A3, A4]);
    expect(mine()).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(cart.busy()).toBe(true);
    const create = await req('POST', HOLDS);
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['a1', 'a2', 'a3', 'a4'], holdId: CODE });
    create.flush(hold(['a1', 'a2', 'a3', 'a4']));
    await p;
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
    expect(cart.busy()).toBe(false);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });

    // vùng thứ hai trùm lên ghế đã chọn: chỉ gửi ghế mới
    const p2 = cart.select([A4, A5]);
    const add = await req('POST', `${H1}/seats`);
    expect(add.request.body).toEqual({ seatIds: ['a5'] });
    add.flush(hold(['a1', 'a2', 'a3', 'a4', 'a5']));
    await p2;
    expect(mine()).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });

  it('đồng hồ theo giờ server khi máy nhanh 20 phút', async () => {
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    const { cart, req, resync } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    (await req('POST', HOLDS)).flush(hold(['a1']), { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    await p;
    expect(Math.abs(cart.expiresAt()! - (Date.now() + 10 * 60_000))).toBeLessThanOrEqual(1000);
  });

  it('vùng có ghế vừa mất', async () => {
    const { cart, mine, req, resync, messages, toasts, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2, A3]);
    refuse(await req('POST', HOLDS), lost('a2'));
    const again = await req('POST', HOLDS);
    expect(again.request.body).toEqual({ showtimeId: 's1', seatIds: ['a1', 'a3'], holdId: CODE });
    expect(mine()).toEqual(['a1', 'a3']);
    expect([...cart.taken()]).toEqual(['a2']);
    expect(cart.shake()?.id).toBe('a2');
    expect(messages()).toEqual(['Ghế A2 vừa có người khác chọn']);
    expect(toasts()[0].tone).toBe('warning');
    expect(resync).toHaveBeenCalledTimes(1);
    again.flush(hold(['a1', 'a3']));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a3']);
  });

  it('cả vùng đã mất thì không gửi lại', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2]);
    refuse(await req('POST', HOLDS), lost('a1', 'a2'));
    await p;
    await quiet();
    expect(mine()).toEqual([]);
    expect(messages()).toEqual(['Ghế A1, A2 vừa có người khác chọn']);
    expect(saved()).toBeNull();
  });

  it('lần gửi lại cũng 409 thì dừng, giỏ khớp với server', async () => {
    const { cart, mine, req, holding, resync, messages, quiet } = setup();
    await holding(A1);
    const p = cart.select([A2, A3, A4]);
    refuse(await req('POST', `${H1}/seats`), lost('a2'));
    const again = await req('POST', `${H1}/seats`);
    expect(again.request.body).toEqual({ seatIds: ['a3', 'a4'] });
    refuse(again, lost('a3'));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1']);
    expect([...cart.taken()].sort()).toEqual(['a2', 'a3']);
    expect(messages()).toEqual(['Ghế A2 vừa có người khác chọn', 'Ghế A3 vừa có người khác chọn']);
    expect(resync).toHaveBeenCalledTimes(2);
    expect(cart.busy()).toBe(false);
  });

  it('409 không có seatIds: không đoán ghế, không gửi lại, tải lại sơ đồ', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2]);
    refuse(await req('POST', HOLDS), [409, 'SEAT_UNAVAILABLE', {}, 'Ghế vừa có người khác chọn']);
    await p;
    await quiet();
    expect(mine()).toEqual([]);
    expect(cart.taken().size).toBe(0);
    expect(messages()).toEqual(['Ghế vừa có người khác chọn']);
    expect(resync).toHaveBeenCalledTimes(1);

    // chỉ một ghế thì chắc chắn là ghế đó
    const p2 = cart.select([A1]);
    refuse(await req('POST', HOLDS), [409, 'SEAT_UNAVAILABLE']);
    await p2;
    await quiet();
    expect([...cart.taken()]).toEqual(['a1']);
    expect(messages().at(-1)).toBe('Ghế A1 vừa có người khác chọn');
  });

  describe('rạp bị khóa', () => {
    const LOCKED: Err = [409, 'TENANT_LOCKED', {}, 'Rạp đang bị khóa'];

    it('chưa giữ ghế nào: báo đúng câu của server, không coi là ghế đã mất, không gửi lại, không để lại bản lưu', async () => {
      const { cart, mine, req, resync, messages, quiet } = setup();
      await cart.init('s1', resync);
      const p = cart.select([A1, A2]);
      refuse(await req('POST', HOLDS), LOCKED);
      await p;
      await quiet();
      expect([mine(), cart.taken().size, cart.shake(), cart.expired(), cart.salesClosed(), cart.busy(), saved()]).toEqual([[], 0, undefined, false, false, false, null]);
      expect([messages(), resync.mock.calls.length]).toEqual([['Rạp đang bị khóa'], 0]);
      // mở khóa thì bán lại được ngay
      const again = cart.select([A1]);
      (await req('POST', HOLDS)).flush(hold(['a1']));
      await again;
      expect(mine()).toEqual(['a1']);
    });

    it('đang có giỏ: ghế xin thêm bị từ chối, ghế cũ còn nguyên và thu tiền được', async () => {
      const { cart, mine, req, holding, messages, quiet } = setup();
      await holding(A1, A2);
      const p = cart.select([A3]);
      refuse(await req('POST', `${H1}/seats`), LOCKED);
      await p;
      await quiet();
      expect([mine(), cart.expired(), cart.locked(), saved(), messages()]).toEqual([['a1', 'a2'], false, false, { showtimeId: 's1', holdId: 'h1' }, ['Rạp đang bị khóa']]);
      const pay = cart.confirm('CASH');
      (await req('POST', SELL)).flush(ORDER);
      expect(await pay).toEqual(ORDER);
    });

    it('đang chưa rõ đã thu tiền: từ chối vì khóa không làm mất dấu chưa rõ, bấm lại vẫn ra đơn', async () => {
      const { cart, req, lostReply, quiet } = setup();
      await lostReply(A1);
      const before = saved();
      const p = cart.confirm('CASH');
      refuse(await req('POST', SELL), LOCKED);
      expect(await p).toBeNull();
      await quiet();
      expect([cart.unsure(), saved()]).toEqual([true, before]);
      const pay = cart.confirm('CASH');
      (await req('POST', SELL)).flush(ORDER);
      expect(await pay).toEqual(ORDER);
    });
  });

  it('realtime đã báo ghế 409 thì thôi đánh dấu', async () => {
    const { cart, req, resync } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2]);
    refuse(await req('POST', HOLDS), lost('a1', 'a2'));
    await p;
    const before = cart.taken();
    cart.forgetTaken(['zz']);
    expect(cart.taken()).toBe(before);
    cart.forgetTaken(['a1']);
    expect([...cart.taken()]).toEqual(['a2']);
  });

  it('bấm nhanh hai ghế chỉ tạo một lượt giữ', async () => {
    const { cart, mine, req, resync } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const p = cart.select([A2]);
    expect(mine()).toEqual(['a1', 'a2']);
    (await req('POST', HOLDS)).flush(hold(['a1']));
    (await req('POST', `${H1}/seats`)).flush(hold(['a1', 'a2']));
    await p;
    expect(mine()).toEqual(['a1', 'a2']);
  });

  it('quá 20 ghế thì báo mức của server', async () => {
    const { cart, mine, req, holding, messages, toasts } = setup();
    await holding(A1);
    const p = cart.select([A2, A3]);
    refuse(await req('POST', `${H1}/seats`), [422, 'MAX_SEATS_EXCEEDED', { max: 20 }, 'Mỗi lượt chỉ giữ tối đa 20 ghế']);
    await p;
    expect(mine()).toEqual(['a1']);
    expect(messages()).toEqual(['Mỗi lượt chỉ giữ tối đa 20 ghế']);
    expect(toasts()[0].tone).toBe('warning');
  });

  it('lượt giữ đã hết hạn khi thêm ghế thì mở hộp thoại hết giờ', async () => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.select([A2]);
    refuse(await req('POST', `${H1}/seats`), [410, 'HOLD_EXPIRED']);
    await p;
    expect(cart.expired()).toBe(true);
    expect(mine()).toEqual(['a1']);
    expect(messages()).toEqual([]);
  });

  it('suất ngừng bán khi giữ ghế', async () => {
    const { cart, mine, req, resync, messages } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    refuse(await req('POST', HOLDS), [409, 'SALES_CLOSED', {}, 'Suất chiếu đã ngừng bán']);
    await p;
    expect(cart.salesClosed()).toBe(true);
    expect(mine()).toEqual([]);
    expect(messages()).toEqual(['Suất chiếu đã ngừng bán']);
    await cart.init('s2', resync);
    expect(cart.salesClosed()).toBe(false);
  });

  it('mất mạng khi giữ ghế thì trả ghế về trống', async () => {
    const { cart, mine, messages, quiet, unknown } = setup();
    const id = await unknown(A1);
    await quiet();
    expect(mine()).toEqual([]);
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toContain('Mất kết nối mạng');
    expect(cart.busy()).toBe(false);
    expect(cart.expiresAt()).toBeUndefined();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: id });
  });
});

describe('CounterCart: tạo lượt giữ mà mất phản hồi', () => {
  it('mã lưu trước khi gửi', async () => {
    const { cart, req, resync } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    expect(codeOf(create)).toEqual(CODE);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: codeOf(create) });
    expect(cart.expiresAt()).toBeUndefined(); // chưa có thật thì đồng hồ chưa chạy
    create.flush(hold(['a1'], { holdId: codeOf(create) }));
    await settle();
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
  });

  it.each([
    ['mất mạng', offline],
    ['502', (r: TestRequest) => r.flush('<html>', { status: 502, statusText: 'Bad Gateway' })],
  ])('tạo lượt giữ mất phản hồi mà server đã giữ: ghế vào giỏ, không báo lỗi (%s)', async (_name, lose) => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    lose(create);
    const id = codeOf(create);
    // server xếp ghế theo nhãn, không theo thứ tự gửi
    (await req('GET', at(id))).flush(hold(['a2', 'a1'], { holdId: id }));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
    expect(messages()).toEqual([]);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: id });
    // từ đây là lượt giữ thật: thêm ghế chứ không tạo nữa
    void cart.select([A3]);
    (await req('POST', `${at(id)}/seats`)).flush(hold(['a1', 'a2', 'a3'], { holdId: id }));
  });

  it('server chưa nhận: gửi lại cùng mã', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    const create = await req('POST', HOLDS);
    offline(create);
    refuse(await req('GET', at(codeOf(create))), [404, 'HOLD_NOT_FOUND']);
    const again = await req('POST', HOLDS);
    expect(again.request.body).toEqual(create.request.body);
    again.flush(hold(['a1'], { holdId: codeOf(create) }));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1']);
    expect([messages(), cart.expired()]).toEqual([[], false]);
  });

  it('gửi lại cũng mất phản hồi: chỉ hỏi một lần, báo một lần, giữ mã', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    const create = await req('POST', HOLDS);
    offline(create);
    refuse(await req('GET', at(codeOf(create))), [404, 'HOLD_NOT_FOUND']);
    offline(await req('POST', HOLDS));
    await p;
    await quiet();
    expect(mine()).toEqual([]);
    expect(messages()).toHaveLength(1);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: codeOf(create) });
  });

  it.each<Err>([
    [409, 'SEAT_UNAVAILABLE'],
    [409, 'HOLD_ID_TAKEN'],
    [422, 'MAX_SEATS_EXCEEDED'],
  ])('bị từ chối thì lần sau dùng mã mới (%i %s)', async (...err) => {
    const { cart, mine, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    const create = await req('POST', HOLDS);
    refuse(create, err);
    await p;
    await quiet();
    expect(saved()).toBeNull();
    const p2 = cart.select([A2]);
    const next = await req('POST', HOLDS);
    expect(next.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'], holdId: CODE });
    expect(codeOf(next)).not.toBe(codeOf(create));
    next.flush(hold(['a2'], { holdId: codeOf(next) }));
    await p2;
    expect(mine()).toEqual(['a2']);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: codeOf(next) });
  });

  it('chưa rõ kết quả, bấm tiếp thì hỏi lại đúng mã: ghế lần trước về giỏ', async () => {
    const { cart, mine, req, unknown, messages, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }));
    const add = await req('POST', `${at(id)}/seats`);
    expect(add.request.body).toEqual({ seatIds: ['a2'] });
    add.flush(hold(['a1', 'a2'], { holdId: id }));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
    expect(messages()).toHaveLength(1); // chỉ lỗi mạng của lần trước
  });

  it('chưa rõ kết quả, bấm tiếp mà server chưa từng nhận: tạo bằng mã cũ, chỉ ghế vừa bấm', async () => {
    const { cart, mine, req, unknown, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    refuse(await req('GET', at(id)), [404, 'HOLD_NOT_FOUND']);
    const create = await req('POST', HOLDS);
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'], holdId: id });
    create.flush(hold(['a2'], { holdId: id }));
    await p;
    await quiet();
    expect([mine(), cart.expired()]).toEqual([['a2'], false]);
  });

  it('bấm thêm ghế khi lượt giữ đầu chưa rõ kết quả: đủ hai ghế trong một lượt', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.select([A2]);
    offline(create);
    const id = codeOf(create);
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }));
    const add = await req('POST', `${at(id)}/seats`);
    expect(add.request.body).toEqual({ seatIds: ['a2'] });
    expect(mine()).toEqual(['a1', 'a2']);
    add.flush(hold(['a1', 'a2'], { holdId: id }));
    await p;
    await quiet();
    expect([mine(), messages()]).toEqual([['a1', 'a2'], []]);
  });

  it('gửi lại mà lần gửi đầu vừa tới server: nhận ghế của lần đầu, xin thêm ghế còn thiếu', async () => {
    const { cart, mine, req, unknown, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    refuse(await req('GET', at(id)), [404, 'HOLD_NOT_FOUND']);
    (await req('POST', HOLDS)).flush(hold(['a1'], { holdId: id }));
    const add = await req('POST', `${at(id)}/seats`);
    expect(add.request.body).toEqual({ seatIds: ['a2'] });
    add.flush(hold(['a1', 'a2'], { holdId: id }));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
  });

  it('hỏi lại thấy lượt giữ còn hạn mà thiếu ghế vừa bấm: xin thêm ghế đó', async () => {
    const { cart, mine, req, unknown, messages, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    refuse(await req('GET', at(id)), [404, 'HOLD_NOT_FOUND']);
    offline(await req('POST', HOLDS));
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }));
    refuse(await req('POST', `${at(id)}/seats`), lost('a2'));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1']);
    expect(messages().at(-1)).toBe('Ghế A2 vừa có người khác chọn');
  });

  it('bỏ một ghế khi chưa rõ kết quả, server đã giữ cả hai: trả đúng ghế đó', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    const p = cart.unselect('a1');
    offline(create);
    const id = codeOf(create);
    (await req('GET', at(id))).flush(hold(['a1', 'a2'], { holdId: id }));
    const del = await req('DELETE', `${at(id)}/seats/a1`);
    expect(mine()).toEqual(['a2']);
    del.flush(hold(['a2'], { holdId: id }));
    await p;
    await quiet();
    expect([mine(), messages()]).toEqual([['a2'], []]);
  });

  it('bỏ một ghế khi chưa rõ kết quả, server chưa nhận: gửi lại không kèm ghế đã bỏ', async () => {
    const { cart, mine, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    const p = cart.unselect('a1');
    offline(create);
    const id = codeOf(create);
    refuse(await req('GET', at(id)), [404, 'HOLD_NOT_FOUND']);
    const again = await req('POST', HOLDS);
    expect(again.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'], holdId: id });
    again.flush(hold(['a2'], { holdId: id }));
    await p;
    await quiet();
    expect(mine()).toEqual(['a2']);
  });

  it('bỏ hết ghế khi chưa rõ kết quả: server đã giữ thì nhả, chưa nhận thì thôi', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.unselect('a1');
    offline(create);
    const id = codeOf(create);
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }));
    (await req('DELETE', at(id))).flush(null);
    await p;
    await quiet();
    expect([mine(), saved(), cart.expiresAt()]).toEqual([[], null, undefined]);

    void cart.select([A2]);
    const second = await req('POST', HOLDS);
    const p2 = cart.unselect('a2');
    offline(second);
    refuse(await req('GET', at(codeOf(second))), [404, 'HOLD_NOT_FOUND']);
    await p2;
    await quiet();
    expect([mine(), messages(), cart.expired()]).toEqual([[], [], false]);
  });

  it('lượt giữ chưa rõ kết quả đã hết hạn: tạo lượt mới, không báo hết giờ', async () => {
    const { cart, mine, req, unknown, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    (await req('GET', at(id))).flush(hold([], { holdId: id, status: 'EXPIRED' }));
    const create = await req('POST', HOLDS);
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'], holdId: CODE });
    expect(codeOf(create)).not.toBe(id);
    create.flush(hold(['a2'], { holdId: codeOf(create) }));
    await p;
    await quiet();
    expect([mine(), cart.expired()]).toEqual([['a2'], false]);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: codeOf(create) });
  });

  it('lượt giữ chưa rõ kết quả thuộc người khác (đổi ca trên cùng máy): dùng mã mới', async () => {
    const { cart, mine, req, unknown, messages } = setup();
    const id = await unknown(A1);
    const p = cart.select([A2]);
    refuse(await req('GET', at(id)), [403, 'HOLD_FORBIDDEN']);
    const create = await req('POST', HOLDS);
    expect(codeOf(create)).not.toBe(id);
    create.flush(hold(['a2'], { holdId: codeOf(create) }));
    await p;
    expect(mine()).toEqual(['a2']);
    expect(messages()).toHaveLength(1);
  });

  it('bấm Xác nhận khi chưa rõ kết quả: hỏi lại rồi mới thu', async () => {
    const { cart, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.confirm('CASH');
    offline(create);
    const id = codeOf(create);
    offline(await req('GET', at(id)));
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }));
    const sell = await req('POST', SELL);
    expect(sell.request.body).toEqual({ holdId: id, paymentMethod: 'CASH' });
    sell.flush(ORDER);
    expect(await p).toEqual(ORDER);
    await quiet();
  });

  it('lượt giữ đã có thật mà hỏi lại thấy 404 thì vẫn là hết giờ', async () => {
    const { cart, mine, req, holding, quiet } = setup();
    await holding(A1);
    const p = cart.select([A2]);
    offline(await req('POST', `${H1}/seats`));
    await p;
    const p2 = cart.select([A2]);
    refuse(await req('GET', H1), [404, 'HOLD_NOT_FOUND']);
    await p2;
    await quiet();
    expect([cart.expired(), mine()]).toEqual([true, ['a1']]);
  });

  it('rời suất khi chưa rõ kết quả vẫn nhả đúng mã', async () => {
    const { cart, mine, req, unknown, quiet } = setup();
    const id = await unknown(A1);
    cart.leave();
    const p = cart.init('s2', vi.fn());
    (await req('DELETE', at(id))).flush(null);
    expect(await p).toBeNull();
    await quiet();
    expect([mine(), saved()]).toEqual([[], null]);
  });

  it('đổi suất giữa lúc đang tạo rồi mất phản hồi: không hỏi lại, nhả đúng mã, suất mới dùng mã khác', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    cart.leave();
    void cart.init('s2', vi.fn());
    const p = cart.select([A5]);
    offline(create);
    (await req('DELETE', at(codeOf(create)))).flush(null);
    const next = await req('POST', HOLDS);
    expect(next.request.body).toEqual({ showtimeId: 's2', seatIds: ['a5'], holdId: CODE });
    expect(codeOf(next)).not.toBe(codeOf(create));
    next.flush(hold(['a5'], { holdId: codeOf(next) }));
    await p;
    await quiet();
    expect([mine(), messages()]).toEqual([['a5'], []]);
    expect(saved()).toEqual({ showtimeId: 's2', holdId: codeOf(next) });
  });

  it('đổi suất trong lúc đang hỏi lại: giỏ mới sạch, nhả đúng mã', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    offline(create);
    const id = codeOf(create);
    const ask = await req('GET', at(id));
    cart.leave();
    const p = cart.init('s2', vi.fn());
    ask.flush(hold(['a1'], { holdId: id }));
    (await req('DELETE', at(id))).flush(null);
    expect(await p).toBeNull();
    await quiet();
    expect([mine(), messages(), saved(), cart.expiresAt()]).toEqual([[], [], null, undefined]);
  });

  it('Esc khi chưa rõ kết quả: nhả đúng mã, lần sau dùng mã mới', async () => {
    const { cart, req, unknown, quiet } = setup();
    const id = await unknown(A1);
    const p = cart.clear();
    (await req('DELETE', at(id))).flush(null);
    await p;
    expect(saved()).toBeNull();
    const p2 = cart.select([A2]);
    const next = await req('POST', HOLDS);
    expect(codeOf(next)).not.toBe(id);
    next.flush(hold(['a2'], { holdId: codeOf(next) }));
    await p2;
    await quiet();
  });

  it('máy nhanh 20 phút: lượt giữ nhận qua lần hỏi lại vẫn đếm theo giờ server', async () => {
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    const { cart, req, resync } = setup();
    await cart.init('s1', resync);
    const p = cart.select([A1]);
    const create = await req('POST', HOLDS);
    offline(create);
    const id = codeOf(create);
    (await req('GET', at(id))).flush(hold(['a1'], { holdId: id }), { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    await p;
    expect(Math.abs((cart.expiresAt() ?? 0) - (Date.now() + 10 * 60_000))).toBeLessThanOrEqual(1000);
  });
});

describe('CounterCart: bỏ ghế, đổi suất', () => {
  it('bỏ ghế cuối thì nhả lượt giữ', async () => {
    const { cart, mine, req, holding } = setup();
    await holding(A1, A2);
    const p = cart.unselect('a2');
    expect(mine()).toEqual(['a1']);
    (await req('DELETE', `${H1}/seats/a2`)).flush(hold(['a1']));
    await p;
    const p2 = cart.unselect('a1');
    (await req('DELETE', H1)).flush(null, { status: 204, statusText: 'No Content' });
    await p2;
    expect(mine()).toEqual([]);
    expect(cart.expiresAt()).toBeUndefined();
    expect(saved()).toBeNull();
    // chọn lại thì tạo lượt giữ mới
    const p3 = cart.select([A1]);
    (await req('POST', HOLDS)).flush(hold(['a1'], { holdId: 'h2' }));
    await p3;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h2' });
  });

  it('bỏ ghế đang nằm trong lời gọi chưa về', async () => {
    const { cart, mine, req, resync } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    const p = cart.unselect('a1');
    expect(mine()).toEqual(['a2']);
    create.flush(hold(['a1', 'a2']));
    const del = await req('DELETE', `${H1}/seats/a1`);
    expect(mine()).toEqual(['a2']);
    del.flush(hold(['a2']));
    await p;
    expect(mine()).toEqual(['a2']);
  });

  it('bỏ ghế trong lúc chờ rồi gặp 409: gửi lại không kèm ghế đã bỏ', async () => {
    const { cart, mine, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2, A3]);
    const create = await req('POST', HOLDS);
    const p = cart.unselect('a3');
    refuse(create, lost('a2'));
    const again = await req('POST', HOLDS);
    expect(again.request.body).toEqual({ showtimeId: 's1', seatIds: ['a1'], holdId: CODE });
    again.flush(hold(['a1']));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1']);
  });

  it('chọn rồi bỏ khi chưa gửi thì không gọi server', async () => {
    const { cart, mine, req, holding, quiet } = setup();
    await holding(A1);
    void cart.select([A2]);
    const busy = await req('POST', `${H1}/seats`);
    void cart.select([A3]);
    const p = cart.unselect('a3');
    busy.flush(hold(['a1', 'a2']));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
  });

  it('bỏ rồi chọn lại khi chưa gửi thì không gọi server', async () => {
    const { cart, mine, req, holding, quiet } = setup();
    await holding(A1, A2);
    void cart.select([A3]);
    const busy = await req('POST', `${H1}/seats`);
    void cart.unselect('a2');
    const p = cart.select([A2]);
    busy.flush(hold(['a1', 'a2', 'a3']));
    await p;
    await quiet();
    expect(mine()).toEqual(['a1', 'a2', 'a3']);
  });

  it('mất mạng khi bỏ ghế: ghế về lại giỏ, lần sau đọc lại lượt giữ', async () => {
    const { cart, mine, req, holding } = setup();
    await holding(A1, A2);
    const p = cart.unselect('a2');
    offline(await req('DELETE', `${H1}/seats/a2`));
    await p;
    expect(mine()).toEqual(['a1', 'a2']);
    // thật ra server đã bỏ a2: bỏ tiếp a1 là bỏ ghế cuối
    const p2 = cart.unselect('a1');
    (await req('GET', H1)).flush(hold(['a1']));
    (await req('DELETE', H1)).flush(null);
    await p2;
    expect(mine()).toEqual([]);
    expect(saved()).toBeNull();
  });

  it('nhả ghế cuối mất phản hồi mà server đã nhả: chọn tiếp thì tạo lượt giữ mới', async () => {
    const { cart, mine, req, holding } = setup();
    await holding(A1);
    const p = cart.unselect('a1');
    offline(await req('DELETE', H1));
    await p;
    const p2 = cart.select([A2]);
    (await req('GET', H1)).flush(hold([], { status: 'RELEASED' }));
    const create = await req('POST', HOLDS);
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'], holdId: CODE });
    create.flush(hold(['a2'], { holdId: 'h2' }));
    await p2;
    expect(mine()).toEqual(['a2']);
    expect(cart.expired()).toBe(false);
  });

  it('bỏ chọn tất cả: nhả lượt giữ, đóng hộp thoại hết giờ', async () => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1, A2);
    cart.expire();
    expect(cart.expired()).toBe(true);
    const p = cart.clear();
    expect(saved()).toBeNull(); // xoá ngay, không chờ hàng đợi
    expect(mine()).toEqual([]);
    expect(cart.expired()).toBe(false);
    expect(cart.expiresAt()).toBeUndefined();
    refuse(await req('DELETE', H1), [404, 'HOLD_NOT_FOUND']);
    await p;
    expect(saved()).toBeNull();
    expect(messages()).toEqual([]);
  });

  it('đổi suất khi lượt giữ chưa tạo xong: nhả lượt giữ đó, giỏ mới sạch', async () => {
    const { cart, mine, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    cart.leave();
    const p = cart.init('s2', vi.fn());
    const p2 = cart.select([A5]);
    expect(mine()).toEqual(['a5']);
    create.flush(hold(['a1']));
    const release = await req('DELETE', H1);
    expect(mine()).toEqual(['a5']);
    expect(cart.expiresAt()).toBeUndefined();
    expect(saved()).toBeNull();
    release.flush(null);
    expect(await p).toBeNull();
    const next = await req('POST', HOLDS);
    expect(next.request.body).toEqual({ showtimeId: 's2', seatIds: ['a5'], holdId: CODE });
    next.flush(hold(['a5'], { holdId: 'h2' }));
    await p2;
    await quiet();
    expect(mine()).toEqual(['a5']);
    expect(saved()).toEqual({ showtimeId: 's2', holdId: 'h2' });
  });

  it('rời suất khi còn lần bấm chưa gửi: chỉ nhả cả lượt giữ', async () => {
    const { cart, req, holding, quiet } = setup();
    await holding(A1, A2);
    void cart.select([A3]);
    const add = await req('POST', `${H1}/seats`);
    void cart.unselect('a1');
    cart.leave();
    add.flush(hold(['a1', 'a2', 'a3']));
    (await req('DELETE', H1)).flush(null);
    await quiet();
  });

  it('giỏ trống: bỏ chọn đóng hộp thoại, không gọi server', async () => {
    const { cart, resync, quiet } = setup();
    await cart.init('s1', resync);
    cart.expire();
    await cart.clear();
    expect(cart.expired()).toBe(false);
    await quiet();
  });

  it('mở suất khác mà quên leave: lượt giữ về muộn vẫn được nhả', async () => {
    const { cart, mine, req, resync, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.init('s2', vi.fn());
    create.flush(hold(['a1']));
    (await req('GET', H1)).flush(hold(['a1']));
    (await req('DELETE', H1)).flush(null);
    expect(await p).toBeNull();
    await quiet();
    expect(mine()).toEqual([]);
    expect(saved()).toBeNull();
  });

  it('409 của suất cũ không báo lên suất mới', async () => {
    const { cart, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    cart.leave();
    const p = cart.init('s2', vi.fn());
    refuse(create, lost('a2'));
    await p;
    await quiet();
    expect(cart.taken().size).toBe(0);
    expect(messages()).toEqual([]);
    expect(resync).not.toHaveBeenCalled();
  });
});

describe('CounterCart: xác nhận', () => {
  it('xác nhận chờ giữ ghế xong', async () => {
    const { cart, ctrl, mine, req, resync } = setup();
    await cart.init('s1', resync);
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.confirm('CASH');
    expect(cart.confirming()).toBe(true);
    await settle();
    ctrl.expectNone(SELL);
    create.flush(hold(['a1']));
    const sell = await req('POST', SELL);
    expect(sell.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    expect(cart.confirming()).toBe(true);
    sell.flush(ORDER, { status: 201, statusText: 'Created' });
    expect(await p).toEqual(ORDER);
    expect(cart.confirming()).toBe(false);
    // giỏ trống: đồng hồ không chạy tiếp, chọn ghế là lượt giữ mới
    expect(mine()).toEqual([]);
    expect(cart.expiresAt()).toBeUndefined();
  });

  it('không có ghế thì không gửi', async () => {
    const { cart, quiet, resync, req } = setup();
    await cart.init('s1', resync);
    expect(await cart.confirm('CASH')).toBeNull();
    void cart.select([A1]);
    const create = await req('POST', HOLDS);
    const p = cart.confirm('CASH');
    refuse(create, lost('a1'));
    expect(await p).toBeNull();
    await quiet();
    expect(cart.confirming()).toBe(false);
  });

  it('ghế trong giỏ đổi trong lúc chờ thì chưa thu tiền', async () => {
    const { cart, mine, req, resync, messages, quiet } = setup();
    await cart.init('s1', resync);
    void cart.select([A1, A2]);
    const create = await req('POST', HOLDS);
    const p = cart.confirm('CASH');
    refuse(create, lost('a2'));
    (await req('POST', HOLDS)).flush(hold(['a1']));
    expect(await p).toBeNull();
    await quiet();
    expect(mine()).toEqual(['a1']);
    expect(messages()).toEqual(['Ghế A2 vừa có người khác chọn', 'Giỏ vừa thay đổi nên chưa thu tiền. Bạn kiểm tra tổng tiền rồi bấm Xác nhận lại nhé.']);
    const p2 = cart.confirm('CASH');
    (await req('POST', SELL)).flush(ORDER);
    expect(await p2).toEqual(ORDER);
  });

  it('thêm ghế mất phản hồi thì đọc lại lượt giữ trước khi thu tiền', async () => {
    const { cart, mine, req, holding, quiet } = setup();
    await holding(A1);
    const p = cart.select([A2]);
    offline(await req('POST', `${H1}/seats`));
    await p;
    expect(mine()).toEqual(['a1']);
    const p2 = cart.confirm('CASH');
    // server đã nhận a2: bán luôn thì khách trả thiếu một ghế
    (await req('GET', H1)).flush(hold(['a1', 'a2']));
    expect(await p2).toBeNull();
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
  });

  it('chưa đọc lại được lượt giữ thì chưa thu tiền', async () => {
    const { cart, req, holding, quiet, messages } = setup();
    await holding(A1);
    const p = cart.select([A2]);
    offline(await req('POST', `${H1}/seats`));
    await p;
    const p2 = cart.confirm('CASH');
    offline(await req('GET', H1));
    expect(await p2).toBeNull();
    await quiet();
    expect(cart.unsure()).toBe(false);
    expect(messages()).toHaveLength(2);
  });

  it('bấm xác nhận hai lần chỉ gửi một request', async () => {
    const { cart, req, holding, quiet } = setup();
    await holding(A1);
    const first = cart.confirm('CASH');
    const second = cart.confirm('CASH');
    const sell = await req('POST', SELL);
    expect(await second).toBeNull();
    sell.flush(ORDER);
    expect(await first).toEqual(ORDER);
    await quiet();
  });

  it('đang thu tiền thì không đổi được giỏ', async () => {
    const { cart, mine, req, holding, quiet } = setup();
    await holding(A1, A2);
    const p = cart.confirm('CARD');
    const sell = await req('POST', SELL);
    expect(sell.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CARD' });
    expect(cart.locked()).toBe(true);
    void cart.select([A3]);
    void cart.unselect('a1');
    void cart.clear();
    cart.leave();
    cart.restart();
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
    sell.flush(ORDER);
    await p;
    expect(cart.locked()).toBe(false);
  });

  it('mất phản hồi thì khoá giỏ, bấm lại cùng lượt giữ', async () => {
    const { cart, mine, req, quiet, lostReply } = setup();
    await lostReply(A1, A2);
    expect(cart.unsure()).toBe(true);
    expect(cart.confirming()).toBe(false);
    void cart.clear();
    void cart.unselect('a1');
    void cart.select([A3]);
    cart.leave();
    await quiet();
    expect(mine()).toEqual(['a1', 'a2']);
    expect(saved()).toEqual(unsureAt('a1', 'a2'));
    const p = cart.confirm('CASH');
    const again = await req('POST', SELL);
    expect(again.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    again.flush(ORDER);
    expect(await p).toEqual(ORDER);
    expect(cart.unsure()).toBe(false);
    // đơn còn đang hiện: tải lại trang vẫn phải tìm được
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('server không trả lời trong 20 giây cũng là chưa rõ kết quả', async () => {
    const { cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    await req('POST', SELL);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await p).toBeNull();
    expect(cart.unsure()).toBe(true);
  });

  it.each([
    ['502', (r: TestRequest) => r.flush('<html>', { status: 502, statusText: 'Bad Gateway' })],
    ['201 nhưng thân bị cụt', (r: TestRequest) => r.error(new ProgressEvent('error'), { status: 201, statusText: 'Created' })],
  ])('server trả %s: chưa rõ kết quả nên khoá giỏ', async (_name, reply) => {
    const { cart, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    reply(await req('POST', SELL));
    expect(await p).toBeNull();
    expect(cart.unsure()).toBe(true);
    expect(messages()).toEqual([]);
  });

  it.each<Err>([
    [400, 'VALIDATION_FAILED'],
    [401, 'SESSION_EXPIRED'],
    [403, 'HOLD_FORBIDDEN'],
  ])('server từ chối rõ ràng (%i) thì mở khoá giỏ', async (...err) => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), err);
    expect(await p).toBeNull();
    expect(cart.locked()).toBe(false);
    expect(messages()).toEqual(['Lỗi từ máy chủ']);
    const p2 = cart.clear();
    (await req('DELETE', H1)).flush(null);
    await p2;
    expect(mine()).toEqual([]);
  });

  it.each<Err>([
    [401, 'SESSION_EXPIRED'],
    [403, 'HOLD_FORBIDDEN'],
    [429, 'HTTP_429'],
  ])('chưa rõ kết quả mà bấm lại bị %i thì vẫn khoá', async (...err) => {
    const { cart, req, lostReply, messages } = setup();
    await lostReply(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), err);
    expect(await p).toBeNull();
    expect(cart.unsure()).toBe(true);
    expect(messages()).toEqual(['Lỗi từ máy chủ']);
    expect(saved()).toEqual(unsureAt('a1'));
  });

  it('chưa rõ kết quả, bấm lại báo hết hạn: đơn chưa tạo, mở hộp thoại hết giờ, vẫn dặn đừng thu lần hai', async () => {
    const { cart, mine, req, lostReply, toasts } = setup();
    await lostReply(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), [410, 'HOLD_EXPIRED']);
    (await req('GET', H1)).flush(hold([], { status: 'EXPIRED' }));
    expect(await p).toBeNull();
    expect([cart.unsure(), cart.expired()]).toEqual([false, true]);
    const p2 = cart.clear();
    (await req('DELETE', H1)).flush(null);
    await p2;
    expect([mine(), cart.expired()]).toEqual([[], false]);
    // bỏ giỏ rồi vẫn còn, tới khi bấm đóng hoặc bán xong đơn kế
    expect(toasts().map((t) => [t.message, t.duration])).toEqual([[STILL_PAID, 0]]);
  });

  it('lần thu đầu tiên bị từ chối thì không dặn gì về lần thu trước', async () => {
    const { cart, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), [410, 'HOLD_EXPIRED']);
    expect(await p).toBeNull();
    expect([cart.expired(), messages()]).toEqual([true, []]);
  });

  it.each<Err>([
    [400, 'VALIDATION_FAILED'],
    [404, 'HOLD_NOT_FOUND'],
    [409, 'SALES_CLOSED'],
  ])('chưa rõ kết quả mà server trả lời dứt khoát (%i %s) thì mở khoá, dặn đừng thu lần hai', async (...err) => {
    const { cart, mine, req, lostReply, messages } = setup();
    await lostReply(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), err);
    if (err[1] === 'SALES_CLOSED') (await req('GET', H1)).flush(hold(['a1']));
    expect(await p).toBeNull();
    expect(cart.locked()).toBe(false);
    expect(mine()).toEqual(['a1']);
    expect(cart.expired()).toBe(err[1] === 'HOLD_NOT_FOUND');
    expect(messages()).toContain(STILL_PAID);
  });

  it.each<Err>([
    [410, 'HOLD_EXPIRED'],
    [409, 'SALES_CLOSED'],
  ])('chưa rõ kết quả, đơn đã bán rồi bị hủy: server báo %i %s nhưng không được coi là chưa bán', async (...err) => {
    const { cart, mine, req, lostReply, messages } = setup();
    await lostReply(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), err);
    (await req('GET', H1)).flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: { ...ORDER, status: 'REFUNDED' }, events: [] });
    expect(await p).toBeNull();
    expect([cart.locked(), cart.expired(), cart.salesClosed(), mine(), saved(), messages()]).toEqual([false, false, false, [], null, [VOIDED]]);
  });

  it('chưa rõ kết quả, bấm lại báo hết hạn mà không hỏi được lượt giữ: vẫn là chưa rõ', async () => {
    const { cart, mine, req, lostReply } = setup();
    await lostReply(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), [410, 'HOLD_EXPIRED']);
    offline(await req('GET', H1));
    expect(await p).toBeNull();
    expect([cart.unsure(), cart.expired(), mine(), saved()]).toEqual([true, false, ['a1'], unsureAt('a1')]);
  });

  it('suất ngừng bán khi xác nhận', async () => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), [409, 'SALES_CLOSED', {}, 'Suất chiếu đã ngừng bán']);
    expect(await p).toBeNull();
    expect(cart.salesClosed()).toBe(true);
    expect(messages()).toEqual(['Suất chiếu đã ngừng bán']);
    // vẫn đóng sau khi bỏ chọn
    const p2 = cart.clear();
    (await req('DELETE', H1)).flush(null);
    await p2;
    expect([mine(), cart.salesClosed()]).toEqual([[], true]);
  });

  it('ghế không còn giữ được khi xác nhận thì bỏ giỏ', async () => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), [409, 'SEAT_UNAVAILABLE', {}, 'Ghế không còn giữ được']);
    expect(await p).toBeNull();
    (await req('DELETE', H1)).flush(null);
    await settle();
    expect(mine()).toEqual([]);
    expect(messages()).toEqual(['Ghế không còn giữ được']);
    expect(saved()).toBeNull();
    expect([cart.locked(), cart.busy()]).toEqual([false, false]);
  });

  it('kết quả thu tiền của suất cũ không đè lên giỏ của suất mới', async () => {
    const { cart, mine, req, holding, messages } = setup();
    await holding(A1);
    void cart.confirm('CASH');
    const sell = await req('POST', SELL);
    const p = cart.init('s2', vi.fn());
    refuse(sell, [409, 'SEAT_UNAVAILABLE', {}, 'Ghế không còn giữ được']);
    (await req('GET', H1)).flush(hold(['a1']));
    (await req('DELETE', H1)).flush(null);
    expect(await p).toBeNull();
    const p2 = cart.select([A5]);
    const next = await req('POST', HOLDS);
    expect(next.request.body).toEqual({ showtimeId: 's2', seatIds: ['a5'], holdId: CODE });
    next.flush(hold(['a5'], { holdId: 'h2' }));
    await p2;
    expect(mine()).toEqual(['a5']);
    expect(messages()).toEqual([RELEASED]);
  });
});

describe('CounterCart: hết giờ', () => {
  it('hết giờ khi chưa rõ kết quả không mở hộp thoại', async () => {
    const { cart, req, lostReply } = setup();
    await lostReply(A1);
    vi.setSystemTime(new Date('2026-12-12T12:41:00Z'));
    cart.expire();
    expect(cart.expired()).toBe(false);
    const p = cart.confirm('CASH');
    const again = await req('POST', SELL);
    cart.expire();
    expect(cart.expired()).toBe(false);
    again.flush(ORDER);
    expect(await p).toEqual(ORDER);
    expect(cart.expired()).toBe(false);
  });

  it('hết giờ đúng lúc đang thu tiền mà bị từ chối thì mở hộp thoại sau đó', async () => {
    const { cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    const sell = await req('POST', SELL);
    vi.setSystemTime(new Date('2026-12-12T12:40:01Z'));
    cart.expire(); // HoldTimer chỉ báo một lần cho mỗi mốc
    expect(cart.expired()).toBe(false);
    refuse(sell, [401, 'SESSION_EXPIRED']);
    await p;
    expect(cart.expired()).toBe(true);
  });
});

describe('CounterCart: tải lại trang', () => {
  const reload = async (saveAs = 's1') => {
    const t = setup();
    save(saveAs);
    const p = t.cart.init('s1', t.resync);
    return { ...t, p, get: await t.req('GET', H1) };
  };

  it('khôi phục lượt giữ', async () => {
    const { cart, mine, req, p, get } = await reload();
    expect(cart.busy()).toBe(true);
    get.flush(hold(['a1', 'a2']));
    expect(await p).toBeNull();
    expect(mine()).toEqual(['a1', 'a2']);
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
    expect(cart.busy()).toBe(false);
    const p2 = cart.select([A3]);
    (await req('POST', `${H1}/seats`)).flush(hold(['a1', 'a2', 'a3']));
    await p2;
    expect(mine()).toEqual(['a1', 'a2', 'a3']);
  });

  it('tải lại sau khi đơn đã tạo', async () => {
    const { cart, mine, req, p, get } = await reload();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual(ORDER);
    expect(mine()).toEqual([]);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    expect(cart.locked()).toBe(false);
  });

  it.each<OrderView['status']>(['REFUNDED', 'REFUND_PENDING'])('đơn đã bị hủy (%s) thì không coi là vừa bán xong: nói rõ, bỏ bản lưu', async (status) => {
    const { cart, resync, mine, req, p, get, messages, quiet } = await reload();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: { ...ORDER, status }, events: [] });
    expect(await p).toBeNull();
    expect([saved(), messages(), cart.pending(), cart.locked(), mine()]).toEqual([null, [VOIDED], false, false, []]);
    // mở lại suất không hỏi, không báo lần nữa
    expect(await cart.init('s1', resync)).toBeNull();
    await quiet();
    expect(messages()).toHaveLength(1);
  });

  it('đơn đã bị hủy, tìm thấy muộn lúc chọn ghế: không hiện đơn đó, ghế vừa bấm vẫn giữ được', async () => {
    const { cart, mine, req, p, get, messages } = await reload();
    offline(get);
    await p;
    const p2 = cart.select([A3]);
    (await req('GET', H1)).flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: { ...ORDER, status: 'REFUNDED' }, events: [] });
    (await req('POST', HOLDS)).flush(hold(['a3'], { holdId: 'h2' }));
    await p2;
    expect([cart.recovered(), mine(), messages().at(-1)]).toEqual([null, ['a3'], VOIDED]);
  });

  it('suất đang mở khác suất của đơn vẫn trả đơn', async () => {
    const { req, p, get } = await reload('s9');
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual(ORDER);
    expect(saved()).toEqual({ showtimeId: 's9', holdId: 'h1' });
  });

  it('lượt giữ của suất khác thì nhả và nói', async () => {
    const { cart, mine, req, p, get, messages } = await reload('s9');
    get.flush(hold(['a1']));
    (await req('DELETE', H1)).flush(null);
    expect(await p).toBeNull();
    expect(messages()).toEqual([RELEASED]);
    expect(mine()).toEqual([]);
    expect(cart.expiresAt()).toBeUndefined();
    expect(saved()).toBeNull();
  });

  it('rời suất khi đang khôi phục: nhả lượt giữ vừa nhận lại', async () => {
    const { cart, mine, req, p, get, quiet } = await reload();
    cart.leave();
    get.flush(hold(['a1']));
    expect(await p).toBeNull();
    (await req('DELETE', H1)).flush(null);
    await quiet();
    expect(mine()).toEqual([]);
    expect(saved()).toBeNull();
  });

  it('đổi suất khi đang tìm lại đơn đã thu: suất mới nhận đơn đó', async () => {
    const { cart, req, p, get } = await reload();
    get.flush(SOLD);
    const first = await req('GET', `${B}/admin/orders/o1`);
    cart.leave();
    const p2 = cart.init('s2', vi.fn());
    first.flush({ order: ORDER, events: [] });
    expect(await p).toBeNull();
    (await req('GET', H1)).flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p2).toEqual(ORDER);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('đổi suất rồi quay lại khi đang khôi phục: không nhả lượt giữ của suất đó', async () => {
    const { cart, mine, req, p, get, quiet } = await reload('s9');
    const p2 = cart.init('s9', vi.fn());
    get.flush(hold(['a1']));
    expect(await p).toBeNull();
    (await req('GET', H1)).flush(hold(['a1']));
    expect(await p2).toBeNull();
    await quiet();
    expect(mine()).toEqual(['a1']);
  });

  it.each<Err>([
    [403, 'HOLD_FORBIDDEN'],
    [404, 'HOLD_NOT_FOUND'],
  ])('lượt giữ của người khác thì bỏ (%i)', async (...err) => {
    const { mine, p, get, messages, quiet } = await reload();
    refuse(get, err);
    expect(await p).toBeNull();
    await quiet();
    expect(saved()).toBeNull();
    expect(mine()).toEqual([]);
    expect(messages()).toEqual([]);
  });

  it.each<[string, string[] | null]>([
    ['server chưa từng nhận: quầy trống, không báo hết giờ', null],
    ['server đã giữ: ghế còn nguyên', ['a1']],
  ])('tải lại khi lời gọi tạo chưa về, %s', async (_name, held) => {
    const old = setup();
    await old.cart.init('s1', old.resync);
    void old.cart.select([A1]);
    const id = codeOf(await old.req('POST', HOLDS));
    TestBed.resetTestingModule();

    const { cart, mine, req, resync, messages, quiet } = setup();
    const p = cart.init('s1', resync);
    const get = await req('GET', at(id));
    if (held) get.flush(hold(held, { holdId: id }));
    else refuse(get, [404, 'HOLD_NOT_FOUND']);
    expect(await p).toBeNull();
    await quiet();
    expect([mine(), cart.expired(), messages()]).toEqual([held ?? [], false, []]);
    expect(saved()).toEqual(held && { showtimeId: 's1', holdId: id });
  });

  it.each([
    ['EXPIRED', [LAPSED]],
    // đã nhả ở chỗ khác (đăng xuất, tab chép): không phải hết giờ
    ['RELEASED', []],
  ] as const)('lượt giữ không còn (%s) thì bỏ, hết giờ thì nói', async (status, said) => {
    const { cart, p, get, messages, quiet } = await reload();
    get.flush(hold([], { status }));
    expect(await p).toBeNull();
    await quiet();
    expect(saved()).toBeNull();
    expect(cart.expired()).toBe(false);
    expect(messages()).toEqual(said);
  });

  it('mất mạng: giữ bản lưu, báo lỗi, chọn ghế thì kiểm tra lại trước', async () => {
    const { cart, mine, req, p, get, messages } = await reload();
    offline(get);
    expect(await p).toBeNull();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    expect(messages()[0]).toContain('Mất kết nối mạng');
    const p2 = cart.select([A3]);
    (await req('GET', H1)).flush(hold(['a1']));
    const add = await req('POST', `${H1}/seats`);
    expect(add.request.body).toEqual({ seatIds: ['a3'] });
    add.flush(hold(['a1', 'a3']));
    await p2;
    expect(mine()).toEqual(['a1', 'a3']);
  });

  it('mất mạng khi lấy đơn đã thu: chọn ghế thì ra đơn đó, không tạo lượt giữ mới', async () => {
    const { cart, mine, req, p, get, quiet } = await reload();
    get.flush(SOLD);
    offline(await req('GET', `${B}/admin/orders/o1`));
    expect(await p).toBeNull();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    // Esc khi giỏ trống không được xoá bản lưu
    await cart.clear();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    const p2 = cart.select([A3]);
    (await req('GET', H1)).flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    await p2;
    await quiet();
    expect(cart.recovered()).toEqual(ORDER);
    expect(mine()).toEqual([]);
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    cart.restart();
    expect([cart.recovered(), saved()]).toEqual([null, null]);
  });

  it('bấm ghế khi đang tìm lại đơn đã thu: ra đơn, không giữ ghế ngầm phía sau', async () => {
    const { cart, mine, req, p, get, quiet } = await reload();
    const p2 = cart.select([A3]);
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual(ORDER);
    await p2;
    await quiet();
    expect([mine(), saved()]).toEqual([[], { showtimeId: 's1', holdId: 'h1' }]);
  });

  it('rời trang khi đang thu tiền: giữ bản lưu để lần sau vào còn thấy đơn', async () => {
    const { page, cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    const sell = await req('POST', SELL);
    cart.leave();
    page.destroy();
    sell.flush(ORDER);
    await p;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('đơn vừa thu: rời trang thì giữ bản lưu, chọn ghế cho khách sau thì thôi', async () => {
    const { cart, req, holding, quiet } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    (await req('POST', SELL)).flush(ORDER);
    await p;
    cart.leave();
    await quiet();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    const p2 = cart.select([A2]);
    expect(saved()).toBeNull();
    (await req('POST', HOLDS)).flush(hold(['a2'], { holdId: 'h2' }));
    await p2;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h2' });
  });

  it('trình duyệt chặn storage: vẫn bán được', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('chặn');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('chặn');
    });
    const { cart, mine, req, holding } = setup();
    await holding(A1);
    expect(mine()).toEqual(['a1']);
    const p = cart.confirm('CASH');
    (await req('POST', SELL)).flush(ORDER);
    expect(await p).toEqual(ORDER);
  });
});

describe('CounterCart: tìm lại khách đang dở trước khi mở suất', () => {
  const start = async () => {
    const t = setup();
    save('s1');
    const p = t.cart.recover();
    return { ...t, p, get: await t.req('GET', H1) };
  };

  it('không có bản lưu thì không hỏi server', async () => {
    const { cart, quiet } = setup();
    expect(await cart.recover()).toEqual({});
    await quiet();
  });

  it('đơn đã thu: trả đơn, mở suất nào cũng không hỏi lại', async () => {
    const { cart, resync, req, p, get, quiet } = await start();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual({ order: ORDER });
    expect(await cart.init('s2', resync)).toBeNull();
    await quiet();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('đơn đã thu mà bị hủy: không trả đơn, không ép mở lại suất đó', async () => {
    const { req, p, get, messages } = await start();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: { ...ORDER, status: 'REFUNDED' }, events: [] });
    expect(await p).toEqual({});
    expect([saved(), messages()]).toEqual([null, [VOIDED]]);
  });

  it('còn giữ ghế: trả suất cần mở lại, mở đúng suất đó thì nhận lại ghế mà không hỏi lần hai', async () => {
    const { cart, resync, mine, p, get, quiet } = await start();
    get.flush(hold(['a1']));
    expect(await p).toEqual({ showtimeId: 's1' });
    expect(await cart.init('s1', resync)).toBeNull();
    await quiet();
    expect(mine()).toEqual(['a1']);
  });

  it('còn giữ ghế mà mở suất khác thì nhả', async () => {
    const { cart, resync, mine, req, p, get } = await start();
    get.flush(hold(['a1']));
    await p;
    const p2 = cart.init('s2', resync);
    (await req('DELETE', H1)).flush(null);
    expect(await p2).toBeNull();
    expect([mine(), saved()]).toEqual([[], null]);
  });

  it('hỏi lại lần nữa thì theo câu trả lời mới của server', async () => {
    const { cart, req, p, get, messages } = await start();
    get.flush(hold(['a1']));
    await p;
    const p2 = cart.recover();
    (await req('GET', H1)).flush(hold([], { status: 'EXPIRED' }));
    expect(await p2).toEqual({});
    expect([saved(), messages()]).toEqual([null, [LAPSED]]);
  });

  it('mất mạng: báo lỗi, giữ bản lưu, mở đúng suất đó thì hỏi lại', async () => {
    const { cart, resync, mine, req, p, get, messages } = await start();
    offline(get);
    expect(await p).toEqual({ showtimeId: 's1' });
    expect(messages()[0]).toContain('Mất kết nối mạng');
    expect([cart.pending(), saved()]).toEqual([true, { showtimeId: 's1', holdId: 'h1' }]);
    const p2 = cart.init('s1', resync);
    (await req('GET', H1)).flush(hold(['a1']));
    await p2;
    expect([cart.pending(), mine()]).toEqual([false, ['a1']]);
  });
});

describe('CounterCart: chưa rõ đã thu tiền còn nhớ tới lần mở sau', () => {
  const DUE = { showtimeId: 's1', holdId: 'h1', unsure: { method: 'CASH', given: 200000, seats: ['a1'], show: SHOW } };
  /** Trang cũ mất phản hồi lúc thu tiền rồi đóng; mở giỏ mới ở cùng suất. */
  const back = async (showtimeId = 's1') => {
    sessionStorage.setItem(KEY, JSON.stringify(DUE));
    const t = setup();
    const p = t.cart.init(showtimeId, t.resync);
    return { ...t, p, get: await t.req('GET', H1) };
  };
  const signIn = async (id: string) => {
    const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', false);
    TestBed.inject(HttpTestingController).expectOne(`${AUTH}/login`).flush(tokens(1, { id }));
    await login;
  };

  it('dấu chưa rõ nằm trong bản lưu từ trước khi gửi; thu xong thì hết', async () => {
    const { cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH', 200000, SHOW);
    const sell = await req('POST', SELL);
    expect([saved(), cart.unsure()]).toEqual([DUE, false]);
    sell.flush(ORDER);
    await p;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it.each<Err>([
    [400, 'VALIDATION_FAILED'],
    [401, 'SESSION_EXPIRED'],
    [410, 'HOLD_EXPIRED'],
  ])('server từ chối rõ ràng (%i) thì hết dấu', async (...err) => {
    const { cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    refuse(await req('POST', SELL), err);
    await p;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('rời trang lúc đang gửi rồi bị từ chối: hết dấu dù không còn ai xem', async () => {
    const { page, cart, req, holding } = setup();
    await holding(A1);
    const p = cart.confirm('CASH');
    const sell = await req('POST', SELL);
    cart.leave();
    page.destroy();
    refuse(sell, [409, 'SALES_CLOSED']);
    await p;
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('mở lại, ghế còn giữ: vẫn chưa rõ ngay từ đầu, khóa giỏ, không nhả; bấm lại đúng lượt giữ đó', async () => {
    const { cart, mine, req, p, get, quiet } = await back();
    const state = () => [cart.unsure(), cart.locked(), mine(), cart.payment()?.method, cart.payment()?.given];
    expect(state()).toEqual([true, true, ['a1'], 'CASH', 200000]);
    get.flush(hold(['a1']));
    expect(await p).toBeNull();
    expect(state()).toEqual([true, true, ['a1'], 'CASH', 200000]);
    expect(cart.expiresAt()).toBe(Date.parse(EXP));
    void cart.clear();
    void cart.unselect('a1');
    void cart.select([A2]);
    cart.leave();
    await quiet();
    expect(saved()).toEqual(DUE);
    const p2 = cart.confirm('CASH', 200000);
    const again = await req('POST', SELL);
    expect(again.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    again.flush(ORDER);
    expect(await p2).toEqual(ORDER);
    expect([cart.unsure(), mine(), saved()]).toEqual([false, [], { showtimeId: 's1', holdId: 'h1' }]);
  });

  it('mở lại lúc mất mạng: vẫn chưa rõ, bấm lại được mà không cần hỏi lượt giữ', async () => {
    const { cart, mine, req, p, get } = await back();
    offline(get);
    await p;
    expect([cart.unsure(), cart.pending(), mine(), saved()]).toEqual([true, true, ['a1'], DUE]);
    const p2 = cart.confirm('CASH', 200000);
    (await req('POST', SELL)).flush(ORDER);
    expect(await p2).toEqual(ORDER);
  });

  it('server đã ghi đơn: ra đơn, hết chưa rõ', async () => {
    const { cart, mine, req, p, get, messages } = await back();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual(ORDER);
    expect([cart.locked(), mine(), saved(), messages()]).toEqual([false, [], { showtimeId: 's1', holdId: 'h1' }, []]);
  });

  it('hết hạn đúng lúc đơn vừa ghi: có mã đơn là đã bán', async () => {
    const { req, p, get } = await back();
    get.flush(hold([], { status: 'EXPIRED', orderId: 'o1' }));
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: ORDER, events: [] });
    expect(await p).toEqual(ORDER);
  });

  it('đơn đã ghi rồi bị hủy: nói rõ, mở khóa', async () => {
    const { cart, mine, req, p, get, messages } = await back();
    get.flush(SOLD);
    (await req('GET', `${B}/admin/orders/o1`)).flush({ order: { ...ORDER, status: 'REFUNDED' }, events: [] });
    expect(await p).toBeNull();
    expect([cart.locked(), mine(), saved(), messages()]).toEqual([false, [], null, [VOIDED]]);
  });

  it.each<[string, (r: TestRequest) => void]>([
    ['hết hạn', (r) => r.flush(hold([], { status: 'EXPIRED' }))],
    ['đã nhả ở tab khác', (r) => r.flush(hold([], { status: 'RELEASED' }))],
    ['không có lượt giữ này', (r) => refuse(r, [404, 'HOLD_NOT_FOUND'])],
  ])('chắc chắn chưa thành đơn (%s): hết chưa rõ, dặn đừng thu lần hai cho tới khi bấm đóng', async (_name, reply) => {
    const { cart, mine, p, get, toasts, quiet } = await back();
    reply(get);
    expect(await p).toBeNull();
    await quiet();
    expect([cart.locked(), mine(), saved()]).toEqual([false, [], null]);
    expect(toasts().map((t) => [t.message, t.duration])).toEqual([[NOT_SOLD, 0]]);
  });

  it('lời dặn đừng thu lần hai hết khi bán xong đơn kế, không dính sang khách sau', async () => {
    const { cart, req, p, get, messages } = await back();
    get.flush(hold([], { status: 'EXPIRED' }));
    await p;
    const p2 = cart.select([A2]);
    (await req('POST', HOLDS)).flush(hold(['a2'], { holdId: 'h2' }));
    await p2;
    expect(messages()).toEqual([NOT_SOLD]);
    const p3 = cart.confirm('CASH', 200000, SHOW);
    (await req('POST', SELL)).flush(ORDER);
    await p3;
    expect(messages()).toEqual([]);
  });

  it('rời trang lúc đang hỏi: không nuốt lời dặn, lần sau mở mới nói', async () => {
    const { page, p, get, messages } = await back();
    page.destroy();
    refuse(get, [404, 'HOLD_NOT_FOUND']);
    await p;
    expect([saved(), messages()]).toEqual([DUE, []]);
  });

  it.each<Err>([
    [403, 'FORBIDDEN'],
    [404, 'HTTP_404'],
    [401, 'SESSION_EXPIRED'],
  ])('lời từ chối không nói gì về lượt giữ (%i %s): vẫn chưa rõ', async (...err) => {
    const { cart, p, get } = await back();
    refuse(get, err);
    await p;
    expect([cart.unsure(), saved()]).toEqual([true, DUE]);
  });

  it('đã thành đơn mà không đọc được đơn: vẫn chưa rõ', async () => {
    const { cart, req, p, get } = await back();
    get.flush(SOLD);
    refuse(await req('GET', `${B}/admin/orders/o1`), [403, 'FORBIDDEN']);
    await p;
    expect([cart.unsure(), saved()]).toEqual([true, DUE]);
  });

  it('lỡ mở suất khác: không nhả, không đè bản lưu, vẫn chưa rõ', async () => {
    const { cart, p, get, quiet } = await back('s2');
    get.flush(hold(['a1']));
    await p;
    await quiet();
    expect([cart.unsure(), saved()]).toEqual([true, DUE]);
  });

  it('người khác đăng nhập: không thấy, không hỏi, không nhả; đúng người quay lại thì còn', async () => {
    const old = setup();
    await signIn('u1');
    await old.lostReply(A1);
    const kept = saved();
    expect(kept).toMatchObject({ holdId: 'h1', unsure: { userId: 'u1' } });

    TestBed.resetTestingModule();
    const other = setup();
    await signIn('u2');
    expect(await other.cart.recover()).toEqual({});
    await other.cart.init('s1', other.resync);
    await other.quiet();
    expect([other.cart.unsure(), other.mine(), other.messages(), saved()]).toEqual([false, [], [], kept]);

    TestBed.resetTestingModule();
    const same = setup();
    await signIn('u1');
    const p = same.cart.init('s1', same.resync);
    expect([same.cart.unsure(), same.mine()]).toEqual([true, ['a1']]);
    (await same.req('GET', H1)).flush(hold(['a1']));
    await p;
  });

  it('đổi người ngay trên trang: bỏ giỏ và đơn của người trước, không nhả hộ', async () => {
    const { cart, mine, quiet, lostReply } = setup();
    await signIn('u1');
    await lostReply(A1);
    await signIn('u2');
    cart.reset();
    expect([cart.unsure(), mine(), cart.expiresAt()]).toEqual([false, [], undefined]);
    await quiet();
    expect(saved()).toMatchObject({ holdId: 'h1', unsure: { userId: 'u1' } });
  });

  it.each([
    ['kiểu cũ, chưa có dấu', { showtimeId: 's1', holdId: 'h1' }],
    ['dấu hỏng', { showtimeId: 's1', holdId: 'h1', unsure: { method: 'CASH' } }],
  ])('bản lưu %s: khôi phục như thường', async (_name, v) => {
    sessionStorage.setItem(KEY, JSON.stringify(v));
    const { cart, mine, req, resync } = setup();
    const p = cart.init('s1', resync);
    (await req('GET', H1)).flush(hold(['a1']));
    await p;
    expect([cart.unsure(), mine()]).toEqual([false, ['a1']]);
  });
});
