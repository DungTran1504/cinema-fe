import { DayRevenue, ReportShowtime, ReportSummary, RoomView, ShowtimeView } from '@cinema/api-client';
import {
  BarDatum,
  formatDateKey,
  formatDayLabel,
  formatLabel,
  formatTime,
  formatVND,
  parseVnDateKey,
  STATUSES,
  StatDelta,
  StatPart,
  Tone,
} from '@cinema/ui';

export interface Kpi {
  value: string;
  delta?: StatDelta;
  hint?: string;
  parts?: StatPart[];
}

export interface Kpis {
  revenue: Kpi;
  tickets: Kpi;
  occupancy: Kpi;
  onSale: Kpi;
}

export interface Attention {
  tone: Tone;
  title: string;
  desc: string;
  link?: { label: string; path: string; query?: Record<string, string> };
}

export interface ShowStatus {
  status: 'closed' | 'on_sale';
  text?: string;
}

const num = (n: number) => formatVND(n, { unit: false });
const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const total = (list: ReportShowtime[], key: 'sold' | 'total') => list.reduce((sum, s) => sum + s[key], 0);

/** "2026-12-06" ⇒ ["CN", "6/12"] */
function dayParts(dateKey: string): [string, string] {
  const date = parseVnDateKey(dateKey);
  if (!date) return ['', ''];
  const { full } = formatDayLabel(date);
  const [dow, day] = full.split(' · ');
  return [dow, day.split('/').map(Number).join('/')];
}

/** Chênh 0 thì không có mũi tên. */
function delta(diff: number, unit: string): StatDelta | undefined {
  return diff ? { value: `${num(Math.abs(diff))}${unit}`, direction: diff > 0 ? 'up' : 'down' } : undefined;
}

function revenueKpi({ revenue, previous }: ReportSummary): Kpi {
  const value = formatVND(revenue);
  if (previous.revenue <= 0) return { value, hint: 'Giờ này tuần trước chưa có doanh thu' };
  const change = delta(Math.round((revenue / previous.revenue - 1) * 100), '%');
  const day = `${dayParts(previous.date)[0]} tuần trước`;
  return change ? { value, delta: change, hint: `so với ${day}` } : { value, hint: `ngang ${day}` };
}

function occupancyKpi({ showtimes, previous }: ReportSummary): Kpi {
  const seats = total(showtimes, 'total');
  const now = percent(total(showtimes, 'sold'), seats);
  // Trừ hai số đã làm tròn để khớp với số người xem thấy.
  const change = seats && previous.totalSeats ? delta(now - percent(previous.soldSeats, previous.totalSeats), ' điểm') : undefined;
  return { value: `${now}%`, ...(change && { delta: change }), hint: `${showtimes.length} suất đã chiếu và đang bán` };
}

export function kpis(s: ReportSummary): Kpis {
  return {
    revenue: revenueKpi(s),
    tickets: {
      value: num(s.ticketsOnline + s.ticketsCounter),
      parts: [
        { label: 'Online', value: num(s.ticketsOnline), series: 'online' },
        { label: 'Tại quầy', value: num(s.ticketsCounter), series: 'counter' },
      ],
    },
    occupancy: occupancyKpi(s),
    onSale: { value: num(s.onSale + s.onSaleNextDay), hint: `${num(s.onSale)} hôm nay · ${num(s.onSaleNextDay)} ngày mai` },
  };
}

/** "B1 và J18"; trên 4 ghế thì "B1, B2, B3 và 2 ghế khác" */
function seatList(labels: string[]): string {
  if (labels.length > 4) return `${labels.slice(0, 3).join(', ')} và ${labels.length - 3} ghế khác`;
  return [labels.slice(0, -1).join(', '), ...labels.slice(-1)].filter(Boolean).join(' và ');
}

/** Đơn chưa hoàn có thể từ hôm trước nên câu chữ không nhắc tới ngày. */
function noSeatIssue({ noSeat: n }: ReportSummary): Attention {
  const refunded = n.amount - n.pendingAmount;
  const parts = [n.pending > 0 && `Đang hoàn ${formatVND(n.pendingAmount)}`, refunded > 0 && `Đã hoàn tự động ${formatVND(refunded)}`].filter(Boolean);
  const code = n.latestCode && ` · ${n.latestCode}${n.orders > 1 ? ` và ${n.orders - 1} đơn khác` : ''}`;
  return {
    tone: 'danger',
    title: `${n.orders} đơn không giữ được ghế`,
    desc: `${parts.join(', ').replace(', Đã', ', đã')} cho khách${code ?? ''}`,
  };
}

