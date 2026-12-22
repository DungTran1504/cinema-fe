import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CheckinResult, serverTimeInterceptor } from '@cinema/api-client';
import { GateConfig, GateSession } from './gate-session';

const URL = '/api/v1/booking/checkin';
const LOST = 'Chưa kiểm được vé. Quét lại nhé.';
const NOTE = 'Lần quét trước của máy này bị mất mạng, vé có thể vừa được ghi nhận lúc đó.';
const [A, B] = ['T.r1.ve-a.sig', 'T.r1.ve-b.sig'];
const CONFIG: GateConfig = { showtimeIds: ['s1'], cinemaId: 'c1', tenant: 'Rạp Mây Xanh' };

const found = (result: CheckinResult['result'], p: Partial<CheckinResult> = {}): CheckinResult => ({
  result, seatLabels: ['F7', 'F8'], roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', usedAt: null, cinemaId: 'c1', cinemaName: 'Mây Xanh Quận 1',
  movieTitle: 'Hành Tinh Cuối Cùng', orderCode: '9PUUA8UA', guests: 2, ...p,
});
const OK = found('VALID');
const WRONG = found('WRONG_SHOWTIME', { startsAt: '2026-12-12T14:45:00Z' });
const usedAt = (ms: number) => found('ALREADY_USED', { usedAt: new Date(ms).toISOString() });

const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, message = 'Lỗi từ máy chủ') => r.flush({ code: 'X', message, details: {} }, { status, statusText: String(status) });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let http: HttpTestingController | undefined;

function setup(config: GateConfig | null = CONFIG) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([serverTimeInterceptor])), provideHttpClientTesting()] });
  const page = createEnvironmentInjector([GateSession], TestBed.inject(EnvironmentInjector));
  const gate = page.get(GateSession);
  const checked: boolean[] = [];
  gate.onChecked = (ok) => checked.push(ok);
  if (config) gate.configure(config);
  const ctrl = (http = TestBed.inject(HttpTestingController));
  const sent = () => ctrl.match(URL);
  /** Đúng một request đang chờ. */
  const req = () => ctrl.expectOne(URL);
  const answer = async (body: CheckinResult, r = req()) => {
    r.flush(body);
    await wait(0);
  };
  const fail = async (how: (r: TestRequest) => void, r = req()) => {
    how(r);
    await wait(0);
  };
  /** Giữ mã trước camera: đọc mỗi 120 ms. */
  const hold = async (text: string, ms: number) => {
    for (let t = 0; t < ms; t += 120) {
      gate.seen(text);
      await wait(120);
    }
  };
  /** Quét xong một lượt, đã về lại màn quét. */
  const scan = async (text: string, body: CheckinResult) => {
    gate.seen(text);
    await answer(body);
    await wait(1500);
  };
  return { page, gate, checked, sent, req, answer, fail, hold, scan };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-12T12:24:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  const ctrl = http;
  http = undefined;
  try {
    ctrl?.verify();
  } finally {
    TestBed.resetTestingModule();
  }
});

