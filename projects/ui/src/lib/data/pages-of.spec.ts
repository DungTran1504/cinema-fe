import { pagesOf } from './pages-of';

describe('pagesOf', () => {
  const text = (page: number, count: number) => pagesOf(page, count).join(' ');

  it('tới 7 trang thì hiện hết', () => {
    expect([text(1, 1), text(3, 5), text(7, 7)]).toEqual(['1', '1 2 3 4 5', '1 2 3 4 5 6 7']);
  });

  it('8 trang: đầu, giữa, cuối', () => {
    expect([text(1, 8), text(4, 8), text(8, 8)]).toEqual(['1 2 … 8', '1 … 3 4 5 … 8', '1 … 7 8']);
  });

  it('30 trang: đầu, giữa, cuối; số trang là số, dấu … không kèm số', () => {
    expect([text(1, 30), text(2, 30), text(3, 30), text(15, 30), text(29, 30), text(30, 30)]).toEqual([
      '1 2 … 30', '1 2 3 … 30', '1 2 3 4 … 30', '1 … 14 15 16 … 30', '1 … 28 29 30', '1 … 29 30',
    ]);
    expect(pagesOf(15, 30)).toEqual([1, '…', 14, 15, 16, '…', 30]);
  });
});
