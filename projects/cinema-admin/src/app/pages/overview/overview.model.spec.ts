import { attention, chartData, kpis, showStatus, sortShows, toCsv } from './overview.model';
import { DAY, plannedShow, reportShow, room, SHOWS, summary, TOMORROW, WEEK } from './overview.fixture';

const previous = (p: object) => ({ ...summary().previous, ...p });
const noSeat = (orders: number, amount: number, pending = 0, pendingAmount = 0) => ({ orders, amount, pending, pendingAmount, latestCode: 'MX8F2KQ' });
const titles = (list: { title: string }[]) => list.map((a) => a.title);

describe('kpis', () => {
  it('doanh thu so cùng thứ tuần trước', () => {
    expect(kpis(summary()).revenue).toEqual({
      value: '48.650.000\u00a0₫', delta: { value: '12%', direction: 'up' }, hint: 'so với T7 tuần trước',
    });
    const down = kpis(summary({ revenue: 20_000_000, previous: previous({ date: '2026-12-06', revenue: 40_000_000 }) }));
    expect([down.revenue.delta, down.revenue.hint]).toEqual([{ value: '50%', direction: 'down' }, 'so với CN tuần trước']);
  });

  it('tuần trước bằng 0 thì không hiện phần trăm', () => {
    for (const revenue of [0, 5_000_000]) {
      const k = kpis(summary({ revenue, previous: previous({ revenue: 0 }) })).revenue;
      expect([k.delta, k.hint]).toEqual([undefined, 'Giờ này tuần trước chưa có doanh thu']);
    }
  });

  it('chênh chưa tới 1% thì không vẽ mũi tên', () => {
    const k = kpis(summary({ revenue: 43_500_000 })).revenue;
    expect([k.delta, k.hint]).toEqual([undefined, 'ngang T7 tuần trước']);
  });

  it('vé tách hai kênh', () => {
    expect(kpis(summary({ ticketsOnline: 1204 })).tickets).toEqual({
      value: '1.398',
      parts: [{ label: 'Online', value: '1.204', series: 'online' }, { label: 'Tại quầy', value: '194', series: 'counter' }],
    });
  });

  it('lấp đầy tính trên tổng ghế, chênh lệch theo điểm', () => {
    const showtimes = [reportShow('09:30', 'A', 1, 100, 0, 100), reportShow('19:30', 'B', 2, 28, 5, 100)];
    expect(kpis(summary({ showtimes })).occupancy).toEqual({
      value: '64%', delta: { value: '3 điểm', direction: 'down' }, hint: '2 suất đã chiếu và đang bán',
    });
    expect(kpis(summary({ showtimes, previous: previous({ soldSeats: 60 }) })).occupancy.delta).toEqual({ value: '4 điểm', direction: 'up' });
    expect(kpis(summary({ showtimes, previous: previous({ soldSeats: 64 }) })).occupancy.delta).toBeUndefined();
    expect(kpis(summary({ showtimes, previous: previous({ soldSeats: 0, totalSeats: 0 }) })).occupancy.delta).toBeUndefined();
  });

  it('không có suất', () => {
    expect(kpis(summary({ showtimes: [] })).occupancy).toEqual({ value: '0%', hint: '0 suất đã chiếu và đang bán' });
  });

  it('suất đang mở bán gồm hôm nay và ngày mai', () => {
    expect(kpis(summary()).onSale).toEqual({ value: '18', hint: '6 hôm nay · 12 ngày mai' });
  });
});

