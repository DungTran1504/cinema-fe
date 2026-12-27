import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MovieView, SeatMapSnapshot, SeatStateDto, ShowtimeDetail, TENANT_SLUG, tenantInterceptor } from '@cinema/api-client';
import { Connection, SeatSocket, SnapshotMsg } from '@cinema/realtime';
import { routes } from '../app.routes';
import { saveHold } from '../pages/seats/hold.store';

const TENANT = '/api/v1/core/public/tenant';
const SHOW = '/api/v1/core/public/showtimes/s1';
const B = '/api/v1/booking';
const ON = { name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: null, onlineSalesEnabled: true, locked: false };
const OFF = { ...ON, onlineSalesEnabled: false };
const LOCKED = { ...OFF, locked: true };
const PAUSED = 'Rạp Mây Xanh đang tạm dừng bán vé trên trang này.';
const COUNTER = `${PAUSED} Bạn vẫn mua được vé tại quầy của rạp.`;

const MOVIE: MovieView = {
  id: 'm1', title: 'Hành Tinh Cuối Cùng', durationMinutes: 128, ageRating: 'T13', genres: [], language: null,
  description: null, director: null, castNames: null, posterUrl: null, releaseDate: '2026-12-05', status: 'NOW_SHOWING', version: 0,
};
const DETAIL: ShowtimeDetail = {
  id: 's1', movie: MOVIE, cinemaId: 'c1', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z',
  endsAt: '2026-12-12T14:38:00Z', salesCloseAt: '2026-12-12T12:45:00Z', format: '2D', language: 'SUB', status: 'ON_SALE',
  prices: { NORMAL: 75000 },
};
const seat = (seatId: string, label: string, col: number, status = 'AVAILABLE'): SeatStateDto => ({ seatId, label, type: 'NORMAL', price: 75000, status, heldBy: null, row: 0, col, span: 1 });
const SNAP: SeatMapSnapshot = {
  showtimeId: 's1', version: 1, salesStatus: 'ON_SALE', salesCloseAt: '2026-12-12T12:45:00Z', startsAt: '2026-12-12T12:30:00Z',
  movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', rows: 1, cols: 3, rowLabels: ['A'],
  seats: [seat('a1', 'A1', 0), seat('a2', 'A2', 1), seat('a3', 'A3', 2)],
};

type Reply = object | ((r: TestRequest) => void);

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const refuse = (r: TestRequest) => r.flush({ code: 'ONLINE_SALES_PAUSED', message: 'x', details: {} }, { status: 409, statusText: 'x' });
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));

/** App thật từ route tới chữ trên trang, TenantStore thật; chỉ giả HTTP và WebSocket. */
async function setup(url: string, first: Reply) {
  const feed = {
    snapshot: signal<SnapshotMsg>({ type: 'snapshot', ...SNAP }),
    seats: signal(Object.fromEntries(SNAP.seats.map((s) => [s.seatId, { status: s.status, heldBy: s.heldBy }]))),
    connection: signal<Connection>('live'),
    version: signal(1),
    error: signal(null),
    resync: vi.fn(),
    close: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideLocationMocks(),
      provideHttpClient(withInterceptors([tenantInterceptor])),
      provideHttpClientTesting(),
      { provide: TENANT_SLUG, useValue: 'may-xanh' },
      { provide: SeatSocket, useValue: { watch: () => feed } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const root = harness.fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r));
      harness.detectChanges();
    }
  };
  const go = async (to: string) => {
    void router.navigateByUrl(to);
    await settle();
  };
  /** Trả lời mọi lần hỏi rạp đang chờ; trả số lần. */
  const tenant = async (act: Reply) => {
    const all = ctrl.match(TENANT);
    all.forEach((r) => (typeof act === 'function' ? act(r) : r.flush(act)));
    await settle();
    return all.length;
  };
  const page = () => {
    const el = root.querySelector('app-special-page');
    return el && [text(el.querySelector('.cb-state__title')), text(el.querySelector('.cb-state__desc'))];
  };
  await go(url);
  expect(await tenant(first)).toBe(1);
  return { root, ctrl, router, settle, go, tenant, page };
}

type Page = Awaited<ReturnType<typeof setup>>;

