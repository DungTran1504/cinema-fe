import { MovieView, PriceType, RoomView, ShowtimeView } from '@cinema/api-client';
import { room, vn } from '../overview/overview.fixture';

/** Ngày đang xem trong spec Lịch chiếu; hôm nay là 23/12. */
export const EVE = '2026-12-24';
export const DAY = '2026-12-25';
export const at = (hm: string, day = DAY) => Date.parse(vn(hm, day));

const movie = (id: string, title: string, durationMinutes: number): MovieView => ({
  id, title, durationMinutes, ageRating: 'T13', genres: [], language: null, description: null, director: null, castNames: null, posterUrl: null,
  releaseDate: null, status: 'NOW_SHOWING', version: 0,
});
export const MOVIES = [movie('m1', 'Hành Tinh Cuối Cùng', 128), movie('m2', 'Mùa Hè Ở Phố Cũ', 105), movie('m3', 'Bóng Đêm Thứ Bảy', 98), movie('m4', 'Biệt Đội Mèo Mây', 92)];

/** Phòng 1 có thêm hai ghế hỏng, mỗi phòng 2 ghế bán được. */
export const ROOMS: RoomView[] = [{ ...room('Phòng 1', 'B1', 'B2'), id: 'r1' }, { ...room('Phòng 2'), id: 'r2' }];

/** Phòng `r` với đúng các ghế của những loại này, đều bán được. */
export const withSeats = (r: RoomView, ...types: PriceType[]): RoomView => ({
  ...r,
  layout: { ...r.layout, seats: types.map((type, col) => ({ row: 0, col, span: 1, type, label: `A${col + 1}`, broken: false })) },
});

/** Suất chiếu phim thứ `movieNo` lúc `hm` ở phòng `roomNo`, mặc định là suất nháp. */
export function show(id: string, hm: string, roomNo: number, movieNo: number, p: Partial<ShowtimeView> & { day?: string } = {}): ShowtimeView {
  const { day = DAY, ...rest } = p;
  const m = MOVIES[movieNo - 1];
  const start = at(hm, day);
  const iso = (min: number) => new Date(start + min * 60_000).toISOString();
  return {
    id, cinemaId: 'c1', roomId: `r${roomNo}`, roomName: `Phòng ${roomNo}`, movieId: m.id, movieTitle: m.title, startsAt: iso(0),
    endsAt: iso(m.durationMinutes + 15), salesCloseAt: iso(15), format: '2D', language: 'SUB', status: 'DRAFT', prices: {}, ...rest,
  };
}
