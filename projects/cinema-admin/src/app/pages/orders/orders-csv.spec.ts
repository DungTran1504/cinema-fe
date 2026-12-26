import { OrderPage, OrderView } from '@cinema/api-client';
import { counterOrder, NO_SEAT, order, OrderOver, uid, vnTime } from './orders.fixture';
import { csvName, exportOrders, ordersCsv, TooManyOrders } from './orders-csv';
import { OrderFilter } from './orders.model';

const TODAY = '2026-12-12';
/** `n` đơn, mới nhất trước. */
const many = (n: number, from = 0): OrderView[] =>
  Array.from({ length: n }, (_, i) => order(n - i + from, { createdAt: new Date(Date.parse(vnTime('08:00')) + (n - i + from) * 1000).toISOString() }));

/** Server giả: `change(page)` chạy sau khi trang `page` đã đọc xong. */
function server(start: OrderView[], change: Record<number, (list: OrderView[]) => OrderView[]> = {}) {
  let list = start;
  const pages: number[] = [];
  const progress: [number, number][] = [];
  const load = async (page: number): Promise<OrderPage> => {
    pages.push(page);
    const out = { items: list.slice(page * 100, page * 100 + 100), total: list.length, tickets: 0 };
    list = change[pages.length]?.(list) ?? list;
    return out;
  };
  const run = () => exportOrders(load, (done, total) => progress.push([done, total]));
  return { run, pages, progress };
}
const ids = (list: OrderView[]) => list.map((o) => o.id);

describe('exportOrders', () => {
  it('lần lượt từng trang 100 đơn, báo tiến độ', async () => {
    const all = many(250);
    const { run, pages, progress } = server(all);
    expect(ids(await run())).toEqual(ids(all));
    expect(pages).toEqual([0, 1, 2]);
    expect(progress).toEqual([[100, 250], [200, 250], [250, 250]]);
  });

  it('chỉ gọi trang sau khi trang trước đã về', async () => {
    const waiting: ((p: OrderPage) => void)[] = [];
    const done = exportOrders(() => new Promise((r) => waiting.push(r)), () => undefined);
    expect(waiting).toHaveLength(1);
    waiting[0]({ items: many(100, 50), total: 150, tickets: 0 });
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]({ items: many(50), total: 150, tickets: 0 });
    expect(await done).toHaveLength(150);
  });

  it('đúng 100 đơn, hoặc không có đơn nào: một lời gọi', async () => {
    for (const n of [100, 0]) {
      const { run, pages } = server(many(n));
      expect([(await run()).length, pages]).toEqual([n, [0]]);
    }
  });

  it('đơn mới chen vào đầu làm lệch trang: không đơn nào ghi hai lần', async () => {
    const all = many(200);
    const { run, pages } = server(all, { 1: (list) => [...many(2, 200), ...list] });
    const got = await run();
    expect(ids(got)).toEqual(ids(all));
    expect(pages).toEqual([0, 1, 2]);
  });

  it('đơn đã đọc ra khỏi bộ lọc làm các đơn sau dồn lên: đọc lại, không sót đơn ở chỗ nối', async () => {
    const all = many(250);
    const { run, pages } = server(all, { 1: (list) => list.slice(3) });
    const got = await run();
    // ba đơn vừa rời vẫn có trong file, như lúc đọc
    expect(ids(got)).toEqual(ids(all));
    expect(pages).toEqual([0, 1, 0, 1, 2]);
  });

  it('rời cùng lúc hơn 100 đơn thì lùi đủ số trang', async () => {
    const all = many(450);
    const { run } = server(all, { 3: (list) => list.slice(150) });
    expect(ids(await run())).toEqual(ids(all));
  });

  it('5.000 đơn thì xuất, 5.001 đơn thì không: chỉ hỏi một lần', async () => {
    const ok = server(many(5_000));
    expect(await ok.run()).toHaveLength(5_000);
    const { run, pages, progress } = server(many(5_001));
    const error = await run().catch((e) => e);
    expect(error).toBeInstanceOf(TooManyOrders);
    expect(error.message).toBe('Có 5.001 đơn, nhiều hơn 5.000. Bạn chọn khoảng ngày ngắn hơn nhé.');
    expect([pages, progress]).toEqual([[0], []]);
  });

  it('lỗi giữa chừng thì ném lỗi, không trả phần đã có', async () => {
    let n = 0;
    const load = async () => {
      if (n++) throw new Error('mất mạng');
      return { items: many(100), total: 200, tickets: 0 };
    };
    await expect(exportOrders(load, () => undefined)).rejects.toThrow('mất mạng');
  });
});

