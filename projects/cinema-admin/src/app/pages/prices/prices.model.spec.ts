import { DifferentShow } from '@cinema/api-client';
import { changed, differentText, Draft, PRICE_ROWS, priceError, Prices, prune } from './prices.model';

const BOARD: Prices = { NORMAL: 75_000, VIP: 95_000, COUPLE: 0 };
const RANGE = 'Giá từ 1.000 ₫ đến 10.000.000 ₫';

const show = (over: Partial<DifferentShow> = {}): DifferentShow => ({
  id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', roomName: 'Phòng 3', startsAt: '2026-12-12T14:45:00Z', format: '2D', status: 'ON_SALE',
  prices: { NORMAL: 65_000, VIP: 85_000, COUPLE: 160_000 }, ...over,
});

describe('prices.model', () => {
  it('PRICE_ROWS: ba loại ghế, đúng chữ của bản thiết kế', () => {
    expect(PRICE_ROWS).toEqual([
      { type: 'NORMAL', name: 'Ghế thường', desc: 'Ô chuẩn, phần lớn phòng chiếu' },
      { type: 'VIP', name: 'Ghế VIP', desc: 'Thường ở các hàng giữa, có biểu tượng ngôi sao' },
      { type: 'COUPLE', name: 'Ghế đôi', desc: 'Một ô rộng gấp đôi, bán như một đơn vị cho 2 người' },
    ]);
  });

  it.each<[string, Draft, Draft, Partial<Prices>]>([
    ['chưa sửa gì', {}, {}, {}],
    ['một loại đổi', { VIP: 100_000 }, { VIP: 100_000 }, { VIP: 100_000 }],
    ['sửa về đúng giá server', { NORMAL: 75_000, VIP: 100_000 }, { VIP: 100_000 }, { VIP: 100_000 }],
    ['đặt giá lần đầu', { COUPLE: 180_000 }, { COUPLE: 180_000 }, { COUPLE: 180_000 }],
    ['chưa từng đặt mà vẫn trống', { COUPLE: null }, {}, {}],
    // còn là thay đổi để người dùng thấy, nhưng không có gì để gửi
    ['xóa trống loại đã có giá', { NORMAL: null }, { NORMAL: null }, {}],
    ['gõ số 0 vào loại chưa đặt', { COUPLE: 0 }, { COUPLE: 0 }, { COUPLE: 0 }],
  ])('%s', (_, draft, kept, body) => {
    expect([prune(BOARD, draft), changed(BOARD, draft)]).toEqual([kept, body]);
  });

  it.each<[number | null, number, string | undefined]>([
    [1_000, 75_000, undefined],
    [10_000_000, 75_000, undefined],
    [999, 75_000, RANGE],
    [10_000_001, 75_000, RANGE],
    [0, 75_000, RANGE],
    [null, 75_000, RANGE],
    [null, 0, undefined],
    [0, 0, RANGE],
    // giá cũ ngoài khoảng: không bắt sửa khi chỉ đổi loại khác
    [500, 500, undefined],
  ])('priceError(%s, %s)', (n, current, want) => {
    expect(priceError(n, current)).toBe(want);
  });

  it('differentText: giờ Việt Nam, — cho loại phòng không có, thêm Nháp', () => {
    expect(differentText(show())).toEqual({ when: 'T7 12/12 · 21:45 · Phòng 3', what: 'Hành Tinh Cuối Cùng · 2D', prices: '65.000 / 85.000 / 160.000' });
    expect(differentText(show({ status: 'DRAFT', format: '3D', prices: { NORMAL: 65_000, VIP: 85_000 } }))).toEqual({
      when: 'T7 12/12 · 21:45 · Phòng 3', what: 'Hành Tinh Cuối Cùng · 3D · Nháp', prices: '65.000 / 85.000 / —',
    });
    // 00:30 CN 13/12 giờ VN; suất chưa có giá ghi 0, khác với phòng không có loại đó
    expect(differentText(show({ startsAt: '2026-12-12T17:30:00Z', prices: { VIP: 0 } }))).toMatchObject({ when: 'CN 13/12 · 00:30 · Phòng 3', prices: '— / 0 / —' });
  });
});
