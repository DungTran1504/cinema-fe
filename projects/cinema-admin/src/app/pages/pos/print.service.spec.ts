import { TestBed } from '@angular/core/testing';
import { PrintTicket } from '@cinema/ui';
import { PrintService } from './print.service';

const ticket = (n: number): PrintTicket => ({
  cinema: 'Rạp Mây Xanh', cluster: 'Mây Xanh Quận 1', address: null, movie: 'Hành Tinh Cuối Cùng', room: 'Phòng 3', seats: [`G${n}`],
  date: 'T7 · 12/12/2026', time: '19:30', total: 95000, code: `9PUUA8UA-${n}`, qrValue: `T.${n}`, printedAt: '19:13',
});
const TWO = [ticket(1), ticket(2)];

const areas = () => [...document.querySelectorAll('body > .print-area')];
const codes = () => areas().map((a) => [...a.querySelectorAll('cb-ticket-print .cb-ticket__code')].map((c) => c.textContent));
const pageCss = () => [...document.querySelectorAll('style')].map((s) => s.textContent ?? '').filter((t) => t.includes('@page'));

describe('PrintService', () => {
  let printer: PrintService;
  /** Những gì có trên trang đúng lúc window.print() được gọi. */
  let seen: { codes: (string | null)[][]; css: string[] }[];
  let print: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    seen = [];
    print = vi.fn(() => void seen.push({ codes: codes(), css: pageCss() }));
    vi.stubGlobal('print', print);
    TestBed.configureTestingModule({ providers: [PrintService] });
    printer = TestBed.inject(PrintService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'fonts');
  });

  it('mỗi vé một tờ, khổ giấy theo vé cao nhất', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.textContent!.includes('9PUUA8UA-2') ? 560.4 : 540 } as DOMRect;
    });
    await printer.print(TWO);
    expect(seen).toHaveLength(1);
    expect(seen[0].codes).toEqual([['9PUUA8UA-1', '9PUUA8UA-2']]);
    // 560,4 px = 148,3 mm ⇒ 149 + 2
    expect(seen[0].css).toHaveLength(1);
    expect(seen[0].css[0]).toMatch(/size:\s*80mm 151mm/);
    expect(seen[0].css[0]).toMatch(/margin:\s*0/);
    expect(seen[0].css[0]).not.toContain('auto');
  });

  it('in xong thì gỡ hết', async () => {
    await printer.print(TWO);
    expect([areas().length, pageCss().length]).toEqual([1, 1]);
    window.dispatchEvent(new Event('afterprint'));
    expect([areas().length, pageCss().length]).toEqual([0, 0]);
  });

  it('gọi hai lần liền: chỉ còn một .print-area, chỉ in lần sau', async () => {
    await Promise.all([printer.print([ticket(1)]), printer.print([ticket(2)])]);
    expect(seen.map((s) => s.codes)).toEqual([[['9PUUA8UA-2']]]);
    expect([areas().length, pageCss().length]).toEqual([1, 1]);
    // không thấy afterprint của lần trước thì lần in sau dọn
    await printer.print([ticket(1)]);
    expect([codes(), pageCss().length]).toEqual([[['9PUUA8UA-1']], 1]);
  });

  it('chờ phông chữ rồi mới đo và in', async () => {
    let ready!: () => void;
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>((r) => (ready = r)) } });
    const done = printer.print(TWO);
    await new Promise((r) => setTimeout(r));
    expect(areas()).toHaveLength(1);
    expect(print).not.toHaveBeenCalled();
    ready();
    await done;
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('phông chữ tải mãi không xong thì vẫn in', async () => {
    vi.useFakeTimers();
    try {
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise(() => undefined) } });
      const done = printer.print(TWO);
      await vi.advanceTimersByTimeAsync(3000);
      await done;
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('window.print lỗi thì báo lỗi và gỡ hết', async () => {
    print.mockImplementation(() => {
      throw new Error('bị chặn');
    });
    await expect(printer.print(TWO)).rejects.toThrow('bị chặn');
    expect([areas().length, pageCss().length]).toEqual([0, 0]);
  });

  it('rời trang lúc đang chờ phông chữ: không in, không để lại gì', async () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const add = vi.spyOn(window, 'addEventListener');
    let ready!: () => void;
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>((r) => (ready = r)) } });
    const done = printer.print(TWO);
    expect(areas()).toHaveLength(1);
    TestBed.resetTestingModule();
    ready();
    await done;
    expect(print).not.toHaveBeenCalled();
    expect([areas().length, pageCss().length]).toEqual([0, 0]);
    const of = (m: typeof add | typeof remove) => m.mock.calls.filter(([type]) => type === 'afterprint').map(([, fn]) => fn);
    expect(of(add).filter((fn) => !of(remove).includes(fn))).toEqual([]);
  });

  it('rời trang khi hộp thoại in chưa báo xong: gỡ hết, kể cả listener', async () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const add = vi.spyOn(window, 'addEventListener');
    await printer.print(TWO);
    const added = add.mock.calls.filter(([type]) => type === 'afterprint').map(([, fn]) => fn);
    expect(added).toHaveLength(1);
    TestBed.resetTestingModule();
    expect(remove.mock.calls.filter(([type]) => type === 'afterprint').map(([, fn]) => fn)).toContain(added[0]);
    expect([areas().length, pageCss().length]).toEqual([0, 0]);
  });
});