describe('ordersCsv', () => {
  const lines = (...orders: OrderView[]) => ordersCsv(orders).slice(1).split('\r\n');
  const line = (over: OrderOver) => lines(order(1, over))[1];

  it('đủ cột, đúng thứ tự, không có email', () => {
    const [head, row, end] = lines(order(1));
    expect(ordersCsv([]).charCodeAt(0)).toBe(0xfeff);
    expect(head).toBe('Mã đơn,Tạo lúc,Khách,Số điện thoại,Cụm,Phim,Suất,Phòng,Ghế,Số vé,Kênh,Trạng thái,Tổng tiền');
    expect(row).toBe('MX7K3Q01,12/12/2026 19:04,Nguyễn Minh Anh,0912 345 678,Mây Xanh Quận 1,Hành Tinh Cuối Cùng,12/12/2026 19:30,Phòng 3,"F7, F8",2,Online,Đã thanh toán,190000');
    expect(end).toBe('');
    expect(ordersCsv([order(1)])).not.toContain('@');
  });

  it('đơn quầy; đơn không giữ được ghế; vé đã hủy không tính', () => {
    expect(lines(counterOrder(2, {}, ['G9']))[1]).toBe('MX7K3Q02,12/12/2026 19:04,Khách tại quầy,,Mây Xanh Quận 1,Hành Tinh Cuối Cùng,12/12/2026 19:30,Phòng 3,G9,1,Tại quầy,Đã thanh toán,190000');
    expect(lines(NO_SEAT)[1]).toContain(',L4 (đôi),0,Online,Không giữ được ghế (đã hoàn),');
    const tickets = order(1).tickets.map((t) => ({ ...t, status: 'VOID' }));
    expect(line({ status: 'REFUNDED', tickets })).toContain(',"F7, F8",0,Online,Đã hoàn tiền,');
  });

  it('số điện thoại giữ số 0 đầu, viết cách để Excel không đọc thành số', () => {
    expect(line({ phone: '0912345678' })).toContain(',0912 345 678,');
    expect(line({ phone: '+84 912 345 678' })).toContain(',0912 345 678,');
  });

  it('tên khách, tên phim bắt đầu bằng dấu công thức thì vô hại', () => {
    const row = line({ customerName: '=HYPERLINK("http://x","y")', showtime: { movieTitle: '@SUM(A1)' } });
    expect(row).toContain(`,"'=HYPERLINK(""http://x"",""y"")",`);
    expect(row).toContain(`,'@SUM(A1),`);
  });
});

describe('csvName', () => {
  const f = (over: Partial<OrderFilter> = {}): OrderFilter => ({ ngay: '', suat: '', kenh: '', tt: '', tim: '', trang: 1, don: '', ...over });
  const name = (over?: Partial<OrderFilter>) => csvName(f(over), 'Mây Xanh Quận 1', TODAY, { startsAt: vnTime('19:30'), movieTitle: 'x', roomName: 'y' });

  it('có cụm và ngày; ghi ngày thật, không ghi "hôm nay"', () => {
    expect(name()).toBe('Đơn hàng Mây Xanh Quận 1 2026-12-12.csv');
    expect(name({ ngay: 'hom-qua' })).toBe('Đơn hàng Mây Xanh Quận 1 2026-12-11.csv');
    expect(name({ ngay: '7-ngay' })).toBe('Đơn hàng Mây Xanh Quận 1 2026-12-06 đến 2026-12-12.csv');
    expect(name({ ngay: 'moi-ngay' })).toBe('Đơn hàng Mây Xanh Quận 1 mọi ngày.csv');
    expect(name({ ngay: '2026-11-30' })).toBe('Đơn hàng Mây Xanh Quận 1 2026-11-30.csv');
  });

  it('lọc theo suất thì ghi giờ suất; đang tìm thì không ghi cụm, không lộ số điện thoại', () => {
    expect(name({ suat: uid(900), ngay: 'hom-qua' })).toBe('Đơn hàng Mây Xanh Quận 1 suất 2026-12-12 19h30.csv');
    expect(name({ tim: '0912345678' })).toBe('Đơn hàng tìm kiếm.csv');
  });
});
