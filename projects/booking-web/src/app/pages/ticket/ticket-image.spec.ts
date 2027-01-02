import { TicketCardData } from '@cinema/ui';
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

  const FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0';
  const file = { any: true, file: true };
  const text = { any: true, file: false };
  const none = { any: false, file: false };

  it.each([
    ['máy tính', MAC, mouse, file, 'direct'],
    ['máy tính không có chia sẻ', WINDOWS, mouse, none, 'direct'],
    ['máy Windows có màn cảm ứng', WINDOWS, { points: 10, primary: false }, file, 'direct'],
    ['iPhone', IPHONE, finger, file, 'share'],
    ['iPad tự nhận là máy Mac', MAC, finger, file, 'share'],
    ['iPhone không chia sẻ được tệp', IPHONE, finger, text, 'hold'],
    ['Android', ANDROID, finger, file, 'download'],
    ['Firefox Android: chia sẻ được chữ, không chia sẻ được tệp', FIREFOX, finger, text, 'download'],
    ['trình duyệt Samsung', ANDROID.replace('Chrome/', 'SamsungBrowser/28.0 Chrome/'), finger, file, 'download'],
    ['trang mở bên trong một app Android', WEBVIEW, finger, none, 'hold'],
    ['app tự đổi tên trình duyệt, bỏ chữ wv', WEBVIEW.replace('; wv', ''), finger, file, 'hold'],
    ['Telegram trên Android, giả tên y hệt Chrome', ANDROID, finger, none, 'hold'],
    ['Zalo trên Android', ANDROID + ' Zalo android/1', finger, file, 'hold'],
    ['Zalo trên iPhone', IPHONE.replace(' Safari/604.1', ' Zalo iOS/1'), finger, file, 'share'],
  ] as const)('%s', (_, ua, touch, share, way) => {
    expect(saveWay(ua, touch, share)).toBe(way);
  });

  describe('make hỏi đúng máy của khách', () => {
    const card = { cinema: 'Mây Xanh', movie: 'Phim', seats: ['F7', 'F8'], date: 'T7', time: '20:00', room: 'Phòng 1', total: 150000, code: 'MX-1' } as TicketCardData;

    beforeEach(() => {
      Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]), ready: Promise.resolve() } });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 1 }), fillRect: vi.fn(), fillText: vi.fn() } as never);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['x'], { type: 'image/png' })));
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
    });
    afterEach(() => {
      Reflect.deleteProperty(document, 'fonts');
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    const on = (userAgent: string, maxTouchPoints: number, more: object = {}) => {
      vi.stubGlobal('navigator', { userAgent, maxTouchPoints, ...more });
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' && maxTouchPoints > 0 }));
      return new TicketImage().make(card, 've-MX-1.png');
    };
    const share = () => Promise.resolve();

    it('ảnh có tên, kiểu, chữ thay ảnh; hỏi máy đúng tệp đó', async () => {
      const canShare = vi.fn().mockReturnValue(true);
      const p = await on(IPHONE, 5, { share, canShare });
      expect([p.file.name, p.file.type, p.src, p.alt, p.way]).toEqual(['ve-MX-1.png', 'image/png', 'data:image/png;base64,AA==', 'Ảnh vé MX-1, ghế F7, F8', 'share']);
      expect(canShare).toHaveBeenCalledExactlyOnceWith({ files: [p.file] });
    });

    it.each([
      ['iPhone từ chối tệp', IPHONE, 5, { share, canShare: () => false }, 'hold'],
      ['iPhone cũ chưa có canShare', IPHONE, 5, { share }, 'hold'],
      ['iPad tự nhận là máy Mac', MAC, 5, { share, canShare: () => true }, 'share'],
      ['máy Mac', MAC, 0, { share, canShare: () => true }, 'direct'],
      ['Android', ANDROID, 5, { share, canShare: () => true }, 'download'],
      ['Firefox Android chưa có canShare', FIREFOX, 5, { share }, 'download'],
      ['app Android giả tên Chrome', ANDROID, 5, {}, 'hold'],
      ['app Android để trống navigator.share', ANDROID, 5, { share: undefined }, 'hold'],
    ])('%s', async (_, ua, points, more, way) => {
      expect((await on(ua, points, more)).way).toBe(way);
    });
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