describe('GateSession: quét', () => {
  it('quét hợp lệ rồi tự về', async () => {
    const { gate, req, answer, checked } = setup();
    gate.seen(A);
    expect(gate.phase()).toBe('checking');
    const r = req();
    expect([r.request.method, r.request.body]).toEqual(['POST', { qr: A, showtimeIds: ['s1'] }]);
    await answer(OK, r);
    expect(gate.phase()).toBe('result');
    expect(gate.view()).toMatchObject({ ok: true, main: 'Phòng 3 · 19:30', seat: 'Ghế F7, F8' });
    expect(gate.recent()).toEqual([{ ok: true, time: '19:24', text: 'Ghế F7, F8 · Phòng 3 · 2 khách' }]);
    expect(checked).toEqual([true]);
    await wait(1499);
    expect(gate.phase()).toBe('result');
    await wait(1);
    expect([gate.phase(), gate.view()]).toEqual(['scanning', null]);
  });

  it('giữ mã trong khung không gửi lại', async () => {
    const { gate, req, hold } = setup();
    gate.seen(A);
    req().flush(OK);
    await wait(120);
    await hold(A, 10_000);
    // HttpTestingController.verify() ở afterEach: không có request thứ hai
    expect([gate.phase(), gate.justSeen(), gate.recent().length]).toEqual(['scanning', true, 1]);
  });

  it('vắng 3 giây rồi quét lại thì gửi, tính từ lần cuối còn thấy', async () => {
    const { gate, hold, sent, req, answer } = setup();
    gate.seen(A);
    await answer(OK);
    await hold(A, 6000);
    await wait(2999 - 120);
    gate.seen(A);
    expect(sent()).toEqual([]);
    await wait(3000);
    expect(gate.justSeen()).toBe(false);
    gate.seen(A);
    await answer(usedAt(Date.now() - 12_000), req());
    expect(gate.view()?.ok).toBe(false);
  });

  it('còn thấy mã trong lúc đang kiểm và đang hiện kết quả cũng tính', async () => {
    const { gate, sent, answer, req } = setup();
    gate.seen(A);
    await wait(2500);
    gate.seen(A);
    const r = req();
    await answer(OK, r);
    await wait(1400);
    gate.seen(A);
    await wait(2900);
    gate.seen(A);
    expect([gate.phase(), sent()]).toEqual(['scanning', []]);
  });

  it('mã khác được nhận ngay', async () => {
    const { gate, scan, req, answer } = setup();
    await scan(A, OK);
    gate.seen(A);
    expect(gate.justSeen()).toBe(true);
    gate.seen(B);
    expect(gate.justSeen()).toBe(false);
    const r = req();
    expect(r.request.body).toEqual({ qr: B, showtimeIds: ['s1'] });
    await answer(OK, r);
  });

  it('hai vé cùng trong khung: vé đã nhận không bị đọc lại thành đã dùng', async () => {
    const { gate, scan, sent } = setup();
    await scan(A, OK);
    gate.seen(A);
    await scan(B, OK);
    for (let i = 0; i < 20; i++) {
      gate.seen(i % 2 ? A : B);
      await wait(120);
    }
    expect([sent(), gate.recent().map((r) => r.ok)]).toEqual([[], [true, true]]);
  });

  it('đang kiểm thì bỏ qua mã khác', async () => {
    const { gate, req, answer, checked } = setup();
    gate.seen(A);
    gate.seen(B);
    const r = req();
    expect(r.request.body).toMatchObject({ qr: A });
    await answer(OK, r);
    gate.seen(B);
    await wait(1500);
    expect(checked).toEqual([true]);
    // xong mới tới vé kia
    gate.seen(B);
    await answer(OK);
    expect(checked).toEqual([true, true]);
  });

  it('10 lượt gần nhất', async () => {
    const { gate, scan } = setup();
    for (let i = 1; i <= 12; i++) await scan(`ve-${i}`, found('VALID', { seatLabels: [`F${i}`], guests: 1 }));
    expect(gate.recent().map((r) => r.text)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((i) => `Ghế F${i} · Phòng 3`));
  });

  it('tạm dừng thì không nhận mã, vẫn nhớ mã còn trong khung', async () => {
    const { gate, scan, hold, sent, answer } = setup();
    await scan(A, OK);
    gate.paused.set(true);
    await hold(A, 6000);
    gate.seen(B);
    expect([sent(), gate.justSeen()]).toEqual([[], false]);
    gate.paused.set(false);
    gate.seen(A);
    expect(sent()).toEqual([]);
    gate.seen(B);
    await answer(OK);
  });

  it('giờ theo server khi máy chạy nhanh 20 phút', async () => {
    vi.setSystemTime(new Date('2026-12-12T12:44:00Z'));
    const { gate, req } = setup();
    gate.seen(A);
    req().flush(OK, { headers: { Date: 'Sat, 12 Dec 2026 12:24:00 GMT' } });
    await wait(0);
    expect(gate.recent()[0].time).toBe('19:24');
  });
});

