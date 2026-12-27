import { legacyOrder, paidOrder } from './ticket.fixture';
import { ticketImageLines, ticketQrBox, wrapLine } from './ticket-image';
import { ticketCards } from './ticket.model';

describe('ticketImageLines', () => {
  it('đủ dòng của thẻ gộp', () => {
    const [c] = ticketCards(paidOrder(), 'Rạp Mây Xanh', false);
    expect(ticketImageLines(c)).toEqual([
      'Rạp Mây Xanh · Mây Xanh Quận 1',
      'Hành Tinh Cuối Cùng · T13',
      '2D · Phụ đề',
      'Ghế F7, F8',
      'T7 · 12/12/2026 · 19:30',
      'Phòng 3',
      'Tổng tiền 190.000\u00a0₫',
      'Mã đơn MX-7K3Q9P',
    ]);
  });

  it('thẻ tách ghi mã vé', () => {
    const o = paidOrder();
    const [, b] = ticketCards({ ...o, tickets: o.tickets.map((t, i) => ({ ...t, code: `5PUQTS2K-${i + 1}` })) }, 'Rạp Mây Xanh', true);
    expect(ticketImageLines(b).at(-1)).toBe('Mã vé 5PUQTS2K-2');
  });

  it('không có định dạng thì bỏ dòng đó', () => {
    const [c] = ticketCards(legacyOrder(), 'Rạp Mây Xanh', false);
    const lines = ticketImageLines(c);
    expect(lines).toHaveLength(7);
    expect(lines[1]).toBe('Hành Tinh Cuối Cùng');
    expect(lines.join(' ')).not.toMatch(/null|undefined/);
  });
});

describe('ticketQrBox', () => {
  it('ô và vị trí QR là số nguyên để mép ô sắc (máy quét đọc được)', () => {
    for (let n = 21; n <= 57; n += 4) {
      const b = ticketQrBox(n);
      expect(Number.isInteger(b.cell) && Number.isInteger(b.x)).toBe(true);
      expect(b.size).toBe(b.cell * (n + 4));
      expect(b.size).toBeLessThanOrEqual(480);
      expect(b.x * 2 + b.size).toBeLessThanOrEqual(720);
    }
  });
});

describe('wrapLine', () => {
  const w = (t: string) => t.length * 10;

  it('vừa một dòng thì giữ nguyên', () => {
    expect(wrapLine('Mùa Hè', 100, w)).toEqual(['Mùa Hè']);
  });

  it('tên dài xuống dòng theo từ, mỗi dòng không quá bề rộng', () => {
    const lines = wrapLine('Hành Tinh Cuối Cùng · T13', 100, w);
    expect(lines).toEqual(['Hành Tinh', 'Cuối Cùng', '· T13']);
    expect(lines.every((l) => w(l) <= 100)).toBe(true);
  });

  it('một từ dài hơn bề rộng thì đứng riêng một dòng', () => {
    expect(wrapLine('Siêuuuuuuuuuuu dài', 100, w)).toEqual(['Siêuuuuuuuuuuu', 'dài']);
  });
});
