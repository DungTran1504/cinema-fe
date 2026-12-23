// Định dạng tiền, thời lượng, ngày giờ. Theo docs/design/reference/react/util.js,
// riêng ngày giờ luôn tính theo giờ Việt Nam (UTC+7) thay vì múi giờ của máy.

export const VN_OFFSET_MIN = 420;
const OFFSET_MS = VN_OFFSET_MIN * 60_000;
const DAY_MS = 86_400_000;
const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const pad = (n: number) => String(n).padStart(2, '0');

function vnParts(date: Date) {
  const t = new Date(date.getTime() + OFFSET_MS);
  return { day: t.getUTCDate(), month: t.getUTCMonth() + 1, dow: t.getUTCDay(), hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}

const vnDayIndex = (date: Date) => Math.floor((date.getTime() + OFFSET_MS) / DAY_MS);

/** 75000 → "75.000 ₫" (khoảng trắng không ngắt trước ₫) */
export function formatVND(n: number, opts: { unit?: boolean } = {}): string {
  const s = Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return opts.unit === false ? s : s + ' ₫';
}

/** Cho trình đọc màn hình: 95000 → "95.000 đồng" */
export function speakVND(n: number): string {
  return formatVND(n, { unit: false }) + ' đồng';
}

/** 128 → "128 phút" (short) hoặc "2 giờ 8 phút" (long) */
export function formatDuration(min: number, style: 'short' | 'long' = 'short'): string {
  if (style === 'short') return `${min} phút`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} giờ` : '', m ? `${m} phút` : ''].filter(Boolean).join(' ');
}

/** 00:00 giờ Việt Nam của ngày chứa t */
export function startOfVnDay(t: Date | number): Date {
  const ms = typeof t === 'number' ? t : t.getTime();
  return new Date(Math.floor((ms + OFFSET_MS) / DAY_MS) * DAY_MS - OFFSET_MS);
}

/** Ngày gửi API theo giờ Việt Nam: "2026-12-13"; ngày hỏng ⇒ "" */
export function vnDateKey(d: Date): string {
  if (isNaN(d.getTime())) return '';
  const t = new Date(d.getTime() + OFFSET_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** "2026-12-13" ⇒ 00:00 giờ Việt Nam; sai dạng hoặc ngày không có ⇒ null */
export function parseVnDateKey(key: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '');
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== mo - 1 || utc.getUTCDate() !== d) return null;
  return new Date(utc.getTime() - OFFSET_MS);
}

/** "2026-12-05" ⇒ "05/12/2026" (hoặc "05/12"); hỏng ⇒ "" */
export function formatDateKey(key: string | null | undefined, withYear = true): string {
  if (!parseVnDateKey(key)) return '';
  const [y, mo, d] = key!.split('-');
  return withYear ? `${d}/${mo}/${y}` : `${d}/${mo}`;
}

/** Nhãn ngày: dow "Hôm nay" / "Ngày mai" / "T7", day "12/12", full "T7 · 12/12" */
export function formatDayLabel(date: Date, today: Date = new Date()): { dow: string; day: string; full: string } {
  const p = vnParts(date);
  const diff = vnDayIndex(date) - vnDayIndex(today);
  const day = `${pad(p.day)}/${pad(p.month)}`;
  const dow = diff === 0 ? 'Hôm nay' : diff === 1 ? 'Ngày mai' : DOW[p.dow];
  return { dow, day, full: `${DOW[p.dow]} · ${day}` };
}

/** n ngày liên tiếp, mỗi phần tử là 00:00 giờ Việt Nam */
export function nextDays(n = 7, from: Date = new Date()): Date[] {
  const start = vnDayIndex(from) * DAY_MS - OFFSET_MS;
  return Array.from({ length: n }, (_, i) => new Date(start + i * DAY_MS));
}

/** Đồng hồ giữ ghế: 462 → "07:42"; làm tròn lên, âm thì "00:00" */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/** Giờ suất chiếu: "19:30" */
export function formatTime(date: Date): string {
  const p = vnParts(date);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

const LANGUAGES: Record<string, string> = { SUB: 'Phụ đề', DUB: 'Lồng tiếng' };

/** "2D" + "SUB" ⇒ "2D · Phụ đề" */
export function formatLabel(format: string, language: string, sep = ' · '): string {
  const lang = LANGUAGES[language] ?? language;
  return lang ? `${format}${sep}${lang}` : format;
}

/** Ngày trên vé, giờ VN: "T7 · 12/12/2026" (không đổi thành "Hôm nay"). */
export function ticketDate(iso: string): string {
  const d = new Date(iso);
  return `${formatDayLabel(d).full}/${vnDateKey(d).slice(0, 4)}`;
}

/** Số tiền rút gọn cho trục biểu đồ: 40000000 ⇒ "40 tr", 1250000000 ⇒ "1,3 tỷ", 500000 ⇒ "500 N" */
export function formatCompactVND(n: number): string {
  const f = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (n >= 1e9) return `${f(n / 1e9)} tỷ`;
  if (n >= 1e6) return `${f(n / 1e6)} tr`;
  if (n >= 1e3) return `${f(n / 1e3)} N`;
  return String(n);
}

const LONG_DOW = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** Ngày viết đủ, giờ VN: "Thứ Bảy, 12/12/2026"; ngày hỏng ⇒ "" */
export function formatLongDate(date: Date): string {
  const day = formatDateKey(vnDateKey(date));
  return day && `${LONG_DOW[vnParts(date).dow]}, ${day}`;
}