describe('GateSession: lỗi', () => {
  it('mất mạng không báo vé sai', async () => {
    const { gate, fail, checked, sent, answer } = setup();
    for (const how of [offline, (r: TestRequest) => refuse(r, 500), (r: TestRequest) => refuse(r, 503)]) {
      gate.seen(A);
      await fail(how);
      expect([gate.phase(), gate.view(), gate.problem()]).toEqual(['scanning', null, LOST]);
      await wait(4000);
    }
    // treo quá 10 giây
    gate.seen(B);
    const [hung] = sent();
    await wait(9999);
    expect(gate.phase()).toBe('checking');
    await wait(1);
    expect([gate.phase(), gate.view(), gate.problem(), hung.cancelled]).toEqual(['scanning', null, LOST, true]);
    expect([checked, gate.recent()]).toEqual([[], []]);
    // có kết quả thì hết báo
    gate.seen(B);
    await answer(OK);
    expect(gate.problem()).toBeNull();
  });

  it('quét lại ngay sau mất mạng', async () => {
    const { gate, fail, answer, sent } = setup();
    gate.seen(A);
    await wait(1000);
    await fail(offline);
    gate.seen(A);
    expect([gate.phase(), gate.justSeen()]).toEqual(['checking', false]);
    await answer(OK);
    expect(gate.view()?.ok).toBe(true);
    expect(sent()).toEqual([]);
  });

  it('mất mạng mà mã còn trong khung thì mỗi giây thử một lần', async () => {
    const { gate, hold, sent } = setup();
    let n = 0;
    for (let i = 0; i < 50; i++) {
      await hold(A, 120);
      for (const r of sent()) {
        n++;
        offline(r);
      }
      await wait(0);
    }
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(7);
    expect([gate.problem(), gate.justSeen()]).toEqual([LOST, false]);
    // vé khác không phải chờ
    gate.seen(B);
    expect(sent()).toHaveLength(1);
  });

  it('mất phản hồi mà vé đã được đánh dấu dùng: quét lại có lời giải thích', async () => {
    const { gate, fail, answer } = setup();
    const at = Date.now();
    gate.seen(A);
    await wait(2000);
    await fail(offline);
    gate.seen(A);
    await answer(usedAt(at + 300));
    expect(gate.view()).toMatchObject({ ok: false, main: 'Vé đã dùng lúc 19:24' });
    expect(gate.view()!.sub).toContain(NOTE);
    // đã có kết quả rõ ràng: lần sau là vé dùng rồi thật
    await wait(5000);
    gate.seen(A);
    await answer(usedAt(at + 300));
    expect(gate.view()!.sub).not.toContain('mất mạng');
  });

  it('mất mạng nhiều lần: vé ghi nhận ở lần đầu vẫn có lời giải thích', async () => {
    const { gate, fail, answer } = setup();
    const at = Date.now();
    for (let i = 0; i < 3; i++) {
      gate.seen(A);
      await wait(10_000);
      expect(gate.problem()).toBe(LOST);
      http!.match(URL);
    }
    gate.seen(A);
    await fail((r) => refuse(r, 502));
    await wait(1000);
    gate.seen(A);
    await answer(usedAt(at + 9000));
    expect(gate.view()!.sub).toContain(NOTE);
  });

  it('vé dùng từ trước hoặc dùng sau đó ở cửa khác thì không đổ cho mất mạng', async () => {
    for (const used of [-12 * 60_000, 5 * 60_000]) {
      const { gate, fail, answer } = setup();
      const at = Date.now();
      gate.seen(A);
      await wait(1000);
      await fail(offline);
      await wait(6 * 60_000);
      gate.seen(A);
      await answer(usedAt(at + used));
      expect(gate.view()).toMatchObject({ ok: false });
      expect(gate.view()!.sub).not.toContain('mất mạng');
      TestBed.resetTestingModule();
    }
  });

  it('mất mạng với vé này không gắn sang vé khác', async () => {
    const { gate, fail, answer } = setup();
    gate.seen(A);
    await fail(offline);
    gate.seen(B);
    await answer(usedAt(Date.now()));
    expect(gate.view()).toMatchObject({ ok: false });
    expect(gate.view()!.sub).not.toContain('mất mạng');
  });

  it('hết phiên, không có quyền thì hiện lời của server', async () => {
    const { gate, fail, checked } = setup();
    for (const [status, message] of [[401, 'Phiên đăng nhập đã hết hạn'], [403, 'Không có quyền soát vé']] as const) {
      gate.seen(A);
      await fail((r) => refuse(r, status, message));
      expect([gate.phase(), gate.view(), gate.problem()]).toEqual(['scanning', null, message]);
      await wait(4000);
    }
    expect(checked).toEqual([]);
  });

  it('phản hồi lạ không làm kẹt cửa', async () => {
    const { gate, req, answer } = setup();
    gate.seen(A);
    req().flush(null);
    await wait(0);
    expect([gate.phase(), gate.problem()]).toEqual(['scanning', LOST]);
    gate.seen(B);
    await answer(OK);
    expect(gate.view()?.ok).toBe(true);
  });
});

