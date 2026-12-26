import { MovieStats, MovieView } from '@cinema/api-client';

export const movie = (id: string, title: string, over: Partial<MovieView> = {}): MovieView => ({
  id, title, durationMinutes: 100, ageRating: 'P', genres: ['Tâm lý'], language: 'Tiếng Việt', description: null, director: null, castNames: null,
  posterUrl: null, releaseDate: '2026-12-05', status: 'NOW_SHOWING', version: 0, ...over,
});

/** Phim của d4-Movies theo thứ tự server trả: mới thêm đứng trước. */
export const MOVIES: MovieView[] = [
  movie('m6', 'Gió Qua Đồi Cát', { ageRating: 'T16', status: 'STOPPED', genres: ['Phiêu lưu'], releaseDate: '2026-10-10' }),
  movie('m5', 'Cuộc Đua Cuối Năm', { ageRating: 'T16', status: 'COMING_SOON', genres: ['Hành động'], language: 'Tiếng Anh · Phụ đề', releaseDate: '2026-12-19' }),
  movie('m1', 'Hành Tinh Cuối Cùng', { ageRating: 'T13', durationMinutes: 128, genres: ['Khoa học viễn tưởng'], language: 'Tiếng Anh · Phụ đề', releaseDate: '2026-11-28' }),
  movie('m2', 'Mùa Hè Ở Phố Cũ', { durationMinutes: 105, genres: ['Tâm lý', 'gia đình'] }),
  movie('m3', 'Bóng Đêm Thứ Bảy', { ageRating: 'T18', genres: ['Kinh dị'], language: 'Tiếng Hàn · Phụ đề' }),
  movie('m4', 'Biệt Đội Mèo Mây', { genres: ['Hoạt hình'], language: 'Lồng tiếng Việt', releaseDate: '2026-11-21' }),
];

export const stat = (movieId: string, weekShows: number, onSaleShows = weekShows): MovieStats => ({ movieId, weekShows, upcomingShows: weekShows, onSaleShows });
/** m5 có dòng nhưng toàn 0, m6 không có dòng. */
export const STATS: MovieStats[] = [stat('m1', 46), stat('m2', 22), stat('m3', 18), stat('m4', 24), stat('m5', 0)];