describe('attention', () => {
  const only = (s = summary(), shows = [] as ReturnType<typeof plannedShow>[], rooms = [] as ReturnType<typeof room>[]) => attention(s, shows, rooms, TOMORROW);

  it('không có việc', () => {
    expect(only(summary(), [plannedShow('a', 'ON_SALE')], [room('Phòng 1')])).toEqual([]);
  });

  it('đơn không giữ được ghế: đã hoàn, đang hoàn', () => {
    expect(only(summary({ noSeat: noSeat(1, 190_000) }))).toEqual([
      { tone: 'danger', title: '1 đơn không giữ được ghế', desc: 'Đã hoàn tự động 190.000\u00a0₫ cho khách · MX8F2KQ', link: { label: 'Xem', path: '/don-hang', query: { tim: 'MX8F2KQ' } } },
    ]);
    expect(only(summary({ noSeat: noSeat(1, 190_000, 1, 190_000) }))[0].desc).toBe('Đang hoàn 190.000\u00a0₫ cho khách · MX8F2KQ');
  });

  it('nhiều đơn vừa hoàn vừa chưa: tách hai số tiền, mã đơn không lẫn với tổng', () => {
    const [a] = only(summary({ noSeat: noSeat(3, 570_000, 1, 190_000) }));
    expect(a.title).toBe('3 đơn không giữ được ghế');
    expect(a.desc).toBe('Đang hoàn 190.000\u00a0₫, đã hoàn tự động 380.000\u00a0₫ cho khách · MX8F2KQ và 2 đơn khác');
  });

  it('đơn không giữ được ghế có link Xem: một đơn thì tìm đúng mã, nhiều đơn hoặc không có mã thì lọc theo trạng thái', () => {
    const all = { label: 'Xem', path: '/don-hang', query: { tt: 'khong-giu-duoc-ghe', ngay: 'moi-ngay' } };
    expect(only(summary({ noSeat: noSeat(2, 380_000) }))[0].link).toEqual(all);
    expect(only(summary({ noSeat: { ...noSeat(1, 190_000), latestCode: null } }))[0].link).toEqual(all);
  });

  it('suất nháp ngày mai, suất hủy không tính', () => {
    const shows = ['DRAFT', 'CANCELLED', 'ON_SALE', 'DRAFT', 'CLOSED'].map((st, i) => plannedShow(`s${i}`, st));
    expect(only(summary(), shows)).toEqual([
      {
        tone: 'warning', title: '2 suất ngày mai còn ở Nháp', desc: 'Khách chưa thấy các suất này trên trang bán vé',
        link: { label: 'Mở bán', path: '/lich-chieu', query: { ngay: TOMORROW } },
      },
    ]);
  });

  it('ghế hỏng theo từng phòng', () => {
    const list = only(summary(), [], [room('Phòng 1'), room('Phòng 2', 'F1'), room('Phòng 3', 'B1', 'J18'), room('Phòng 4', 'B1', 'B2', 'B3', 'B4', 'B5')]);
    expect(list.map((a) => [a.tone, a.title, a.desc, a.link])).toEqual([
      ['neutral', 'Phòng 2 có 1 ghế hỏng', 'F1 đang khóa, không bán', { label: 'Sửa', path: '/cum-rap/phong/Phòng 2' }],
      ['neutral', 'Phòng 3 có 2 ghế hỏng', 'B1 và J18 đang khóa, không bán', { label: 'Sửa', path: '/cum-rap/phong/Phòng 3' }],
      ['neutral', 'Phòng 4 có 5 ghế hỏng', 'B1, B2, B3 và 2 ghế khác đang khóa, không bán', { label: 'Sửa', path: '/cum-rap/phong/Phòng 4' }],
    ]);
    expect(only(summary(), [], [room('Phòng 5', 'B1', 'B2', 'B3', 'B4')])[0].desc).toBe('B1, B2, B3 và B4 đang khóa, không bán');
  });

  it('thứ tự: đơn, suất nháp, ghế hỏng', () => {
    const list = only(summary({ noSeat: noSeat(1, 190_000) }), [plannedShow('a', 'DRAFT')], [room('Phòng 3', 'F1')]);
    expect(titles(list)).toEqual(['1 đơn không giữ được ghế', '1 suất ngày mai còn ở Nháp', 'Phòng 3 có 1 ghế hỏng']);
  });
});

