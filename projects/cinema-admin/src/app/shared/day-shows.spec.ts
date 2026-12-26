import { TestBed } from '@angular/core/testing';
import { MovieView, ShowtimeView, StaffApi } from '@cinema/api-client';
import { of, throwError } from 'rxjs';
import { dayNote, DayShowsLoader, toDayShows } from './day-shows';

/** Giờ VN ⇒ mốc thời gian; không phụ thuộc múi giờ của máy. */
const vn = (day: number, hm: string) => Date.parse(`2026-12-${day}T${hm}:00+07:00`);
const iso = (ms: number) => new Date(ms).toISOString();

const movie = (p: Partial<MovieView> = {}): MovieView => ({
  id: 'm1', title: 'Hành Tinh Cuối Cùng', durationMinutes: 128, ageRating: 'T13', genres: [], language: null, description: null,
  director: null, castNames: null, posterUrl: null, releaseDate: null, status: 'NOW_SHOWING', version: 0, ...p,
});

const show = (id: string, startMs: number, p: Partial<ShowtimeView> = {}): ShowtimeView => ({
  id, cinemaId: 'c1', roomId: 'r3', roomName: 'Phòng 3', movieId: 'm1', movieTitle: 'Hành Tinh Cuối Cùng', startsAt: iso(startMs),
  endsAt: iso(startMs + 143 * 60_000), salesCloseAt: iso(startMs + 10 * 60_000), format: '2D', language: 'SUB', status: 'ON_SALE',
  prices: { NORMAL: 75000, VIP: 95000, COUPLE: 180000 }, ...p,
});

describe('toDayShows', () => {
  it('đủ trường cho quầy', () => {
    const start = vn(22, '19:30');
    expect(toDayShows([show('s1', start)], [movie()])).toEqual([
      {
        id: 's1', cinemaId: 'c1', startMs: start, endMs: start + 128 * 60_000, closeMs: start + 10 * 60_000, time: '19:30', endTime: '21:38',
        title: 'Hành Tinh Cuối Cùng', rating: 'T13', room: 'Phòng 3', format: '2D', language: 'SUB',
        prices: { standard: 75000, vip: 95000, couple: 180000 },
      },
    ]);
  });

  it('giờ hết không gồm 15 phút dọn', () => {
    expect(toDayShows([show('s1', vn(22, '19:30'))], [movie()])[0]?.endTime).toBe('21:38');
    // Không có phim trong danh sách: endsAt trừ 15 phút dọn.
    expect(toDayShows([show('s1', vn(22, '19:30'), { endsAt: iso(vn(22, '21:15')) })], [])[0]?.endTime).toBe('21:00');
  });

  it('bỏ suất nháp và hủy', () => {
    const list = [
      show('huy', vn(22, '09:00'), { status: 'CANCELLED' }),
      show('muon', vn(22, '20:00'), { status: 'CLOSED' }),
      show('nhap', vn(22, '10:00'), { status: 'DRAFT' }),
      show('som', vn(22, '11:00')),
    ];
    expect(toDayShows(list, [movie()]).map((s) => s.id)).toEqual(['som', 'muon']);
  });

  it('phim ngừng chiếu vẫn có tuổi', () => {
    expect(toDayShows([show('s1', vn(22, '19:30'))], [movie({ status: 'STOPPED', ageRating: 'T18' })])[0]?.rating).toBe('T18');
  });
});

