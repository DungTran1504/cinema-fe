import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Provider } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CinemaView, MovieView, ShowtimeView, TENANT_SLUG } from '@cinema/api-client';
import { TenantStore } from '../../core/tenant.store';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { MoviePage } from './movie.page';

const CORE = '/api/v1/core/public';
const AVAIL = '/api/v1/booking/showtimes/availability';
const TENANT = `${CORE}/tenant`;

const CINEMAS: CinemaView[] = [
  { id: 'c1', name: 'Mây Xanh Quận 1', address: 'Quận 1, TP Hồ Chí Minh', openingHours: null },
  { id: 'c2', name: 'Mây Xanh Thủ Đức', address: 'TP Thủ Đức, TP Hồ Chí Minh', openingHours: null },
];

const MOVIE: MovieView = {
  id: 'm1',
  title: 'Hành Tinh Cuối Cùng',
  durationMinutes: 128,
  ageRating: 'T13',
  genres: ['Khoa học viễn tưởng', 'phiêu lưu'],
  language: 'Tiếng Anh · phụ đề / lồng tiếng Việt',
  description: 'Năm 2187, phi hành đoàn cuối cùng của trạm Ánh Dương bắt được tín hiệu.',
  director: 'Lâm Hoài Nam',
  castNames: 'Vũ Ngọc Hân, Đặng Quốc Bảo, Trịnh Mai Anh',
  posterUrl: null,
  releaseDate: '2026-12-05',
  status: 'NOW_SHOWING',
  version: 0,
};

const st = (id: string, cinemaId: string, startsAt: string, format = '2D', language = 'SUB'): ShowtimeView => ({
  id,
  cinemaId,
  roomId: 'r1',
  roomName: 'Phòng 1',
  movieId: 'm1',
  movieTitle: '',
  startsAt,
  endsAt: startsAt,
  salesCloseAt: null,
  format,
  language,
  status: 'ON_SALE',
  prices: {},
});

function setup(inputs: { id: string; ngay?: string } = { id: 'm1' }, tenant: Provider = provideFakeTenant()) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), tenant] });
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const ctrl = TestBed.inject(HttpTestingController);
  const f: ComponentFixture<MoviePage> = TestBed.createComponent(MoviePage);
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  const el = f.nativeElement as HTMLElement;
  // Chờ promise của loader chạy xong rồi vẽ lại.
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
  };
  const boot = async (movie: MovieView = MOVIE, cinemas = CINEMAS) => {
    await settle();
    ctrl.expectOne(`${CORE}/movies/${movie.id}`).flush(movie);
    ctrl.expectOne(`${CORE}/cinemas`).flush(cinemas);
    await settle();
  };
  /** Trả lịch từng cụm (mỗi cụm một request có movieId + ngày), rồi số ghế còn. */
  const flushSchedule = async (byCinema: Record<string, ShowtimeView[]>, date = '2026-12-12') => {
    for (const c of CINEMAS) {
      const req = ctrl.expectOne((r) => r.url === `${CORE}/showtimes` && r.params.get('cinemaId') === c.id, `showtimes ${c.id}`);
      expect(req.request.params.get('date')).toBe(date);
      expect(req.request.params.get('movieId')).toBe('m1');
      req.flush(byCinema[c.id] ?? []);
    }
    await settle();
    const all = Object.values(byCinema).flat();
    if (all.length) ctrl.expectOne((r) => r.url === AVAIL).flush(all.map((s) => ({ showtimeId: s.id, available: 50, total: 100 })));
    await settle();
  };
  return { f, el, ctrl, nav, settle, boot, flushSchedule };
}

const text = (e: Element | null | undefined) => e?.textContent?.trim() ?? '';

