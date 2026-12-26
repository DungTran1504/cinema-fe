import { DifferentShow, PriceBoard } from '@cinema/api-client';

export const CORE = '/api/v1/core/admin/cinemas';

/** Số liệu của bang-gia.png: Mây Xanh Quận 1. */
export const board = (over: Partial<PriceBoard> = {}): PriceBoard => ({
  prices: { NORMAL: 75_000, VIP: 95_000, COUPLE: 180_000 }, updatedAt: '2026-12-01T03:00:00Z', updatedBy: 'Lâm Hà', different: [], differentTotal: 0, ...over,
});

const show = (id: string, startsAt: string, roomName: string, over: Partial<DifferentShow> = {}): DifferentShow => ({
  id, movieTitle: 'Hành Tinh Cuối Cùng', roomName, startsAt, format: '2D', status: 'ON_SALE', prices: { NORMAL: 65_000, VIP: 85_000, COUPLE: 160_000 }, ...over,
});
export const DIFFERENT = [
  show('d1', '2026-12-12T14:45:00Z', 'Phòng 3'),
  show('d2', '2026-12-12T17:30:00Z', 'Phòng 3', { status: 'DRAFT', prices: { NORMAL: 60_000, VIP: 80_000, COUPLE: 150_000 } }),
  show('d3', '2026-12-13T03:00:00Z', 'Phòng 5', { format: '3D', prices: { NORMAL: 95_000, VIP: 115_000 } }),
];
/** Bảng giá Thủ Đức. */
export const TD_BOARD = board({ prices: { NORMAL: 70_000, VIP: 90_000, COUPLE: 170_000 }, updatedAt: '2026-12-10T18:00:00Z', updatedBy: 'Trần Quốc Việt' });