describe('bảng suất và biểu đồ', () => {
  it('trạng thái suất', () => {
    const st = (sold: number, total: number, salesStatus: 'ON_SALE' | 'CLOSED') => showStatus(reportShow('19:30', 'A', 1, sold, 0, total, { salesStatus }));
    expect(st(82, 120, 'CLOSED')).toEqual({ status: 'closed' });
    expect(st(82, 120, 'ON_SALE')).toEqual({ status: 'on_sale' });
    // như dòng 16:30 của tong-quan.png: đã đóng mà bán hết vẫn ghi Hết vé
    for (const s of ['ON_SALE', 'CLOSED'] as const) expect(st(207, 207, s)).toEqual({ status: 'closed', text: 'Hết vé' });
    expect(st(0, 0, 'ON_SALE')).toEqual({ status: 'on_sale' });
  });

  it('cùng giờ thì xếp theo phòng, Phòng 10 sau Phòng 2', () => {
    const list = [reportShow('19:30', 'A', 10, 0, 0, 9), reportShow('21:00', 'A', 1, 0, 0, 9), reportShow('19:30', 'A', 2, 0, 0, 9)];
    expect(sortShows(list).map((s) => s.showtimeId)).toEqual(['19:30-2', '19:30-10', '21:00-1']);
    expect(list[0].showtimeId).toBe('19:30-10');
  });

  it('nhãn cột như bản mẫu', () => {
    const data = chartData(WEEK);
    expect(data.map((d) => d.label)).toEqual(['CN 6/12', 'T2 7/12', 'T3 8/12', 'T4 9/12', 'T5 10/12', 'T6 11/12', 'T7 12/12']);
    expect(data[6]).toEqual({ label: 'T7 12/12', online: 34_200_000, counter: 14_450_000 });
  });
});

describe('toCsv', () => {
  const lines = (s = summary()) => toCsv('Mây Xanh Quận 1', DAY, s, WEEK).split('\r\n');

  it('có BOM, dòng kết thúc bằng CRLF', () => {
    const csv = toCsv('Mây Xanh Quận 1', DAY, summary(), WEEK);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });

  it('số đang hiện: tiền là số trần, có giờ của bản số liệu', () => {
    const l = lines();
    for (const row of [
      'Cụm rạp,Mây Xanh Quận 1', 'Ngày,12/12/2026', 'Cập nhật lúc,19:12', 'Doanh thu,48650000', 'Vé bán online,418', 'Vé bán tại quầy,194',
      'Ngày,Online,Tại quầy,Tổng', '06/12/2026,52400000,18100000,70500000', '12/12/2026,34200000,14450000,48650000',
      '19:30,Hành Tinh Cuối Cùng,T13,Phòng 3,2D Phụ đề,99,8,207,Đang bán,8120000',
      '16:30,Hành Tinh Cuối Cùng,T13,Phòng 3,2D Phụ đề,207,0,207,Hết vé,16935000',
      '09:30,Biệt Đội Mèo Mây,P,Phòng 4,2D Lồng tiếng,82,0,120,Đã đóng,6150000',
    ]) expect(l).toContain(row);
  });

  it('tên phim có dấu phẩy, ngoặc kép, hoặc giống công thức Excel', () => {
    const named = (title: string) => lines(summary({ showtimes: [{ ...SHOWS[2], movieTitle: title }] })).find((l) => l.startsWith('19:30'))!;
    expect(named('Mèo, Chó và "Bạn"')).toContain('19:30,"Mèo, Chó và ""Bạn""",T13');
    for (const t of ['=1+1', '+1', '-1', '@SUM(A1)']) expect(named(t)).toContain(`19:30,'${t},T13`);
    expect(named('=1,1')).toContain(`19:30,"'=1,1",T13`);
  });

  it('suất cũ không có định dạng thì để ô trống', () => {
    const l = lines(summary({ showtimes: [{ ...SHOWS[2], format: null, language: null, ageRating: null }] }));
    expect(l).toContain('19:30,Hành Tinh Cuối Cùng,,Phòng 3,,99,8,207,Đang bán,8120000');
  });
});
