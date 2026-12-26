import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Provider } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CinemaView, MovieView, ShowtimeView, TENANT_SLUG } from '@cinema/api-client';
import { TenantStore } from '../../core/tenant.store';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { HomePage } from './home.page';

const CORE = '/api/v1/core/public';
const AVAIL = '/api/v1/booking/showtimes/availability';
const TENANT = `${CORE}/tenant`;

const CINEMAS: CinemaView[] = [
  { id: 'c1', name: 'Mây Xanh Quận 1', address: 'Quận 1', openingHours: null },
  { id: 'c2', name: 'Mây Xanh Thủ Đức', address: 'TP Thủ Đức', openingHours: null },
];

const movie = (id: string, title: string, status: MovieView['status'], releaseDate: string | null = null): MovieView => ({
  id,
  title,
  durationMinutes: 120,
  ageRating: 'T13',
  genres: ['Hành động'],
  language: null,
  description: null,
  director: null,
  castNames: null,
  posterUrl: null,
  releaseDate,
  version: 0,
  status,
});

const MOVIES = [
  movie('m1', 'Hành Tinh Cuối Cùng', 'NOW_SHOWING'),
  movie('m2', 'Mùa Hè Ở Phố Cũ', 'NOW_SHOWING'),
  movie('m3', 'Bóng Đêm Thứ Bảy', 'NOW_SHOWING'),
  movie('m5', 'Cuộc Đua Cuối Năm', 'COMING_SOON', '2026-12-19'),
];

const st = (id: string, movieId: string, startsAt: string): ShowtimeView => ({
  id,
  cinemaId: 'c1',
  roomId: 'r1',
  roomName: 'Phòng 1',
  movieId,
  movieTitle: '',
  startsAt,
  endsAt: startsAt,
  salesCloseAt: null,
  format: '2D',
  language: 'SUB',
  status: 'ON_SALE',
  prices: {},
});

