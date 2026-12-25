import { AdminCinemaView, PriceType, RoomLayout, RoomView } from '@cinema/api-client';
import { LAYOUTS } from '../editor/editor.fixture';

/** Hai cụm của d4-Rooms; seed Quận 1 chỉ có ba phòng. */
export const Q1: AdminCinemaView = {
  id: 'c1', name: 'Mây Xanh Quận 1', address: 'Tầng 5, 88 đường Mây Xanh, Quận 1, TP Hồ Chí Minh', openingHours: '08:00 – 24:00', roomCount: 3,
};
export const TD: AdminCinemaView = {
  id: 'c2', name: 'Mây Xanh Thủ Đức', address: 'Tầng 3, 12 đường Sao Mai, TP Thủ Đức, TP Hồ Chí Minh', openingHours: '09:00 – 23:30', roomCount: 1,
};

export function roomOf(name: string, layout: RoomLayout, over: Partial<RoomView> = {}): RoomView {
  const count = (t: PriceType) => layout.seats.filter((s) => s.type === t).length;
  return {
    id: name, cinemaId: 'c1', name, layout, seatCounts: { NORMAL: count('NORMAL'), VIP: count('VIP'), COUPLE: count('COUPLE') }, version: 0, onSaleShows: 0, ...over,
  };
}

export const ROOMS = [
  roomOf('Phòng 1', LAYOUTS.p1, { id: 'r1', onSaleShows: 9 }),
  roomOf('Phòng 3', LAYOUTS.p3, { id: 'r3', onSaleShows: 14 }),
  roomOf('Phòng 5', LAYOUTS.p5, { id: 'r5' }),
];