describe('MoviePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T03:00:00Z')); // T7 12/12 giờ VN
  });
  afterEach(() => vi.useRealTimers());

  it('đầu trang', async () => {
    const { el, boot } = setup();
    await boot();
    expect(text(el.querySelector('h1.fl-display'))).toBe('Hành Tinh Cuối Cùng');
    expect(text(el.querySelector('.fl-micro'))).toBe('Đang chiếu · Khởi chiếu 05/12/2026');
    expect(el.textContent).toContain('2 giờ 8 phút · Khoa học viễn tưởng');
    expect(text(el.querySelector('.cb-rating-desc'))).toContain('Từ đủ 13 tuổi');
    expect(text(el.querySelector('.cb-logo__name'))).toBe('Rạp Mây Xanh');
    const back = el.querySelector('a.fl-iconlink')!;
    expect(back.getAttribute('aria-label')).toBe('Về trang chủ rạp');
    expect(back.getAttribute('href')).toBe('/?ngay=2026-12-12');
    // data-theme trên .fl sẽ khai lại --brand, che màu rạp applyBrand đặt ở <html>.
    expect(el.querySelector('.fl')!.hasAttribute('data-theme')).toBe(false);
  });

  it('bảng thông tin bỏ dòng rỗng', async () => {
    const { el, boot, flushSchedule } = setup();
    await boot({ ...MOVIE, director: null });
    await flushSchedule({ c1: [st('s1', 'c1', '2026-12-12T12:30:00Z', '3D', 'DUB')], c2: [st('s2', 'c2', '2026-12-12T05:00:00Z'), st('s3', 'c2', '2026-12-12T09:00:00Z')] });
    const dts = [...el.querySelectorAll('.fl-dl dt')].map(text);
    expect(dts).toEqual(['Diễn viên', 'Thể loại', 'Ngôn ngữ', 'Định dạng']);
    const dd = (label: string) => text(el.querySelectorAll('.fl-dl dd')[dts.indexOf(label)]);
    expect(dd('Định dạng')).toBe('2D, 3D');
    expect(dd('Thể loại')).toBe('Khoa học viễn tưởng, phiêu lưu');
    expect(text(el.querySelector('p.fl-p'))).toBe(MOVIE.description);
  });

  it('lịch theo cụm', async () => {
    const { el, boot, flushSchedule } = setup();
    await boot();
    expect(el.querySelector('[aria-busy="true"]')!.getAttribute('aria-label')).toBe('Đang tải lịch chiếu');
    await flushSchedule({
      c1: [st('s1', 'c1', '2026-12-12T12:30:00Z'), st('s2', 'c1', '2026-12-12T05:00:00Z'), st('s3', 'c1', '2026-12-12T07:00:00Z', '3D', 'DUB')],
      c2: [st('s4', 'c2', '2026-12-12T10:00:00Z')],
    });
    expect(el.querySelector('[aria-busy="true"]')).toBeNull();
    expect(text(el.querySelector('h2#lich.fl-h2'))).toBe('Lịch chiếu');
    const cards = [...el.querySelectorAll('.fl-card')];
    expect(cards.length).toBe(2);
    expect(cards.map((c) => text(c.querySelector('h3')))).toEqual(['Mây Xanh Quận 1', 'Mây Xanh Thủ Đức']);
    expect(text(cards[0].querySelector('.fl-cap'))).toBe('Quận 1, TP Hồ Chí Minh');
    expect([...cards[0].querySelectorAll('.fl-micro')].map(text)).toEqual(['2D · Phụ đề', '3D · Lồng tiếng']);
    expect(el.querySelectorAll('.cb-showtime').length).toBe(4);
    const first = cards[0].querySelector('a.cb-showtime')!;
    expect(first.getAttribute('href')).toBe('/suat/s2/chon-ghe');
    expect(text(first.querySelector('.cb-showtime__meta'))).toBe('còn 50 ghế');
  });

  it('ngày không có suất', async () => {
    const { el, ctrl, nav, boot, flushSchedule, settle } = setup({ id: 'm1', ngay: '2026-12-14' });
    await boot();
    await flushSchedule({}, '2026-12-14');
    expect(text(el.querySelector('.cb-state__title'))).toBe('Chưa có suất chiếu cho T2 · 14/12');
    expect([...el.querySelectorAll('.fl-dl dt')].map(text)).not.toContain('Định dạng');
    const btn = el.querySelector<HTMLButtonElement>('.cb-state__actions button')!;
    expect(text(btn)).toBe('Xem T7 · 12/12');
    btn.click();
    await settle();
    expect(nav).toHaveBeenCalledWith([], { queryParams: { ngay: '2026-12-12' }, replaceUrl: true, scroll: 'manual' });
    expect(ctrl.match((r) => r.url === `${CORE}/showtimes` && r.params.get('date') === '2026-12-12').length).toBe(2);
  });

  it('rạp chưa có cụm nào mở bán: vẫn thấy phim, lịch chiếu ở trạng thái trống có nghĩa', async () => {
    const { el, ctrl, boot, settle } = setup();
    await boot(MOVIE, []);
    await settle();
    expect([text(el.querySelector('h1.fl-display')), el.querySelector('[aria-busy="true"]')]).toEqual(['Hành Tinh Cuối Cùng', null]);
    expect([text(el.querySelector('.cb-state__title')), text(el.querySelector('.cb-state__desc'))]).toEqual([
      'Rạp chưa mở bán suất nào',
      'Lịch chiếu sẽ hiện ở đây khi rạp mở bán. Bạn quay lại sau nhé.',
    ]);
    expect(el.querySelector('.cb-state__actions')).toBeNull();
    ctrl.verify();
  });

  it('không tìm thấy phim', async () => {
    const { el, ctrl, settle } = setup({ id: 'x' });
    await settle();
    ctrl.expectOne(`${CORE}/movies/x`).flush({ code: 'NOT_FOUND', message: 'movie not found' }, { status: 404, statusText: 'Not Found' });
    ctrl.expectOne(`${CORE}/cinemas`).flush(CINEMAS);
    await settle();
    expect(el.querySelector('h1')).toBeNull();
    expect(text(el.querySelector('.cb-state__title'))).toBe('Không tìm thấy phim');
    expect(text(el.querySelector('.cb-state__desc'))).toBe('Phim này không còn trên trang bán vé. Bạn xem các phim khác nhé.');
    const home = el.querySelector('.cb-state__actions a')!;
    expect(text(home)).toBe('Về trang chủ rạp');
    expect(home.getAttribute('href')).toBe('/?ngay=2026-12-12');
  });

  it('id sai dạng (400) cũng là không tìm thấy phim', async () => {
    const { el, ctrl, settle } = setup({ id: 'abc' });
    await settle();
    ctrl.expectOne(`${CORE}/movies/abc`).flush({ code: 'VALIDATION_FAILED', message: 'x' }, { status: 400, statusText: 'Bad Request' });
    await settle();
    expect(text(el.querySelector('.cb-state__title'))).toBe('Không tìm thấy phim');
  });

  it('lỗi khác thì thử lại', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(`${CORE}/movies/m1`).flush('x', { status: 500, statusText: 'Server Error' });
    await settle();
    expect(text(el.querySelector('.cb-state__desc'))).toBe('Có lỗi xảy ra phía chúng tôi. Bạn thử lại sau ít phút nhé.');
    const retry = [...el.querySelectorAll('.cb-state button')].find((b) => b.textContent!.includes('Thử lại')) as HTMLButtonElement;
    retry.click();
    await settle();
    ctrl.expectOne(`${CORE}/movies/m1`);
  });

  it('thử lại cũng tải lại rạp khi lần đầu lỗi', async () => {
    const { el, ctrl, settle } = setup({ id: 'm1' }, { provide: TENANT_SLUG, useValue: 'may-xanh' });
    const store = TestBed.inject(TenantStore);
    const p = store.ensure();
    ctrl.expectOne(TENANT).error(new ProgressEvent('error'));
    expect(await p).toBe('error');
    await settle();
    ctrl.expectOne(`${CORE}/movies/m1`).error(new ProgressEvent('error'));
    ctrl.expectOne(`${CORE}/cinemas`).flush(CINEMAS);
    await settle();
    (el.querySelector('.cb-state button') as HTMLButtonElement).click();
    await settle();
    ctrl.expectOne(TENANT).flush({ name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: null });
    ctrl.expectOne(`${CORE}/movies/m1`);
    await settle();
    expect(store.state()).toBe('ready');
  });
});