function setup(inputs: { cum?: string; ngay?: string } = {}, tenant: Provider = provideFakeTenant()) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), tenant] });
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const ctrl = TestBed.inject(HttpTestingController);
  const f: ComponentFixture<HomePage> = TestBed.createComponent(HomePage);
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  const el = f.nativeElement as HTMLElement;
  // Chờ promise của loader chạy xong rồi vẽ lại.
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
  };
  const showtimesReq = (date?: string): TestRequest =>
    ctrl.expectOne((r) => r.url === `${CORE}/showtimes` && (!date || r.params.get('date') === date), `showtimes ${date ?? ''}`);
  const boot = async (cinemas = CINEMAS) => {
    await settle();
    ctrl.expectOne(`${CORE}/cinemas`).flush(cinemas);
    ctrl.expectOne(`${CORE}/movies`).flush(MOVIES);
    await settle();
  };
  const flushDay = async (req: TestRequest, list: ShowtimeView[]) => {
    req.flush(list);
    await settle();
    if (list.length) ctrl.expectOne((r) => r.url === AVAIL).flush(list.map((s) => ({ showtimeId: s.id, available: 50, total: 100 })));
    await settle();
  };
  return { f, el, ctrl, nav, settle, boot, showtimesReq, flushDay };
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T03:00:00Z')); // T7 12/12 giờ VN
  });
  afterEach(() => vi.useRealTimers());

  it('đang tải', async () => {
    const { el, boot, showtimesReq } = setup();
    await boot();
    showtimesReq('2026-12-12');
    const busy = el.querySelector('[aria-busy="true"]')!;
    expect(busy.getAttribute('aria-label')).toBe('Đang tải lịch chiếu');
    expect(busy.querySelectorAll('.cb-movie').length).toBe(3);
  });

  it('có phim', async () => {
    const { f, el, boot, showtimesReq, flushDay } = setup();
    await boot();
    expect(el.querySelector('.cb-logo__name')!.textContent).toContain('Rạp Mây Xanh');
    // data-theme trên .fl sẽ khai lại --brand, che màu rạp applyBrand đặt ở <html>.
    expect(el.querySelector('.fl')!.hasAttribute('data-theme')).toBe(false);
    await flushDay(showtimesReq('2026-12-12'), [st('s1', 'm1', '2026-12-12T12:30:00Z'), st('s2', 'm2', '2026-12-12T05:00:00Z')]);
    expect(el.querySelector('[aria-busy="true"]')).toBeNull();
    const cards = [...el.querySelectorAll('.cb-movie')];
    expect(cards.length).toBe(2);
    expect(cards.map((c) => c.querySelector('.cb-movie__title')!.textContent!.trim())).toEqual(['Mùa Hè Ở Phố Cũ', 'Hành Tinh Cuối Cùng']);
    expect(cards[1].querySelector('a.cb-showtime')!.getAttribute('href')).toBe('/suat/s1/chon-ghe');
    const tabs = [...el.querySelectorAll('.cb-tab')];
    expect(tabs[0].textContent).toContain('Đang chiếu');
    expect(tabs[0].querySelector('.cb-tab__count')!.textContent).toBe('2');
    expect(tabs[1].querySelector('.cb-tab__count')!.textContent).toBe('1');

    (tabs[1] as HTMLButtonElement).click();
    await f.whenStable();
    const soon = [...el.querySelectorAll('.cb-movie')];
    expect(soon.length).toBe(1);
    expect(soon[0].querySelector('.cb-movie__badge')!.textContent).toContain('Khởi chiếu 19/12');
  });

  it('ngày không có suất', async () => {
    const { el, nav, boot, showtimesReq, flushDay, settle } = setup({ ngay: '2026-12-14' });
    await boot();
    await flushDay(showtimesReq('2026-12-14'), []);
    expect(el.querySelector('.cb-state__title')!.textContent).toBe('Chưa có suất chiếu cho T2 · 14/12');
    const btn = el.querySelector<HTMLButtonElement>('.cb-state__actions button')!;
    expect(btn.textContent!.trim()).toBe('Xem T7 · 12/12');
    btn.click();
    await settle();
    expect(nav).toHaveBeenCalledWith([], { queryParams: { cum: 'c1', ngay: '2026-12-12' }, replaceUrl: true, scroll: 'manual' });
    showtimesReq('2026-12-12');
  });

  it('đổi ngày nhanh: phản hồi cũ về sau không ghi đè', async () => {
    const { el, ctrl, boot, showtimesReq, flushDay, settle } = setup();
    await boot();
    await flushDay(showtimesReq('2026-12-12'), [st('s0', 'm3', '2026-12-12T12:30:00Z')]);
    const chips = () => [...el.querySelectorAll<HTMLButtonElement>('button.cb-date')];
    chips()[1].click();
    await settle();
    const r13 = showtimesReq('2026-12-13');
    chips()[2].click();
    await settle();
    const r14 = showtimesReq('2026-12-14');
    await flushDay(r14, [st('s14', 'm2', '2026-12-14T12:30:00Z')]);
    r13.flush([st('s13', 'm1', '2026-12-13T12:30:00Z')]);
    await settle();
    ctrl.match((r) => r.url === AVAIL).forEach((r) => r.flush([]));
    await settle();
    const titles = [...el.querySelectorAll('.cb-movie__title')].map((t) => t.textContent!.trim());
    expect(titles).toEqual(['Mùa Hè Ở Phố Cũ']);
    expect(chips()[2].getAttribute('aria-pressed')).toBe('true');
  });

  it('lỗi và thử lại', async () => {
    const { el, boot, showtimesReq, settle } = setup();
    await boot();
    showtimesReq('2026-12-12').flush('x', { status: 500, statusText: 'Server Error' });
    await settle();
    const state = el.querySelector('.cb-state')!;
    expect(state.querySelector('.cb-state__desc')!.textContent).toBe('Có lỗi xảy ra phía chúng tôi. Bạn thử lại sau ít phút nhé.');
    const retry = [...state.querySelectorAll('button')].find((b) => b.textContent!.includes('Thử lại'))!;
    retry.click();
    await settle();
    showtimesReq('2026-12-12');
  });

  it('thử lại cũng tải lại rạp khi lần đầu lỗi', async () => {
    const { el, ctrl, boot, showtimesReq, settle } = setup({}, { provide: TENANT_SLUG, useValue: 'may-xanh' });
    const store = TestBed.inject(TenantStore);
    const p = store.ensure();
    ctrl.expectOne(TENANT).error(new ProgressEvent('error'));
    expect(await p).toBe('error');
    await boot();
    showtimesReq('2026-12-12').error(new ProgressEvent('error'));
    await settle();
    [...el.querySelectorAll<HTMLButtonElement>('.cb-state button')].find((b) => b.textContent!.includes('Thử lại'))!.click();
    await settle();
    ctrl.expectOne(TENANT).flush({ name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: null });
    showtimesReq('2026-12-12');
    await settle();
    expect(store.state()).toBe('ready');
  });

  it('rạp chưa có cụm nào mở bán: không có ô chọn cụm, trạng thái trống có nghĩa; Sắp chiếu vẫn xem được', async () => {
    const { f, el, ctrl, boot } = setup({ cum: 'c1' });
    await boot([]);
    expect([el.querySelector('[aria-busy="true"]'), el.querySelector('select')]).toEqual([null, null]);
    expect(el.querySelector('.cb-state__title')!.textContent).toBe('Rạp chưa mở bán suất nào');
    expect(el.querySelector('.cb-state__desc')!.textContent).toBe('Lịch chiếu sẽ hiện ở đây khi rạp mở bán. Bạn quay lại sau nhé.');
    expect(el.querySelector('.cb-state__actions')).toBeNull();
    ctrl.verify();
    el.querySelectorAll<HTMLButtonElement>('.cb-tab')[1].click();
    await f.whenStable();
    expect(el.querySelectorAll('.cb-movie')).toHaveLength(1);
  });

  it('cum lạ dùng cụm đầu; cum hợp lệ thì dùng đúng cụm', async () => {
    let s = setup({ cum: 'x' });
    await s.boot();
    expect(s.showtimesReq().request.params.get('cinemaId')).toBe('c1');
    TestBed.resetTestingModule();
    s = setup({ cum: 'c2' });
    await s.boot();
    expect(s.showtimesReq().request.params.get('cinemaId')).toBe('c2');
    const select = s.el.querySelector<HTMLSelectElement>('select')!;
    expect(select.value).toBe('c2');
    expect(s.el.querySelector('label.cb-field__label')!.textContent).toBe('Cụm rạp');
  });
});
