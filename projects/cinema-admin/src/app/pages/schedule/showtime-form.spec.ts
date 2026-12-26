import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MovieView, RoomView, ShowtimeView } from '@cinema/api-client';
import { CINEMAS } from '../../core/session.fixture';
import { at, DAY, EVE, MOVIES, ROOMS, show, withSeats } from './schedule.fixture';
import { ShowtimeSaved } from './schedule.model';
import { ShowtimeFormComponent } from './showtime-form';

const BASE = '/api/v1/core/admin';
const SHOWS = `${BASE}/showtimes`;
const OPEN = `${SHOWS}/open`;
const PRICES_URL = `${BASE}/cinemas/c1/prices`;
const PRICES = { NORMAL: 75_000, VIP: 95_000, COUPLE: 180_000 };
/** 19:12 T4 23/12/2026 giờ VN. */
const NOW = '2026-12-23T12:12:00Z';
const TODAY = '2026-12-23';
const NEXT = '2026-12-26';
const R1 = withSeats(ROOMS[0], 'NORMAL', 'VIP', 'COUPLE');
const R2 = ROOMS[1];
/** 20:00 dài 98 phút, dọn xong 21:53. */
const NIGHT = show('c', '20:00', 1, 3);
const LOST = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
const UNKNOWN = 'Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa, không sợ tạo hai suất.';

@Component({
  imports: [ShowtimeFormComponent],
  template: `
    <button id="open" type="button" (click)="shown.set(true)">Tạo suất</button>
    @if (shown()) {
      <app-showtime-form [cinema]="cinema" [dayStartMs]="dayStart()" [rooms]="rooms()" [movies]="movies()" [around]="around()" [edit]="edit()"
        [preset]="preset()" [offline]="offline()" [reload]="reload" (saved)="saved.push($event); shown.set(false)" (dismiss)="shown.set(false)" />
    }
  `,
})
class Host {
  readonly cinema = CINEMAS[0];
  readonly shown = signal(false);
  readonly dayStart = signal(at('00:00'));
  readonly rooms = signal<RoomView[]>([R1, R2]);
  readonly movies = signal<MovieView[]>(MOVIES);
  readonly around = signal<ShowtimeView[]>([]);
  readonly edit = signal<ShowtimeView | undefined>(undefined);
  readonly preset = signal<{ roomId: string; startMs: number } | undefined>(undefined);
  readonly offline = signal(false);
  readonly saved: ShowtimeSaved[] = [];
  /** Lịch mới của lần tải lại kế tiếp; undefined: tải lỗi, lịch cũ còn nguyên. */
  fresh?: ShowtimeView[];
  readonly reload = vi.fn(async () => {
    if (this.fresh) this.around.set(this.fresh);
    return this.fresh;
  });
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const setVisibility = (v: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
};
const refuse = (r: TestRequest, status: number, code: string, message = 'x') => r.flush({ code, message, details: {} }, { status, statusText: 'x' });

async function setup(init: (h: Host) => void = () => undefined, prices: object | null = PRICES) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  init(host);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const click = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.click();
    await settle();
  };
  const field = (label: string) => $$('.cb-field').find((f) => text(f.querySelector('label')) === label);
  const control = (label: string) => field(label)?.querySelector<HTMLInputElement & HTMLSelectElement>('input, select');
  const type = async (label: string, value: string, done = true) => {
    const el = control(label)!;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (done) el.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  /** Chọn dòng có chữ bắt đầu bằng `start`. */
  const choose = async (label: string, start: string) => {
    const el = control(label)!;
    el.value = [...el.options].find((o) => text(o).startsWith(start))!.value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  const chosen = (label: string) => text(control(label)!.selectedOptions[0]);
  const options = (label: string) => [...control(label)!.options].map(text);
  const time = () => control('Giờ bắt đầu')!.value;
  const timeError = () => text(field('Giờ bắt đầu')!.querySelector('.cb-field__hint'));
  const locked = () => [button('Lưu nháp')!.disabled, button('Lưu và mở bán')!.disabled];
  const alert = () => text($('.cb-dialog__body [role="alert"]'));
  const pressed = () => $$('.ad-seg [aria-pressed="true"]').map(text);
  const one = (method: string, url: string) => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => r.request.url)).toEqual([url]);
    return list[0];
  };
  const key = async (k: string) => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    await settle();
  };
  await settle();
  $('#open')!.focus();
  $('#open')!.click();
  await settle();
  if (prices) {
    one('GET', PRICES_URL).flush(prices);
    await settle();
  }
  return { host, ctrl, settle, $, $$, button, click, field, control, type, choose, chosen, options, time, timeError, locked, alert, pressed, one, key };
}

/** Form đã điền: Biệt Đội Mèo Mây ở Phòng 1 lúc 22:00. */
async function filled(init: (h: Host) => void = () => undefined, prices: object = PRICES) {
  const t = await setup((h) => {
    h.preset.set({ roomId: 'r1', startMs: at('22:00') });
    init(h);
  }, prices);
  await t.choose('Phim', 'Biệt Đội Mèo Mây');
  return t;
}

/** Suất server vừa tạo từ form ở filled(). */
const MADE = show('new', '22:00', 1, 4, { prices: PRICES });