/** Việc cần chú ý. `tomorrow` là suất của ngày `tomorrowKey`. */
export function attention(s: ReportSummary, tomorrow: ShowtimeView[], rooms: RoomView[], tomorrowKey: string): Attention[] {
  const list: Attention[] = [];
  if (s.noSeat.orders > 0) list.push(noSeatIssue(s));
  const drafts = tomorrow.filter((x) => x.status === 'DRAFT').length;
  if (drafts > 0)
    list.push({
      tone: 'warning',
      title: `${drafts} suất ngày mai còn ở Nháp`,
      desc: 'Khách chưa thấy các suất này trên trang bán vé',
      link: { label: 'Mở bán', path: '/lich-chieu', query: { ngay: tomorrowKey } },
    });
  for (const r of rooms) {
    const broken = r.layout.seats.filter((x) => x.broken).map((x) => x.label);
    if (broken.length > 0)
      list.push({
        tone: 'neutral',
        title: `${r.name} có ${broken.length} ghế hỏng`,
        desc: `${seatList(broken)} đang khóa, không bán`,
        link: { label: 'Sửa', path: `/cum-rap/phong/${r.id}` },
      });
  }
  return list;
}

/** Bán hết thì ghi "Hết vé" kể cả khi suất đã đóng, như bản mẫu. */
export function showStatus(s: ReportShowtime): ShowStatus {
  if (s.total > 0 && s.sold >= s.total) return { status: 'closed', text: 'Hết vé' };
  return { status: s.salesStatus === 'CLOSED' ? 'closed' : 'on_sale' };
}

/** Theo giờ, cùng giờ thì theo phòng. */
export function sortShows(list: ReportShowtime[]): ReportShowtime[] {
  return [...list].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.roomName.localeCompare(b.roomName, 'vi', { numeric: true }),
  );
}

/** "2D Phụ đề"; suất cũ không có thì "" */
export function showFormat(s: ReportShowtime): string {
  return s.format ? formatLabel(s.format, s.language ?? '', ' ') : '';
}

export function chartData(week: DayRevenue[]): BarDatum[] {
  return week.map((d) => ({ label: dayParts(d.date).join(' '), online: d.online, counter: d.counter }));
}

/** Chữ bắt đầu bằng = + - @ thêm ' để Excel không chạy như công thức. */
function csvCell(v: string | number): string {
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Số đang hiện trên trang; BOM để Excel đọc đúng dấu tiếng Việt. */
export function toCsv(cinema: string, dateKey: string, s: ReportSummary, week: DayRevenue[]): string {
  const rows: (string | number)[][] = [
    ['Báo cáo Tổng quan'],
    ['Cụm rạp', cinema],
    ['Ngày', formatDateKey(dateKey)],
    ['Cập nhật lúc', formatTime(new Date(s.asOf))],
    [],
    ['Doanh thu', s.revenue],
    ['Vé bán online', s.ticketsOnline],
    ['Vé bán tại quầy', s.ticketsCounter],
    ['Suất đang mở bán trong ngày', s.onSale],
    ['Suất đang mở bán ngày kế tiếp', s.onSaleNextDay],
    [],
    ['Doanh thu 7 ngày'],
    ['Ngày', 'Online', 'Tại quầy', 'Tổng'],
    ...week.map((d) => [formatDateKey(d.date), d.online, d.counter, d.revenue]),
    [],
    ['Suất chiếu trong ngày'],
    ['Giờ', 'Phim', 'Phân loại', 'Phòng', 'Định dạng', 'Đã bán', 'Đang giữ', 'Số ghế', 'Trạng thái', 'Doanh thu'],
    ...sortShows(s.showtimes).map((x) => {
      const st = showStatus(x);
      return [
        formatTime(new Date(x.startsAt)), x.movieTitle, x.ageRating ?? '', x.roomName, showFormat(x), x.sold, x.held, x.total,
        st.text ?? STATUSES[st.status][2], x.revenue,
      ];
    }),
  ];
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',') + '\r\n').join('');
}