describe('GateSession: nhập tay', () => {
  it('nhập tay gửi code', async () => {
    const { gate, req, answer, sent } = setup();
    const p = gate.submitCode(' 9puua8ua-1 ');
    const r = req();
    expect(r.request.body).toEqual({ code: '9PUUA8UA-1', showtimeIds: ['s1'] });
    await answer(OK, r);
    await p;
    expect([gate.phase(), gate.view()?.ok]).toEqual(['result', true]);
    await wait(1500);
    await gate.submitCode('   ');
    expect([gate.phase(), sent()]).toEqual(['scanning', []]);
    // cố ý nhập lại mã cũ thì vẫn kiểm
    void gate.submitCode('9PUUA8UA-1');
    await answer(usedAt(Date.now()));
    expect(gate.view()?.ok).toBe(false);
  });

  it('không thấy mã nhập tay', async () => {
    const { gate, answer } = setup();
    void gate.submitCode('ZZZZZZZZ');
    await answer({ ...found('INVALID'), seatLabels: [], roomName: null, startsAt: null, cinemaId: null, cinemaName: null, movieTitle: null, orderCode: null, guests: 0 });
    expect(gate.view()?.main).toBe('Vé không thuộc rạp này');
  });

  it('nhập tay lúc đang kiểm mã quét: hiện đủ cả hai kết quả', async () => {
    const { gate, req, answer, sent, checked } = setup();
    gate.seen(A);
    const scan = req();
    const done = vi.fn();
    void gate.submitCode('9PUUA8UA-1').then(done);
    expect(sent()).toEqual([]);
    await answer(OK, scan);
    await wait(1499);
    expect([gate.phase(), gate.view()?.ok, sent(), done.mock.calls.length]).toEqual(['result', true, [], 0]);
    await wait(1);
    expect([gate.phase(), gate.view()]).toEqual(['checking', null]);
    const typed = req();
    expect(typed.request.body).toEqual({ code: '9PUUA8UA-1', showtimeIds: ['s1'] });
    await answer({ ...usedAt(Date.now()), seatLabels: ['F9'], guests: 1 }, typed);
    expect([gate.view()?.ok, done.mock.calls.length, checked]).toEqual([false, 1, [true, false]]);
  });

  it('nhập tay lúc đang hiện kết quả thì chờ hết 1,5 giây', async () => {
    const { gate, answer, sent, req } = setup();
    gate.seen(A);
    await answer(OK);
    await wait(700);
    void gate.submitCode('9PUUA8UA-2');
    await wait(799);
    expect([gate.view()?.ok, sent()]).toEqual([true, []]);
    await wait(1);
    await answer(OK, req());
  });

  it('mã quét bị mất mạng thì mã nhập tay vẫn được kiểm', async () => {
    const { gate, req, fail, answer } = setup();
    gate.seen(A);
    const scan = req();
    void gate.submitCode('9PUUA8UA-1');
    await fail(offline, scan);
    await answer(OK);
    expect([gate.view()?.ok, gate.problem()]).toEqual([true, null]);
  });

  it('Enter hai lần chỉ gửi một lần', async () => {
    const { gate, req, answer, sent } = setup();
    const all = [gate.submitCode('9PUUA8UA-1'), gate.submitCode('9puua8ua1')];
    const r = req();
    await answer(OK, r);
    await Promise.all(all);
    void gate.submitCode('9PUUA8UA-1');
    await wait(1500);
    expect([gate.phase(), sent()]).toEqual(['scanning', []]);
  });

  it('nhập lại sau khi mất phản hồi cũng có lời giải thích', async () => {
    const { gate, fail, answer } = setup();
    const at = Date.now();
    void gate.submitCode('9PUUA8UA-1');
    await fail(offline);
    void gate.submitCode('9puua8ua 1');
    await answer(usedAt(at));
    expect(gate.view()!.sub).toContain(NOTE);
  });
});

