const R = () => window.React;
export const useState = (...a) => R().useState(...a);
export const useEffect = (...a) => R().useEffect(...a);
export const useLayoutEffect = (...a) => R().useLayoutEffect(...a);
export const useRef = (...a) => R().useRef(...a);
export const useMemo = (...a) => R().useMemo(...a);
export const useCallback = (...a) => R().useCallback(...a);

export const cx = (...a) => a.filter(Boolean).join(' ');

/** 75000 → "75.000 ₫" (dấu chấm phân cách nghìn, khoảng trắng không ngắt trước ₫) */
export function formatVND(n, { unit = true } = {}) {
  const s = Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return unit ? s + ' ₫' : s;
}
/** Đọc cho trình đọc màn hình: 95000 → "95.000 đồng" */
export const speakVND = (n) => formatVND(n, { unit: false }) + ' đồng';

/** 128 → "2 giờ 8 phút" (style 'long') hoặc "128 phút" (style 'short') */
export function formatDuration(min, style = 'short') {
  if (style === 'short') return `${min} phút`;
  const h = Math.floor(min / 60), m = min % 60;
  return [h ? `${h} giờ` : '', m ? `${m} phút` : ''].filter(Boolean).join(' ');
}

const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const pad = (n) => String(n).padStart(2, '0');
/** Nhãn ngày: "Hôm nay", "Ngày mai", hoặc "T7"; kèm "12/12" */
export function formatDayLabel(date, today = new Date()) {
  const d0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const d1 = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((d1 - d0) / 86400000);
  const dow = diff === 0 ? 'Hôm nay' : diff === 1 ? 'Ngày mai' : DOW[date.getDay()];
  return { dow, day: `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`, full: `${DOW[date.getDay()]} · ${pad(date.getDate())}/${pad(date.getMonth() + 1)}` };
}
export function nextDays(n = 7, from = new Date()) {
  return Array.from({ length: n }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
}
/** 462 giây → "07:42" */
export const formatClock = (sec) => `${pad(Math.floor(Math.max(0, sec) / 60))}:${pad(Math.max(0, sec) % 60)}`;

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