describe('DayShowsLoader', () => {
  const setup = (byDate: Record<string, ShowtimeView[]>) => {
    const api = { showtimes: vi.fn((q: { cinemaId: string; date: string }) => of(byDate[q.date] ?? [])), movies: vi.fn(() => of([movie()])) };
    TestBed.configureTestingModule({ providers: [{ provide: StaffApi, useValue: api }] });
    const loader = TestBed.inject(DayShowsLoader);
    const dates = () => api.showtimes.mock.calls.map(([q]) => q.date).sort();
    return { api, loader, dates, ids: async (now: number) => (await loader.load('c1', now)).map((s) => s.id) };
  };

  it('sau nửa đêm vẫn thấy suất chưa hết', async () => {
    const t = setup({
      '2026-12-22': [show('toi-20h', vn(22, '20:00')), show('toi-22h30', vn(22, '22:30'))],
      '2026-12-23': [show('sang-9h', vn(23, '09:00'))],
    });
    expect(await t.ids(vn(23, '00:10'))).toEqual(['toi-22h30', 'sang-9h']);
    expect(t.dates()).toEqual(['2026-12-22', '2026-12-23']);
    expect(t.api.showtimes.mock.calls[0][0].cinemaId).toBe('c1');
  });

  it('suất hôm nay đã hết vẫn giữ', async () => {
    const t = setup({ '2026-12-23': [show('khuya', vn(23, '00:00'))] });
    expect(await t.ids(vn(23, '03:00'))).toEqual(['khuya']);
  });

  it('ranh giới 04:00', async () => {
    const truoc = setup({});
    await truoc.ids(vn(23, '04:00') - 1);
    expect(truoc.dates()).toEqual(['2026-12-22', '2026-12-23']);
    truoc.api.showtimes.mockClear();
    await truoc.ids(vn(23, '04:00'));
    expect(truoc.dates()).toEqual(['2026-12-23']);
  });

  it('ban ngày chỉ gọi một ngày', async () => {
    const t = setup({ '2026-12-22': [show('sang', vn(22, '09:00'))] });
    expect(await t.ids(vn(22, '14:00'))).toEqual(['sang']);
    expect(t.dates()).toEqual(['2026-12-22']);
  });

  it('suất trùng giữa hai ngày chỉ hiện một lần', async () => {
    const same = show('s1', vn(22, '23:30'));
    const t = setup({ '2026-12-22': [same], '2026-12-23': [same] });
    expect(await t.ids(vn(23, '00:10'))).toEqual(['s1']);
  });

  it('từ 20:00 có thêm suất sau 0 giờ của ngày mai, chỉ tới trước 04:00', async () => {
    const t = setup({
      '2026-12-22': [show('toi', vn(22, '22:30'))],
      '2026-12-23': [show('sang', vn(23, '09:00')), show('bon-gio', vn(23, '04:00')), show('gan-sang', vn(23, '03:59')), show('khuya', vn(23, '00:15'))],
    });
    expect(await t.ids(vn(22, '23:45'))).toEqual(['toi', 'khuya', 'gan-sang']);
    expect(t.dates()).toEqual(['2026-12-22', '2026-12-23']);
    expect(t.api.showtimes.mock.calls.every(([q]) => q.cinemaId === 'c1')).toBe(true);
  });

  it('ranh giới 20:00', async () => {
    const t = setup({});
    await t.ids(vn(22, '20:00') - 1);
    expect(t.dates()).toEqual(['2026-12-22']);
    t.api.showtimes.mockClear();
    await t.ids(vn(22, '20:00'));
    expect(t.dates()).toEqual(['2026-12-22', '2026-12-23']);
  });

  it('suất trùng giữa hôm nay và ngày mai chỉ hiện một lần', async () => {
    const same = show('s1', vn(23, '00:00'));
    const t = setup({ '2026-12-22': [same], '2026-12-23': [same] });
    expect(await t.ids(vn(22, '21:00'))).toEqual(['s1']);
  });

  it('tải ngày mai bị lỗi thì cả danh sách là lỗi', async () => {
    const t = setup({ '2026-12-22': [show('toi', vn(22, '22:30'))] });
    t.api.showtimes.mockImplementation((q) => (q.date === '2026-12-23' ? throwError(() => new Error('mất mạng')) : of([show('toi', vn(22, '22:30'))])));
    await expect(t.loader.load('c1', vn(22, '21:00'))).rejects.toThrow('mất mạng');
  });
});

describe('dayNote', () => {
  it('theo ngày ở Việt Nam', () => {
    const now = vn(22, '23:45');
    expect(['21:59', '23:59'].map((hm) => dayNote(vn(21, hm), now))).toEqual(['hôm qua', 'hôm qua']);
    expect(['00:00', '23:59'].map((hm) => dayNote(vn(22, hm), now))).toEqual(['', '']);
    expect(dayNote(vn(23, '00:00'), now)).toBe('ngày mai');
    expect(dayNote(vn(23, '00:15'), vn(23, '00:00'))).toBe('');
  });
});