describe('GateSession: cùng một vé, quét và nhập tay', () => {
  const CODE = '9PUUA8UA-1';
  const other = { seatLabels: ['F9'], guests: 1 };
  /** Hai cách đưa vé A: mã QR trước camera, hoặc mã in gõ tay. */
  const [typed, scanned] = [(g: GateSession) => void g.submitCode(CODE), (g: GateSession) => g.seen(A)];
  const WAYS = [['nhập tay', 'quét', typed, scanned], ['quét', 'nhập tay', scanned, typed]] as const;

  it.each(WAYS)('%s hợp lệ rồi %s lại chính vé đó: báo vừa quét xong, không đỏ, không ghi lượt lỗi', async (_a, _b, one, two) => {
    const { gate, answer, checked } = setup();
    const at = Date.now();
    one(gate);
    await answer(OK);
    await wait(1500);
    two(gate);
    await answer(usedAt(at));
    expect([gate.phase(), gate.view(), gate.justSeen(), gate.problem()]).toEqual(['scanning', null, true, null]);
    expect(gate.recent()).toEqual([{ ok: true, time: '19:24', text: 'Ghế F7, F8 · Phòng 3 · 2 khách' }]);
    expect(checked).toEqual([true]);
  });

  it('camera đọc được vé vừa nhập tay thì mã còn trong khung cũng không bị gửi lại', async () => {
    const { gate, answer, hold } = setup();
    void gate.submitCode(CODE);
    await answer(OK);
    await wait(1500);
    gate.seen(A);
    await answer(usedAt(Date.now()));
    await hold(A, 10_000);
    expect([gate.phase(), gate.justSeen(), gate.recent().length]).toEqual(['scanning', true, 1]);
  });

  it('mã nhập tay của chính vé đang kiểm: chờ xong lượt quét rồi báo vừa quét xong', async () => {
    const { gate, req, answer } = setup();
    gate.seen(A);
    const [scan, done] = [req(), vi.fn()];
    void gate.submitCode(CODE).then(done);
    await answer(OK, scan);
    await wait(1500);
    await answer(usedAt(Date.now()));
    expect([gate.view(), gate.justSeen(), gate.recent().length, done.mock.calls.length]).toEqual([null, true, 1, 1]);
  });

  it('chỉ trong 4,5 giây từ lúc hợp lệ; sau đó là lượt đưa vé khác', async () => {
    for (const [ms, ok] of [[4500, undefined], [4501, false]] as const) {
      const { gate, answer } = setup();
      const at = Date.now();
      void gate.submitCode(CODE);
      await answer(OK);
      await wait(ms);
      gate.seen(A);
      await answer(usedAt(at));
      expect(gate.view()?.ok, `${ms} ms`).toBe(ok);
      TestBed.resetTestingModule();
    }
  });

  it('vé khác của cùng đơn, đơn khác cùng ghế thì vẫn báo đã dùng', async () => {
    for (const p of [other, { seatLabels: ['F7'], guests: 1 }, { orderCode: 'K2M4N6P8' }]) {
      const { gate, answer, checked } = setup();
      void gate.submitCode(CODE);
      await answer(OK);
      await wait(1500);
      gate.seen(B);
      await answer({ ...usedAt(Date.now() - 60_000), ...p });
      expect([gate.view()?.ok, checked, gate.recent()[0].ok]).toEqual([false, [true, false], false]);
      TestBed.resetTestingModule();
    }
  });

  it('chưa có lượt hợp lệ nào trước đó thì vẫn báo đã dùng', async () => {
    const { gate, answer } = setup();
    void gate.submitCode(CODE);
    await answer(usedAt(Date.now() - 60_000));
    await wait(1500);
    gate.seen(A);
    await answer(usedAt(Date.now() - 61_500));
    expect([gate.view()?.ok, gate.recent().length]).toEqual([false, 2]);
  });

  it.each(WAYS)('%s mất phản hồi rồi %s cùng vé: có lời giải thích', async (_a, _b, one, two) => {
    const { gate, fail, answer } = setup();
    const at = Date.now();
    one(gate);
    await wait(2000);
    await fail(offline);
    two(gate);
    await answer(usedAt(at + 300));
    expect(gate.view()).toMatchObject({ ok: false, main: 'Vé đã dùng lúc 19:24' });
    expect(gate.view()!.sub).toContain(NOTE);
  });

  it('nhập tay vé đã dùng ngoài khoảng camera bị mất phản hồi thì không đổ cho mất mạng', async () => {
    const { gate, fail, answer } = setup();
    gate.seen(A);
    await fail(offline);
    void gate.submitCode(CODE);
    await answer(usedAt(Date.now() - 6000));
    expect(gate.view()).toMatchObject({ ok: false });
    expect(gate.view()!.sub).not.toContain('mất mạng');
  });
});

