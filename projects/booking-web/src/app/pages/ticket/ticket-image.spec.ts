import { legacyOrder, paidOrder } from './ticket.fixture';
import { saveWay, TicketImage, ticketImageLines, ticketQrBox, wrapLine } from './ticket-image';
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

describe('saveWay', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
  const WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36';
  const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  const finger = { points: 5, primary: true };
  const mouse = { points: 0, primary: false };

  it.each([
    ['máy tính', MAC, mouse, true, 'direct'],
    ['máy Windows có màn cảm ứng', WINDOWS, { points: 10, primary: false }, true, 'direct'],
    ['iPhone', IPHONE, finger, true, 'share'],
    ['iPad tự nhận là máy Mac', MAC, finger, true, 'share'],
    ['iPhone không chia sẻ được tệp', IPHONE, finger, false, 'hold'],
    ['Android', ANDROID, finger, true, 'download'],
    ['trình duyệt Samsung', ANDROID.replace('Chrome/', 'SamsungBrowser/28.0 Chrome/'), finger, true, 'download'],
    ['trang mở bên trong một app Android', WEBVIEW, finger, false, 'hold'],
    ['app tự đổi tên trình duyệt, bỏ chữ wv', WEBVIEW.replace('; wv', ''), finger, false, 'hold'],
    ['Zalo trên Android', ANDROID + ' Zalo android/1', finger, false, 'hold'],
    ['Zalo trên iPhone', IPHONE.replace(' Safari/604.1', ' Zalo iOS/1'), finger, true, 'share'],
  ] as const)('%s', (_, ua, touch, canShare, way) => {
    expect(saveWay(ua, touch, canShare)).toBe(way);
  });
});

describe('TicketImage', () => {
  const file = new File(['x'], 've-A.png', { type: 'image/png' });
  const image = new TicketImage();

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tải: đúng tên, giữ địa chỉ ảnh đủ lâu cho máy hỏi trước khi tải', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: () => 'blob:x', revokeObjectURL: revoke }));
    const seen: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      seen.push(this.href, this.download);
    });
    image.download(file);
    expect(seen).toEqual(['blob:x', 've-A.png']);
    expect(document.querySelector('a[download]')).toBeNull();
    vi.advanceTimersByTime(40_000);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:x');
  });

  it('chia sẻ: chỉ đưa tệp ảnh', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    expect(await image.share(file)).toBe(true);
    expect(share).toHaveBeenCalledExactlyOnceWith({ files: [file] });
  });

  it('khách đóng bảng chia sẻ thì không phải lỗi; máy từ chối thì là lỗi', async () => {
    const share = vi.fn().mockRejectedValueOnce(new DOMException('', 'AbortError')).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    vi.stubGlobal('navigator', { share });
    expect(await image.share(file)).toBe(true);
    expect(await image.share(file)).toBe(false);
  });
});