describe('ShowtimeFormComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  describe('điền sẵn', () => {
    it('mở từ nút Tạo suất: phòng đầu, giờ trống đầu tiên từ 09:00, giá theo Bảng giá', async () => {
      const t = await setup((h) => {
        h.movies.set([...MOVIES, { ...MOVIES[0], id: 'm5', title: 'Phim Đã Ngừng', status: 'STOPPED' }, { ...MOVIES[0], id: 'm6', title: 'Phim Sắp Chiếu', status: 'COMING_SOON' }]);
        h.around.set([show('a', '09:00', 1, 2), show('b', '09:00', 2, 1)]);
      });
      expect([text(t.$('.cb-dialog__title')), text(t.$('.cb-dialog__desc'))]).toEqual(['Tạo suất chiếu', 'Thứ Sáu, 25/12/2026 · Mây Xanh Quận 1']);
      expect(t.options('Phim')).toEqual([
        'Chọn phim', 'Hành Tinh Cuối Cùng · 128 phút · T13', 'Mùa Hè Ở Phố Cũ · 105 phút · T13', 'Bóng Đêm Thứ Bảy · 98 phút · T13', 'Biệt Đội Mèo Mây · 92 phút · T13',
        'Phim Sắp Chiếu · 128 phút · T13',
      ]);
      expect([t.chosen('Phim'), t.options('Phòng'), t.chosen('Phòng')]).toEqual(['Chọn phim', ['Phòng 1 · 3 ghế', 'Phòng 2 · 2 ghế'], 'Phòng 1 · 3 ghế']);
      // suất 09:00 dài 105 phút, dọn xong 11:00
      expect([t.time(), t.timeError(), t.pressed()]).toEqual(['11:00', '', ['2D', 'Phụ đề']]);
      expect(['Thường', 'VIP', 'Đôi'].map((l) => t.control(l)?.value)).toEqual(['75.000', '95.000', '180.000']);
      expect(text(t.$('.cb-dialog__body'))).toContain('Lấy từ Bảng giá Mây Xanh Quận 1, sửa riêng cho suất này được.');
      // chưa chọn phim thì chưa lưu được
      expect(t.locked()).toEqual([true, true]);
    });

    it('link Bảng giá mở tab mới để không mất phần đang điền', async () => {
      const t = await setup();
      const link = t.$<HTMLAnchorElement>('.sf-prices a')!;
      expect([text(link), link.getAttribute('href'), link.target, link.title]).toEqual(['Bảng giá Mây Xanh Quận 1', '/bang-gia', '_blank', 'Mở ở tab mới']);
      // tab khác vừa chọn cụm khác: tab mới vẫn phải mở đúng cụm ghi trên link, cả khi bấm chuột giữa
      link.addEventListener('click', (e) => e.preventDefault());
      for (const type of ['click', 'auxclick']) {
        localStorage.setItem('cb-admin-cinema', 'c2');
        link.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
        expect(localStorage.getItem('cb-admin-cinema')).toBe('c1');
      }
      const edit = await (TestBed.resetTestingModule(), setup((h) => h.edit.set(show('a', '20:00', 1, 3, { prices: PRICES })), null));
      expect([text(edit.$('.sf-prices__head .ad-cap')), edit.$('.sf-prices a')]).toEqual(['Giá riêng của suất này.', null]);
    });

    describe('đặt giá ở tab Bảng giá rồi quay lại', () => {
      const back = async (t: Awaited<ReturnType<typeof setup>>) => {
        setVisibility('hidden');
        setVisibility('visible');
        await t.settle();
      };
      const money = (t: Awaited<ReturnType<typeof setup>>) => ['Thường', 'VIP', 'Đôi'].map((l) => t.control(l)!.value);
      afterEach(() => setVisibility('visible'));

      it('ô chưa sửa thì theo giá vừa đặt, ô đã gõ thì giữ', async () => {
        const t = await setup(undefined, { NORMAL: 75_000, VIP: 0, COUPLE: 180_000 });
        await t.type('Đôi', '200000');
        await back(t);
        t.one('GET', PRICES_URL).flush({ NORMAL: 80_000, VIP: 95_000, COUPLE: 190_000 });
        await t.settle();
        expect(money(t)).toEqual(['80.000', '95.000', '200.000']);
      });

      const said = (t: Awaited<ReturnType<typeof setup>>) => text(t.$('.sf-prices [role="status"]'));

      it('giá mới chưa về thì chưa cho mở bán; lưu nháp thì chỉ gửi giá đã gõ, server tự lấy phần còn lại', async () => {
        const t = await filled();
        await t.type('Đôi', '200000');
        await back(t);
        expect([t.locked(), said(t)]).toEqual([[false, true], 'Đang lấy giá mới từ Bảng giá…']);
        const prices = t.one('GET', PRICES_URL);
        await t.click('Lưu nháp');
        expect(t.one('POST', SHOWS).request.body.prices).toEqual({ COUPLE: 200_000 });
        prices.flush(PRICES);
        await t.settle();
      });

      it('gõ tay đủ các ô rồi thì không phải chờ Bảng giá', async () => {
        const t = await filled();
        for (const [label, value] of [['Thường', '70000'], ['VIP', '90000'], ['Đôi', '170000']]) await t.type(label, value);
        await back(t);
        expect([t.locked(), said(t)]).toEqual([[false, false], '']);
      });

      it('gõ lại đúng bằng giá cũ cũng là đã gõ; giá tự đổi thì nói, sửa giá là hết', async () => {
        const t = await filled();
        await t.type('Thường', '70000');
        await t.type('Thường', '75000');
        await back(t);
        t.one('GET', PRICES_URL).flush({ NORMAL: 99_000, VIP: 111_000, COUPLE: 180_000 });
        await t.settle();
        expect([money(t), said(t)]).toEqual([['75.000', '111.000', '180.000'], 'Vừa lấy giá mới từ Bảng giá, bạn xem lại trước khi mở bán.']);
        await t.type('VIP', '112000');
        expect(said(t)).toBe('');
        await back(t);
        t.one('GET', PRICES_URL).flush({ NORMAL: 99_000, VIP: 111_000, COUPLE: 180_000 });
        await t.settle();
        expect([money(t), said(t)]).toEqual([['75.000', '112.000', '180.000'], '']);
      });

      it('đang gửi mà quay lại tab thì không hỏi giá', async () => {
        const t = await filled();
        await t.click('Lưu nháp');
        await back(t);
        expect(t.ctrl.match(PRICES_URL)).toEqual([]);
      });

      it('hỏi lại lỗi thì giữ giá đang có, không báo lỗi', async () => {
        const t = await setup();
        await back(t);
        lost(t.one('GET', PRICES_URL));
        await t.settle();
        expect([money(t), text(t.$('.sf-prices__head')).includes('Chưa tải được')]).toEqual([['75.000', '95.000', '180.000'], false]);
      });

      it('đang sửa suất có sẵn thì không hỏi Bảng giá', async () => {
        const t = await setup((h) => h.edit.set(show('a', '20:00', 1, 3, { prices: PRICES })), null);
        await back(t);
        expect(t.ctrl.match(PRICES_URL)).toEqual([]);
      });
    });

    it('chưa tự gõ giờ thì đổi phòng, chọn phim sẽ gợi ý lại; gõ rồi thì giữ', async () => {
      const t = await setup((h) => h.around.set([show('a', '09:00', 1, 2), show('b', '13:15', 1, 2), show('d', '09:00', 2, 1)]));
      // 11:00–13:15 vừa đủ 135 phút khi chưa biết phim
      expect(t.time()).toBe('11:00');
      await t.choose('Phim', 'Hành Tinh');
      expect(t.time()).toBe('15:15');
      await t.choose('Phòng', 'Phòng 2');
      expect(t.time()).toBe('11:30');
      await t.type('Giờ bắt đầu', '12:00');
      await t.choose('Phòng', 'Phòng 1');
      expect([t.time(), t.timeError()]).toEqual(['12:00', 'Trùng suất 13:15 Mùa Hè Ở Phố Cũ, dọn phòng đến 15:15']);
    });

    it('hôm nay thì gợi ý từ bây giờ', async () => {
      const t = await setup((h) => h.dayStart.set(at('00:00', TODAY)));
      expect(t.time()).toBe('19:15');
    });

    it('bấm chỗ trống: có sẵn phòng và giờ đó, kể cả khi giờ đã qua', async () => {
      const t = await setup((h) => h.preset.set({ roomId: 'r2', startMs: at('21:45') }));
      expect([t.chosen('Phòng'), t.time()]).toEqual(['Phòng 2 · 2 ghế', '21:45']);
      await t.choose('Phim', 'Biệt Đội');
      expect(t.time()).toBe('21:45');
    });

    it('rạp chưa có phim thì nói rõ', async () => {
      const t = await setup((h) => h.movies.set([]));
      expect(text(t.field('Phim')!.querySelector('.cb-field__hint'))).toBe('Rạp chưa có phim nào đang chiếu hoặc sắp chiếu.');
      expect(t.locked()).toEqual([true, true]);
    });
  });

  describe('phim ngừng chiếu trong lúc đang điền', () => {
    const stop = (...ids: string[]) => MOVIES.map((m) => (ids.includes(m.id) ? { ...m, status: 'STOPPED' as const } : m));

    it('phim đang chọn vừa ngừng chiếu thì vẫn còn trong danh sách, vẫn lưu được', async () => {
      const t = await filled();
      t.host.movies.set(stop('m1', 'm4'));
      await t.settle();
      expect(t.options('Phim')).toEqual(['Mùa Hè Ở Phố Cũ · 105 phút · T13', 'Bóng Đêm Thứ Bảy · 98 phút · T13', 'Biệt Đội Mèo Mây · 92 phút · T13 · đã ngừng chiếu']);
      expect([t.chosen('Phim'), t.locked()]).toEqual(['Biệt Đội Mèo Mây · 92 phút · T13 · đã ngừng chiếu', [false, false]]);
      // tên dài thì ô chọn cắt mất chữ cuối: phải nói thêm dưới ô
      expect(text(t.field('Phim')!.querySelector('.cb-field__hint'))).toBe('Phim này đã ngừng chiếu, suất chỉ bán được ở quầy.');
      await t.click('Lưu nháp');
      const r = t.one('POST', SHOWS);
      expect(r.request.body.movieId).toBe('m4');
      r.flush(MADE);
      await t.settle();
      expect(t.host.saved.map((s) => s.show.id)).toEqual(['new']);
    });

    it('chọn phim khác thì phim đã ngừng rời danh sách; chiếu lại thì hết chữ', async () => {
      const t = await filled();
      t.host.movies.set(stop('m4'));
      await t.settle();
      t.host.movies.set(MOVIES);
      await t.settle();
      expect(t.chosen('Phim')).toBe('Biệt Đội Mèo Mây · 92 phút · T13');
      t.host.movies.set(stop('m4'));
      await t.settle();
      await t.choose('Phim', 'Mùa Hè');
      expect([t.chosen('Phim'), t.options('Phim').filter((o) => o.startsWith('Biệt Đội'))]).toEqual(['Mùa Hè Ở Phố Cũ · 105 phút · T13', []]);
    });

    it('đang sửa suất mà phim của suất đó vừa ngừng chiếu: cũng ghi rõ', async () => {
      const old = show('s', '20:00', 1, 3, { prices: PRICES });
      const t = await setup((h) => {
        h.edit.set(old);
        h.around.set([old]);
      }, null);
      t.host.movies.set(stop('m3'));
      await t.settle();
      expect([t.chosen('Phim'), t.locked()]).toEqual(['Bóng Đêm Thứ Bảy · 98 phút · T13 · đã ngừng chiếu', [false, false]]);
    });
  });

  describe('giờ', () => {
    it('trùng giờ: chỉ ra suất vướng, gợi ý giờ trống; dùng giờ đó thì lưu đúng 22:00 giờ VN', async () => {
      const t = await setup((h) => {
        h.around.set([NIGHT]);
        h.preset.set({ roomId: 'r1', startMs: at('21:45') });
      });
      await t.choose('Phim', 'Biệt Đội Mèo Mây');
      expect(t.timeError()).toBe('Trùng suất 20:00 Bóng Đêm Thứ Bảy, dọn phòng đến 21:53');
      expect(text(t.$('.sf-end'))).toBe('Kết thúc 23:17 · dọn phòng đến 23:32.Dùng 22:00');
      expect(t.locked()).toEqual([true, true]);
      await t.click('Dùng 22:00');
      expect([t.time(), t.timeError(), text(t.$('.sf-end')), t.locked()]).toEqual(['22:00', '', 'Kết thúc 23:32 · dọn phòng đến 23:47.', [false, false]]);
      expect(document.activeElement).toBe(t.control('Giờ bắt đầu'));
      await t.click('Lưu nháp');
      const r = t.one('POST', SHOWS);
      expect(r.request.body).toEqual({ roomId: 'r1', movieId: 'm4', startsAt: '2026-12-25T15:00:00.000Z', format: '2D', language: 'SUB', prices: PRICES });
      r.flush(MADE);
      await t.settle();
      expect([t.host.saved, t.$('.cb-dialog')]).toEqual([[{ show: MADE, opened: false, openError: null }], null]);
      t.ctrl.verify();
    });

    it('giờ đã qua', async () => {
      const t = await setup((h) => {
        h.dayStart.set(at('00:00', TODAY));
        h.preset.set({ roomId: 'r1', startMs: at('19:10', TODAY) });
      });
      await t.choose('Phim', 'Biệt Đội Mèo Mây');
      expect([t.timeError(), t.locked(), t.button('Dùng 19:15') !== undefined]).toEqual(['Giờ này đã qua', [true, true], true]);
      await t.type('Giờ bắt đầu', '19:15');
      expect([t.timeError(), t.locked()]).toEqual(['', [false, false]]);
      // để form mở tới lúc giờ vừa chọn trôi qua
      vi.setSystemTime(new Date('2026-12-23T12:15:30Z'));
      t.button('Lưu nháp')!.click();
      await t.settle();
      expect([t.timeError(), t.locked()]).toEqual(['Giờ này đã qua', [true, true]]);
      t.ctrl.verify();
    });

    it('gõ sai thì nhắc khi rời ô; 2145 tự đổi thành 21:45', async () => {
      const t = await filled();
      await t.type('Giờ bắt đầu', '9h', false);
      expect([t.timeError(), t.locked()]).toEqual(['', [true, true]]);
      await t.type('Giờ bắt đầu', '9h');
      expect(t.timeError()).toBe('Bạn nhập giờ dạng 21:45 nhé');
      await t.type('Giờ bắt đầu', '2145');
      expect([t.time(), t.timeError(), t.locked()]).toEqual(['21:45', '', [false, false]]);
    });

    it('suất 00:15 trùng với suất tối hôm trước', async () => {
      const t = await filled((h) => h.around.set([show('e', '22:30', 1, 1, { day: EVE })]));
      await t.type('Giờ bắt đầu', '00:15');
      expect([t.timeError(), t.button('Dùng 01:00') !== undefined]).toEqual(['Trùng suất 22:30 Hành Tinh Cuối Cùng, dọn phòng đến 00:53', true]);
    });

    it('suất 22:30 kéo qua nửa đêm trùng với suất sớm hôm sau; hết giờ trống trong ngày thì nói rõ', async () => {
      const t = await filled((h) => h.around.set([show('n', '00:15', 1, 3, { day: NEXT })]));
      await t.type('Giờ bắt đầu', '22:30');
      expect(t.timeError()).toBe('Trùng suất 00:15 Bóng Đêm Thứ Bảy, dọn phòng đến 02:08');
      expect(text(t.$('.sf-end'))).toBe('Kết thúc 00:02 · dọn phòng đến 00:17.Từ giờ này phòng không còn chỗ trống trong ngày.');
      expect(t.locked()).toEqual([true, true]);
    });

    it('chỉ xét suất cùng phòng chưa hủy', async () => {
      const t = await filled((h) => h.around.set([show('x', '22:00', 2, 1), show('y', '22:00', 1, 1, { status: 'CANCELLED' })]));
      expect([t.timeError(), t.locked()]).toEqual(['', [false, false]]);
    });
  });

  describe('giá', () => {
    it('giá 0 thì chưa cho mở bán', async () => {
      const t = await filled(undefined, { ...PRICES, VIP: 0 });
      expect([t.control('VIP')!.value, t.locked()]).toEqual(['0', [false, true]]);
      expect(text(t.$('.sf-prices'))).toContain('Loại ghế chưa có giá thì chỉ lưu nháp được.');
      await t.type('VIP', '95000');
      expect([t.control('VIP')!.value, t.locked()]).toEqual(['95.000', [false, false]]);
      expect(text(t.$('.sf-prices'))).not.toContain('chưa có giá');
      await t.type('Đôi', '');
      expect(t.locked()).toEqual([false, true]);
      await t.click('Lưu nháp');
      expect(t.one('POST', SHOWS).request.body.prices).toEqual({ NORMAL: 75_000, VIP: 95_000, COUPLE: 0 });
    });

    it('gõ thiếu số không (85 thay cho 85.000) hoặc quá 10 triệu: không lưu, không mở bán, nhắc khi rời ô', async () => {
      const t = await filled();
      const hint = () => text(t.field('Thường')!.querySelector('.cb-field__hint'));
      const RANGE = 'Giá từ 1.000 ₫ đến 10.000.000 ₫'.replaceAll(' ₫', '\u00a0₫');
      const box = t.control('Thường')!;
      for (const wrong of ['85', '10000001']) {
        box.focus();
        await t.type('Thường', wrong, false);
        expect([hint(), t.locked()]).toEqual(['', [true, true]]);
        box.blur();
        await t.settle();
        expect([hint(), box.getAttribute('aria-invalid')]).toEqual([RANGE, 'true']);
      }
      box.focus();
      await t.type('Thường', '85', false);
      t.$('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await t.settle();
      expect([hint(), t.ctrl.match((r) => r.method === 'POST')]).toEqual([RANGE, []]);
      await t.type('Thường', '85000');
      expect([hint(), t.locked()]).toEqual(['', [false, false]]);
    });

    it('phòng không có loại ghế đang gõ sai giá thì không chặn', async () => {
      const t = await filled();
      await t.type('VIP', '85');
      expect(t.locked()).toEqual([true, true]);
      await t.choose('Phòng', 'Phòng 2');
      expect(t.locked()).toEqual([false, false]);
    });

    it('phòng không có VIP thì không có ô VIP, không gửi giá VIP', async () => {
      const t = await filled();
      expect(t.control('VIP')).toBeDefined();
      await t.choose('Phòng', 'Phòng 2');
      expect(['Thường', 'VIP', 'Đôi'].map((l) => !!t.control(l))).toEqual([true, false, false]);
      await t.click('Lưu nháp');
      expect(t.one('POST', SHOWS).request.body).toMatchObject({ roomId: 'r2', prices: { NORMAL: 75_000 } });
    });

    it('phòng không có ghế bán được thì nói rõ, không cho mở bán; đổi phòng là hết', async () => {
      const closed = { ...R2, id: 'r3', name: 'Phòng 3', layout: { ...R2.layout, seats: R2.layout.seats.map((s) => ({ ...s, broken: true })) } };
      const t = await filled((h) => h.rooms.set([R1, R2, closed]));
      const hint = () => text(t.field('Phòng')!.querySelector('.cb-field__hint'));
      expect(hint()).toBe('');
      await t.choose('Phòng', 'Phòng 3');
      expect([hint(), t.locked()[1]]).toEqual(['Phòng này chưa có ghế bán được.', true]);
      await t.choose('Phòng', 'Phòng 2');
      expect([hint(), t.locked()[1]]).toEqual(['', false]);
    });

    it('Bảng giá tải lỗi: để trống chứ không ghi 0, thử lại được', async () => {
      const t = await setup((h) => h.preset.set({ roomId: 'r1', startMs: at('22:00') }), null);
      await t.choose('Phim', 'Biệt Đội Mèo Mây');
      lost(t.one('GET', PRICES_URL));
      await t.settle();
      expect(text(t.$('.sf-prices'))).toContain('Chưa tải được Bảng giá. Bạn thử lại hoặc nhập tay nhé.');
      expect([t.control('Thường')!.value, t.locked()]).toEqual(['', [false, true]]);
      await t.type('VIP', '99000');
      await t.click('Thử lại');
      t.one('GET', PRICES_URL).flush(PRICES);
      await t.settle();
      // giá đã gõ tay không bị đè
      expect(['Thường', 'VIP', 'Đôi'].map((l) => t.control(l)!.value)).toEqual(['75.000', '99.000', '180.000']);
      expect(t.locked()).toEqual([false, false]);
    });

    it('Bảng giá lỗi mà vẫn lưu nháp: chỉ gửi giá đã gõ, server tự lấy phần còn lại', async () => {
      const t = await setup((h) => h.preset.set({ roomId: 'r1', startMs: at('22:00') }), null);
      await t.choose('Phim', 'Biệt Đội Mèo Mây');
      refuse(t.one('GET', PRICES_URL), 503, 'HTTP_503');
      await t.settle();
      await t.type('VIP', '99000');
      await t.click('Lưu nháp');
      expect(t.one('POST', SHOWS).request.body.prices).toEqual({ VIP: 99_000 });
    });
  });

  describe('lưu', () => {
    it('chọn 3D, lồng tiếng; lưu xong mới gọi mở bán', async () => {
      const t = await filled();
      await t.click('3D');
      await t.click('Lồng tiếng');
      expect(t.pressed()).toEqual(['3D', 'Lồng tiếng']);
      await t.click('Lưu và mở bán');
      const r = t.one('POST', SHOWS);
      expect(r.request.body).toMatchObject({ format: '3D', language: 'DUB' });
      t.ctrl.expectNone(OPEN);
      expect([t.locked(), t.button('Lưu và mở bán')!.getAttribute('aria-busy'), t.button('Lưu nháp')!.getAttribute('aria-busy')]).toEqual([[true, true], 'true', null]);
      r.flush(MADE);
      await t.settle();
      expect(t.host.saved).toEqual([]);
      const o = t.one('POST', OPEN);
      expect(o.request.body).toEqual({ ids: ['new'] });
      o.flush([{ id: 'new', ok: true, code: null }]);
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: true, openError: null }]);
    });

    it('bấm Lưu hai lần, Enter thêm một lần: chỉ một POST', async () => {
      const t = await filled();
      const [draft, open] = [t.button('Lưu nháp')!, t.button('Lưu và mở bán')!];
      draft.click();
      draft.click();
      open.click();
      t.$('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await t.settle();
      t.$('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await t.settle();
      t.one('POST', SHOWS).flush(MADE);
      await t.settle();
      expect(t.host.saved).toHaveLength(1);
      t.ctrl.verify();
    });

    it('Enter trong ô là lưu nháp, không mở bán', async () => {
      const t = await filled();
      expect([t.button('Lưu nháp')!.type, t.button('Lưu nháp')!.form === t.$('form'), t.button('Lưu và mở bán')!.type]).toEqual(['submit', true, 'button']);
      t.$('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await t.settle();
      t.one('POST', SHOWS).flush(MADE);
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('lưu xong mở bán lỗi', async () => {
      const t = await filled();
      await t.click('Lưu và mở bán');
      t.one('POST', SHOWS).flush(MADE);
      await t.settle();
      t.one('POST', OPEN).flush([{ id: 'new', ok: false, code: 'PRICE_MISSING' }]);
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: 'chưa đặt giá ghế' }]);
    });

    it.each([
      ['đã mở', 'ON_SALE', true, null],
      ['còn nháp', 'DRAFT', false, 'chưa nhận được phản hồi, suất còn Nháp thì bạn mở bán lại nhé'],
    ])('lưu xong mở bán mất phản hồi, lịch mới thấy suất %s', async (_, status, opened, openError) => {
      const t = await filled();
      await t.click('Lưu và mở bán');
      t.one('POST', SHOWS).flush(MADE);
      await t.settle();
      t.host.fresh = [{ ...MADE, status }];
      lost(t.one('POST', OPEN));
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened, openError }]);
      t.ctrl.verify();
    });

    it('bị từ chối thì hiện lời server, giữ form', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      refuse(t.one('POST', SHOWS), 403, 'FORBIDDEN', 'Không có quyền');
      await t.settle();
      expect([t.alert(), t.time(), t.locked(), t.host.reload.mock.calls.length]).toEqual(['Không có quyền', '22:00', [false, false], 0]);
    });
  });

  describe('trùng giờ từ server', () => {
    it('409 thì tải lại lịch và chỉ ra suất vướng', async () => {
      const t = await filled();
      await t.type('VIP', '99000');
      await t.click('Lưu nháp');
      t.host.fresh = [show('other', '21:30', 1, 3)];
      refuse(t.one('POST', SHOWS), 409, 'SHOWTIME_OVERLAP', 'Phòng đã có suất chiếu trùng giờ');
      await t.settle();
      expect(t.timeError()).toBe('Trùng suất 21:30 Bóng Đêm Thứ Bảy, dọn phòng đến 23:23');
      expect([t.button('Dùng 23:30') !== undefined, t.locked(), t.alert()]).toEqual([true, [true, true], '']);
      // giữ những gì đã điền, con trỏ về ô giờ
      expect([t.chosen('Phim'), t.time(), t.control('VIP')!.value]).toEqual(['Biệt Đội Mèo Mây · 92 phút · T13', '22:00', '99.000']);
      expect(document.activeElement).toBe(t.control('Giờ bắt đầu'));
      expect(t.host.saved).toEqual([]);
    });

    it.each([['lịch mới không thấy suất vướng', []], ['lịch tải lại lỗi', undefined]])('409 mà %s thì hiện lời server, sửa giờ thì hết', async (_, fresh) => {
      const t = await filled();
      await t.click('Lưu nháp');
      t.host.fresh = fresh;
      refuse(t.one('POST', SHOWS), 409, 'SHOWTIME_OVERLAP', 'Phòng đã có suất chiếu trùng giờ');
      await t.settle();
      expect([t.timeError(), t.locked()]).toEqual(['Phòng đã có suất chiếu trùng giờ', [true, true]]);
      await t.type('Giờ bắt đầu', '22:30');
      expect([t.timeError(), t.locked()]).toEqual(['', [false, false]]);
    });
  });

  describe('mất phản hồi khi tạo', () => {
    it.each([['mất mạng', lost], ['504', (r: TestRequest) => refuse(r, 504, 'HTTP_504')]])('mất phản hồi khi lưu mà suất đã có thì coi là đã lưu (%s)', async (_, fail) => {
      const t = await filled((h) => h.around.set([NIGHT]));
      await t.click('Lưu nháp');
      t.host.fresh = [NIGHT, MADE];
      fail(t.one('POST', SHOWS));
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('lịch tự làm mới đã có suất vừa tạo ngay lúc còn chờ phản hồi: không báo trùng với chính nó', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      t.host.around.set([MADE]);
      await t.settle();
      expect(t.timeError()).toBe('');
      t.host.fresh = [MADE];
      lost(t.one('POST', SHOWS));
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: null }]);
    });

    it('lưu và mở bán mà mất phản hồi lúc lưu: suất đã có thì mở bán tiếp', async () => {
      const t = await filled();
      await t.click('Lưu và mở bán');
      t.host.fresh = [MADE];
      lost(t.one('POST', SHOWS));
      await t.settle();
      t.one('POST', OPEN).flush([{ id: 'new', ok: true, code: null }]);
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: true, openError: null }]);
    });

    it('suất cùng giờ, cùng phim mà khác giá là của người khác: báo trùng', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      t.host.fresh = [{ ...MADE, prices: { ...PRICES, VIP: 1 } }];
      lost(t.one('POST', SHOWS));
      await t.settle();
      expect([t.host.saved, t.timeError(), t.alert()]).toEqual([[], 'Trùng suất 22:00 Biệt Đội Mèo Mây, dọn phòng đến 23:47', '']);
    });

    it('chưa có suất thì báo, giữ form, bấm lại được; lần đầu đến muộn thì cũng chỉ một suất', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      t.host.fresh = [];
      lost(t.one('POST', SHOWS));
      await t.settle();
      expect([t.alert(), t.time(), t.locked(), t.host.saved]).toEqual([LOST, '22:00', [false, false], []]);
      await t.click('Lưu nháp');
      // lần đầu vừa ghi xong nên lần hai bị báo trùng với chính nó
      t.host.fresh = [MADE];
      refuse(t.one('POST', SHOWS), 409, 'SHOWTIME_OVERLAP', 'Phòng đã có suất chiếu trùng giờ');
      await t.settle();
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('lịch cũng không tải được: có mạng lại mới thấy suất, không báo trùng với chính nó, bấm lưu không gửi nữa', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      lost(t.one('POST', SHOWS));
      t.host.offline.set(true);
      await t.settle();
      expect([t.alert(), t.locked()]).toEqual([UNKNOWN, [true, true]]);
      t.host.offline.set(false);
      t.host.around.set([MADE]);
      await t.settle();
      expect([t.timeError(), t.locked()]).toEqual(['', [false, false]]);
      await t.click('Lưu nháp');
      expect(t.host.saved).toEqual([{ show: MADE, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('mất phản hồi rồi đổi giá: sửa tiếp suất đã tạo, không báo trùng với nó, không tạo suất thứ hai', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      lost(t.one('POST', SHOWS));
      await t.settle();
      await t.type('VIP', '120000');
      t.host.around.set([MADE]);
      await t.settle();
      expect([t.timeError(), t.button('Dùng 22:00'), t.locked()]).toEqual(['', undefined, [false, false]]);
      t.host.fresh = [MADE];
      await t.click('Lưu nháp');
      const r = t.one('PUT', `${SHOWS}/new`);
      expect([r.request.body.startsAt, r.request.body.prices]).toEqual([MADE.startsAt, { VIP: 120_000 }]);
      const now = { ...MADE, prices: { ...PRICES, VIP: 120_000 } };
      r.flush(now);
      await t.settle();
      expect(t.host.saved).toEqual([{ show: now, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('mất phản hồi, chưa xem được lịch mà đã đổi giờ: chưa rõ thì không gửi thêm', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      lost(t.one('POST', SHOWS));
      await t.settle();
      await t.type('Giờ bắt đầu', '15:00');
      await t.click('Lưu nháp');
      expect([t.alert(), t.host.saved]).toEqual(['Chưa tải được lịch mới nên chưa rõ đã lưu chưa. Bạn bấm lưu lại nhé.', []]);
      t.ctrl.verify();
    });

    it('server lỗi thì không đổ cho mạng', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      t.host.fresh = [];
      refuse(t.one('POST', SHOWS), 500, 'INTERNAL');
      await t.settle();
      expect(t.alert()).toBe('Máy chủ đang lỗi nên chưa lưu được. Bạn bấm lưu lại nhé.');
    });
  });

  describe('sửa suất', () => {
    const OLD = show('s', '20:00', 1, 3, { format: '3D', language: 'DUB', prices: { NORMAL: 80_000, VIP: 100_000, COUPLE: 0 } });
    const edit = (init: (h: Host) => void = () => undefined) =>
      setup((h) => {
        h.edit.set(OLD);
        h.around.set([OLD]);
        // Trước khi gửi, form xem lại lịch mới nhất.
        h.fresh = [OLD];
        init(h);
      }, null);

    it('điền sẵn, không báo trùng với chính nó, chỉ gửi loại giá đã sửa', async () => {
      const t = await edit();
      expect([text(t.$('.cb-dialog__title')), t.chosen('Phim'), t.chosen('Phòng'), t.time(), t.pressed()]).toEqual([
        'Sửa suất', 'Bóng Đêm Thứ Bảy · 98 phút · T13', 'Phòng 1 · 3 ghế', '20:00', ['3D', 'Lồng tiếng'],
      ]);
      expect(['Thường', 'VIP', 'Đôi'].map((l) => t.control(l)!.value)).toEqual(['80.000', '100.000', '0']);
      expect([t.timeError(), t.locked()]).toEqual(['', [false, true]]);
      await t.type('Giờ bắt đầu', '20:15');
      expect(t.timeError()).toBe('');
      await t.type('VIP', '1');
      await t.type('VIP', '100000');
      await t.type('Đôi', '180000');
      await t.click('Lưu nháp');
      const r = t.one('PUT', `${SHOWS}/s`);
      expect(r.request.body).toEqual({ roomId: 'r1', movieId: 'm3', startsAt: new Date(at('20:15')).toISOString(), format: '3D', language: 'DUB', prices: { COUPLE: 180_000 } });
      r.flush({ ...OLD, startsAt: r.request.body.startsAt });
      await t.settle();
      expect(t.host.saved.map((s) => [s.show.id, s.opened])).toEqual([['s', false]]);
      // không hỏi Bảng giá
      t.ctrl.verify();
    });

    it('phim đang chiếu suất này đã ngừng, hoặc vừa thêm chưa có trong danh sách, vẫn chọn sẵn', async () => {
      const a = await edit((h) => h.movies.set(MOVIES.map((m) => ({ ...m, status: 'STOPPED' as const }))));
      expect([a.options('Phim'), a.chosen('Phim')]).toEqual([['Bóng Đêm Thứ Bảy · 98 phút · T13'], 'Bóng Đêm Thứ Bảy · 98 phút · T13']);
      TestBed.resetTestingModule();
      const b = await edit((h) => h.movies.set([MOVIES[0]]));
      expect([b.chosen('Phim'), b.button('Lưu nháp')!.disabled]).toEqual(['Bóng Đêm Thứ Bảy · 98 phút', false]);
      expect(text(b.$('.sf-end'))).toBe('Kết thúc 21:38 · dọn phòng đến 21:53.');
    });

    it('mất phản hồi: suất đã mang giá trị vừa gửi thì coi là đã lưu', async () => {
      const t = await edit();
      await t.type('VIP', '120000');
      await t.click('Lưu nháp');
      const now = { ...OLD, prices: { ...OLD.prices, VIP: 120_000 } };
      t.host.fresh = [now];
      lost(t.one('PUT', `${SHOWS}/s`));
      await t.settle();
      expect(t.host.saved).toEqual([{ show: now, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('mất phản hồi mà suất còn như cũ: báo, bấm lại thì gửi lại', async () => {
      const t = await edit();
      await t.type('VIP', '120000');
      await t.click('Lưu nháp');
      t.host.fresh = [OLD];
      lost(t.one('PUT', `${SHOWS}/s`));
      await t.settle();
      expect([t.alert(), t.control('VIP')!.value, t.host.saved]).toEqual([LOST, '120.000', []]);
      await t.click('Lưu nháp');
      t.one('PUT', `${SHOWS}/s`).flush(OLD);
      await t.settle();
      expect(t.host.saved).toHaveLength(1);
    });

    it.each([
      ['được mở bán', 'ON_SALE'],
      ['bị hủy', 'CANCELLED'],
    ])('người khác làm suất %s lúc đang sửa: báo đúng, giữ những gì đã điền', async (what, status) => {
      const t = await edit();
      await t.type('Giờ bắt đầu', '20:30');
      await t.click('Lưu nháp');
      t.host.fresh = [{ ...OLD, status }];
      refuse(t.one('PUT', `${SHOWS}/s`), 409, 'SHOWTIME_NOT_DRAFT', 'Chỉ sửa được suất nháp');
      await t.settle();
      expect([t.alert(), t.time(), t.locked(), t.host.saved]).toEqual([`Suất này vừa ${what} nên không sửa được nữa.`, '20:30', [true, true], []]);
    });

    /** Người khác dời OLD sang 21:00. */
    const MOVED: ShowtimeView = { ...OLD, startsAt: new Date(at('21:00')).toISOString(), endsAt: new Date(at('22:53')).toISOString() };
    const MOVED_TEXT = 'Suất này vừa được người khác sửa thành 21:00 Bóng Đêm Thứ Bảy, Phòng 1, 3D · Lồng tiếng. Lấy bản mới thì ô bạn đã đổi vẫn giữ. Lấy bản mới';

    it('người khác dời giờ suất đang sửa: báo, khóa lưu; lấy bản mới thì theo giờ mới, giữ ô mình đã đổi', async () => {
      const t = await edit();
      await t.type('VIP', '120000');
      t.host.around.set([MOVED]);
      await t.settle();
      expect([t.alert(), t.locked()]).toEqual([MOVED_TEXT, [true, true]]);
      await t.click('Lấy bản mới');
      expect([t.alert(), t.time(), t.control('VIP')!.value, t.locked()[0]]).toEqual(['', '21:00', '120.000', false]);
      expect(document.activeElement).toBe(t.control('Giờ bắt đầu'));
      t.host.fresh = [MOVED];
      await t.click('Lưu nháp');
      const r = t.one('PUT', `${SHOWS}/s`);
      expect([r.request.body.startsAt, r.request.body.prices]).toEqual([MOVED.startsAt, { VIP: 120_000 }]);
    });

    it('lấy bản mới khi mình cũng đã đổi giờ: giữ giờ của mình, nhận phòng, phim, định dạng, giá mới', async () => {
      const t = await edit();
      await t.type('Giờ bắt đầu', '20:30');
      t.host.around.set([{ ...OLD, roomId: 'r2', roomName: 'Phòng 2', movieId: 'm4', movieTitle: 'Biệt Đội Mèo Mây', format: '2D', language: 'SUB', prices: { ...OLD.prices, NORMAL: 85_000 } }]);
      await t.settle();
      await t.click('Lấy bản mới');
      expect([t.time(), t.chosen('Phòng'), t.chosen('Phim'), t.pressed(), t.control('Thường')!.value]).toEqual([
        '20:30', 'Phòng 2 · 2 ghế', 'Biệt Đội Mèo Mây · 92 phút · T13', ['2D', 'Phụ đề'], '85.000',
      ]);
    });

    it('lịch trên màn còn cũ: bấm lưu thì xem lịch mới trước, không gửi giờ cũ', async () => {
      const t = await edit();
      await t.type('VIP', '120000');
      t.host.fresh = [MOVED];
      await t.click('Lưu nháp');
      expect([t.alert(), t.time(), t.locked(), t.host.saved]).toEqual([MOVED_TEXT, '20:00', [true, true], []]);
      t.ctrl.verify();
    });

    it('không xem được lịch mới thì chưa gửi', async () => {
      const t = await edit();
      t.host.fresh = undefined;
      await t.click('Lưu nháp');
      expect([t.alert(), t.locked()[0], t.host.saved]).toEqual(['Chưa tải được lịch mới nên chưa lưu được. Bạn bấm lưu lại nhé.', false, []]);
      t.ctrl.verify();
    });

    it('sửa mất phản hồi, lịch tự tải lại thấy đúng bản vừa gửi: không đổ cho người khác', async () => {
      const t = await edit();
      await t.type('Giờ bắt đầu', '21:00');
      await t.click('Lưu nháp');
      t.host.fresh = undefined;
      lost(t.one('PUT', `${SHOWS}/s`));
      await t.settle();
      t.host.around.set([MOVED]);
      await t.settle();
      expect([t.alert(), t.locked()[0]]).toEqual([UNKNOWN, false]);
      await t.click('Lưu nháp');
      expect(t.host.saved).toEqual([{ show: MOVED, opened: false, openError: null }]);
      t.ctrl.verify();
    });

    it('lịch tự làm mới thấy suất đã mở bán thì khóa luôn, không đợi bấm lưu', async () => {
      const t = await edit();
      expect(t.locked()[0]).toBe(false);
      t.host.around.set([{ ...OLD, status: 'ON_SALE' }]);
      await t.settle();
      expect([t.alert(), t.locked()]).toEqual(['Suất này vừa được mở bán nên không sửa được nữa.', [true, true]]);
    });

    it('trùng giờ khi sửa: 409 chỉ ra suất vướng, không phải chính nó', async () => {
      const t = await edit();
      await t.type('Giờ bắt đầu', '20:30');
      await t.click('Lưu nháp');
      t.host.fresh = [OLD, show('z', '22:00', 1, 4)];
      refuse(t.one('PUT', `${SHOWS}/s`), 409, 'SHOWTIME_OVERLAP');
      await t.settle();
      expect(t.timeError()).toBe('Trùng suất 22:00 Biệt Đội Mèo Mây, dọn phòng đến 23:47');
    });
  });

  describe('hộp thoại', () => {
    it('mở thì con trỏ ở ô Phim; Esc đóng, focus về nút mở', async () => {
      const t = await setup();
      expect(document.activeElement).toBe(t.control('Phim'));
      await t.key('Escape');
      expect([t.$('.cb-dialog'), document.activeElement === t.$('#open')]).toEqual([null, true]);
    });

    it('bấm trượt ra nền không làm mất những gì đã điền', async () => {
      const t = await filled();
      t.$('.cb-scrim')!.click();
      await t.settle();
      expect(t.time()).toBe('22:00');
    });

    it('đang gửi thì Esc và nút đóng không có tác dụng; gửi lỗi thì đóng được lại', async () => {
      const t = await filled();
      expect(t.button('Đóng')).toBeDefined();
      await t.click('Lưu nháp');
      await t.key('Escape');
      expect([t.$('.cb-dialog') !== null, t.button('Đóng')]).toEqual([true, undefined]);
      refuse(t.one('POST', SHOWS), 403, 'FORBIDDEN', 'Không có quyền');
      await t.settle();
      await t.key('Escape');
      expect(t.$('.cb-dialog')).toBeNull();
    });

    it('Esc ngay sau khi bấm lưu, chưa kịp vẽ lại, cũng không đóng form', async () => {
      const t = await filled();
      t.button('Lưu nháp')!.click();
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await t.settle();
      expect(t.$('.cb-dialog')).not.toBeNull();
      t.one('POST', SHOWS);
    });

    it('mất mạng thì khóa hai nút và nói rõ', async () => {
      const t = await filled();
      t.host.offline.set(true);
      await t.settle();
      expect([t.alert(), t.locked()]).toEqual(['Mất kết nối mạng. Nút lưu mở lại khi có mạng.', [true, true]]);
      t.host.offline.set(false);
      await t.settle();
      expect([t.alert(), t.locked()]).toEqual(['', [false, false]]);
    });

    it('hết phiên thì để hộp thoại hết phiên lo, giữ form', async () => {
      const t = await filled();
      await t.click('Lưu nháp');
      refuse(t.one('POST', SHOWS), 401, 'UNAUTHORIZED');
      await t.settle();
      expect([t.alert(), t.time(), t.locked(), t.host.saved]).toEqual(['', '22:00', [false, false], []]);
    });

    it('bị đóng lúc đang lưu và mở bán (đổi ngày): vẫn mở bán xong, không lỗi', async () => {
      const t = await filled();
      await t.click('Lưu và mở bán');
      const r = t.one('POST', SHOWS);
      t.host.shown.set(false);
      await t.settle();
      r.flush(MADE);
      await t.settle();
      t.one('POST', OPEN).flush([{ id: 'new', ok: true, code: null }]);
      await t.settle();
      expect(t.host.saved).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('lịch làm mới lúc đang điền: giữ nguyên những gì đã chọn', async () => {
    const t = await setup();
    await t.choose('Phim', 'Biệt Đội');
    await t.choose('Phòng', 'Phòng 2');
    await t.type('Giờ bắt đầu', '10:00');
    await t.type('Thường', '60000');
    t.host.around.set([show('a', '15:00', 2, 1, { day: DAY })]);
    t.host.rooms.set([{ ...R1 }, { ...R2 }]);
    t.host.movies.set([...MOVIES]);
    await t.settle();
    expect([t.chosen('Phim'), t.chosen('Phòng'), t.time(), t.control('Thường')!.value]).toEqual(['Biệt Đội Mèo Mây · 92 phút · T13', 'Phòng 2 · 2 ghế', '10:00', '60.000']);
  });
});