/** Rạp đang bán, khách đang ở màn mua vé thì server báo tạm ngưng. */
const refused = {
  'màn thanh toán': async (first: Reply = ON): Promise<Page> => {
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:07:00Z' });
    const t = await setup('/suat/s1/thanh-toan', first);
    t.ctrl.expectOne(SHOW).flush(DETAIL);
    t.ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(SNAP);
    t.ctrl.expectOne(`${B}/holds/h1`).flush({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T11:07:00Z', seatIds: ['a1'], status: 'ACTIVE' });
    await t.settle();
    for (const [ac, v] of [['name', 'Nguyễn Minh Anh'], ['tel', '0912345678']]) {
      const box = t.root.querySelector<HTMLInputElement>(`input[autocomplete="${ac}"]`)!;
      box.value = v;
      box.dispatchEvent(new Event('input'));
    }
    [...t.root.querySelectorAll('button')].find((b) => text(b).startsWith('Thanh toán'))!.click();
    await t.settle();
    refuse(t.ctrl.expectOne(`${B}/orders`));
    await t.settle();
    return t;
  },
  'màn chọn ghế': async (first: Reply = ON): Promise<Page> => {
    const t = await setup('/suat/s1/chon-ghe', first);
    t.ctrl.expectOne(SHOW).flush(DETAIL);
    t.ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(SNAP);
    await t.settle();
    t.root.querySelector<HTMLButtonElement>('button[data-seat="a1"]')!.click();
    await t.settle();
    refuse(t.ctrl.expectOne(`${B}/holds`));
    await t.settle();
    return t;
  },
};

describe('rạp tạm ngưng bán online: từ lời từ chối tới chữ trên trang', () => {
  // Nạp sẵn mã các trang để chuyển trang không phải chờ tải.
  beforeAll(() => Promise.all([import('../pages/checkout/checkout.page'), import('../pages/seats/seats.page'), import('../pages/special/special.page'), import('../pages/home/home.page'), import('../pages/lookup/lookup.page')]));
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T11:00:00Z'));
    vi.stubGlobal('ResizeObserver', class { observe = () => undefined; disconnect = () => undefined; });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.documentElement.removeAttribute('style');
  });

  describe.each(Object.keys(refused) as (keyof typeof refused)[])('%s bị từ chối', (from) => {
    it.each<[string, Reply, string]>([
      ['rạp bị khóa: không mời ra quầy', LOCKED, PAUSED],
      ['chủ rạp tắt bán online: mời ra quầy', OFF, COUNTER],
      ['backend trước bước 7, chủ rạp tắt: mời ra quầy', { ...OFF, locked: undefined }, COUNTER],
      ['không hỏi lại được: không mời', lose, PAUSED],
      ['server trả bản cũ còn đang bán: vẫn là tạm ngưng, không mời', ON, PAUSED],
    ])('%s', async (_, reply, want) => {
      const t = await refused[from]();
      // chưa có câu trả lời: đã sang trang tạm ngưng nhưng chưa dám mời
      expect(t.page()).toEqual(['Rạp tạm ngưng bán vé online', PAUSED]);
      expect(await t.tenant(reply)).toBe(1);
      expect([t.page(), TestBed.inject(Location).path()]).toEqual([['Rạp tạm ngưng bán vé online', want], from === 'màn chọn ghế' ? '/suat/s1/chon-ghe' : '/suat/s1/thanh-toan']);
      expect(t.ctrl.match(TENANT)).toEqual([]);
    });
  });

  it('lần đầu chưa tải được rạp rồi bị từ chối: chữ chung, biết rạp rồi mới có tên', async () => {
    const t = await refused['màn chọn ghế'](lose);
    expect(t.page()![1]).toBe('Rạp đang tạm dừng bán vé trên trang này.');
    expect([await t.tenant(OFF), t.page()![1]]).toEqual([1, COUNTER]);
  });

  it('chưa hỏi lại được mà khách bấm Tra cứu vé: mở ngay, không chờ', async () => {
    const t = await refused['màn chọn ghế']();
    await t.go('/tra-cuu');
    expect([t.router.url, !!t.root.querySelector('app-lookup-page')]).toEqual(['/tra-cuu', true]);
  });

  describe('rạp mở bán lại: khách vào lại trang mua vé là thấy, không phải tải lại trang', () => {
    const cases: [string, () => Promise<Page>][] = [
      ['đang xem trang thì bị từ chối', async () => { const t = await refused['màn chọn ghế'](); await t.tenant(ON); return t; }],
      ['đang xem trang thì bị từ chối, hỏi lại lỗi', async () => { const t = await refused['màn chọn ghế'](); await t.tenant(lose); return t; }],
      ['mở trang lúc đã khóa', () => setup('/', LOCKED)],
    ];

    it.each(cases)('%s', async (_, open) => {
      const t = await open();
      await t.go('/tra-cuu');
      expect(t.ctrl.match(TENANT)).toEqual([]);
      await t.go('/');
      expect(await t.tenant(ON)).toBe(1);
      expect([!!t.root.querySelector('app-home-page'), t.page()]).toEqual([true, null]);
    });

    it('bị từ chối rồi mọi lần hỏi lại đều lỗi: vẫn ở trang tạm ngưng', async () => {
      const t = await refused['màn chọn ghế']();
      await t.tenant(lose);
      await t.go('/tra-cuu');
      await t.go('/');
      expect([await t.tenant(lose), t.page()?.[1]]).toEqual([1, PAUSED]);
    });

    it.each<[string, Reply, string]>([
      ['vẫn khóa', LOCKED, PAUSED],
      ['nay chỉ còn chủ rạp tắt', OFF, COUNTER],
      ['hỏi lại lỗi: giữ như cũ', lose, PAUSED],
    ])('%s thì vẫn ở trang tạm ngưng, mỗi lần chỉ hỏi một lượt', async (_, reply, want) => {
      const t = await setup('/', LOCKED);
      expect([t.page()![1], t.ctrl.match(TENANT)]).toEqual([PAUSED, []]);
      await t.go('/tra-cuu');
      await t.go('/');
      expect(await t.tenant(reply)).toBe(1);
      expect([t.page()?.[1], t.ctrl.match(TENANT)]).toEqual([want, []]);
    });
  });
});