describe('GateSession: suất đang soát', () => {
  it('chưa có danh sách suất thì không gửi gì', async () => {
    for (const config of [null, { ...CONFIG, showtimeIds: [] }]) {
      const { gate, sent, req, answer } = setup(config);
      expect(gate.ready()).toBe(false);
      gate.seen(A);
      await gate.submitCode('9PUUA8UA-1');
      expect([gate.phase(), sent()]).toEqual(['scanning', []]);
      expect(gate.problem()).toBe('Chưa có danh sách suất để soát. Bạn đợi chút rồi thử lại nhé.');
      gate.configure(CONFIG);
      expect([gate.ready(), gate.problem()]).toEqual([true, null]);
      gate.seen(A);
      const r = req();
      expect(r.request.body).toEqual({ qr: A, showtimeIds: ['s1'] });
      await answer(OK, r);
      TestBed.resetTestingModule();
    }
  });

  it('đổi suất khi đang kiểm: vé đã vào cửa vẫn phải hiện', async () => {
    const { gate, answer, checked } = setup();
    gate.seen(A);
    gate.configure({ ...CONFIG, showtimeIds: ['s2'], cinemaId: 'c2' });
    await answer(OK);
    expect([gate.view()?.main, checked, gate.recent().length]).toEqual(['Phòng 3 · 19:30', [true], 1]);
  });

  it('đổi suất khi đang kiểm: sai suất thì kiểm lại theo suất mới', async () => {
    const { gate, req, answer, checked } = setup();
    for (const ask of [() => gate.seen(A), () => void gate.submitCode('9PUUA8UA-1')]) {
      gate.configure(CONFIG);
      ask();
      gate.configure({ ...CONFIG, showtimeIds: ['s2'] });
      await answer(WRONG);
      expect([gate.phase(), gate.view()]).toEqual(['checking', null]);
      const again = req();
      expect(again.request.body).toMatchObject({ showtimeIds: ['s2'] });
      await answer(OK, again);
      await wait(1500);
    }
    expect(checked).toEqual([true, true]);
  });

  it('đổi cụm mà danh sách mới chưa tải xong: bỏ kết quả sai suất cũ, không gửi danh sách rỗng', async () => {
    const { gate, answer, sent, checked } = setup();
    gate.seen(A);
    const p = gate.submitCode('9PUUA8UA-1');
    gate.configure({ showtimeIds: [], cinemaId: 'c2', tenant: 'Rạp Mây Xanh' });
    await answer(WRONG);
    await p;
    expect([gate.phase(), gate.view(), checked, sent()]).toEqual(['scanning', null, [], []]);
    expect(gate.problem()).toContain('Chưa có danh sách suất');
  });

  it('chọn lại đúng suất sau khi báo sai suất thì quét lại được ngay', async () => {
    const { gate, scan, req, answer } = setup();
    await scan(A, WRONG);
    gate.seen(A);
    expect(gate.justSeen()).toBe(true);
    gate.configure({ ...CONFIG, showtimeIds: ['s2'] });
    expect(gate.justSeen()).toBe(false);
    gate.seen(A);
    await answer(OK, req());
    expect(gate.view()?.ok).toBe(true);
  });

  it('đổi suất không làm vé vừa nhận bị đọc lại', async () => {
    const { gate, scan, sent } = setup();
    await scan(A, OK);
    gate.configure({ ...CONFIG, showtimeIds: ['s2'] });
    gate.seen(A);
    expect([sent(), gate.justSeen()]).toEqual([[], true]);
  });

  it('tải lại ra đúng danh sách cũ thì không coi là đổi suất', async () => {
    const { gate, answer, sent } = setup({ ...CONFIG, showtimeIds: ['s1', 's2'] });
    gate.seen(A);
    gate.configure({ ...CONFIG, showtimeIds: ['s1', 's2'] });
    await answer(WRONG);
    expect([gate.view()?.main, sent()]).toEqual(['Sai suất chiếu — vé suất 21:45', []]);
  });
});

describe('GateSession: rời trang', () => {
  it('phản hồi về sau khi rời trang thì thôi', async () => {
    const { page, gate, req, answer, checked } = setup();
    gate.seen(A);
    void gate.submitCode('9PUUA8UA-1');
    const r = req();
    page.destroy();
    await answer(OK, r);
    await wait(5000);
    expect([gate.view(), checked, gate.recent()]).toEqual([null, [], []]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rời trang lúc đang hiện kết quả thì không còn hẹn giờ, không nhận thêm', async () => {
    const { page, gate, answer, sent } = setup();
    gate.seen(A);
    await answer(OK);
    page.destroy();
    expect(vi.getTimerCount()).toBe(0);
    gate.seen(B);
    await gate.submitCode('9PUUA8UA-1');
    expect(sent()).toEqual([]);
  });
});
