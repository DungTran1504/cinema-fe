// Màu: OKLCH <-> sRGB, tương phản WCAG, và suy màu thương hiệu theo rạp.
// Dùng chung cho script sinh token (Node) và bundle (trình duyệt).

const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function hexToRgb(hex) {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('');
}

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const fromLin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export function hexToOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180) / Math.PI };
}

function oklchToLinear(L, C, h) {
  const A = C * Math.cos((h * Math.PI) / 180);
  const B = C * Math.sin((h * Math.PI) / 180);
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// Giữ L và h, giảm C cho tới khi nằm trong gam sRGB.
export function oklchToHex(L, C, h) {
  let lo = 0, hi = C, rgb = oklchToLinear(L, C, h);
  const inGamut = (v) => v.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
  if (!inGamut(rgb)) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear(L, mid, h))) lo = mid; else hi = mid;
    }
    rgb = oklchToLinear(L, lo, h);
  }
  return rgbToHex(rgb.map((c) => fromLin(clamp01(c))));
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Mặt nền của từng chế độ — phải khớp tokens.json.
export const SURFACES = {
  dark: { surface: '#0c0e13', raised: '#151821', overlay: '#1c2029', sunken: '#08090d' },
  light: { surface: '#f4f5f8', raised: '#ffffff', overlay: '#ffffff', sunken: '#e9ebf0' },
};

export const ON_LIGHT_TEXT = '#ffffff';
export const ON_DARK_TEXT = '#0b0d12';

/**
 * Từ 1 màu chủ đạo của rạp, suy ra bộ màu thương hiệu đạt WCAG AA trên nền của chế độ.
 *  brand       — nền nút chính, ghế "của tôi": ≥ 3:1 với surface/raised/overlay
 *  on-brand    — chữ trên brand: trắng hoặc gần đen, ≥ 4.5:1 (ưu tiên trắng nếu chỉ phải chỉnh độ sáng ≤ 0.08)
 *  brand-hover — trạng thái rê/nhấn, giữ nguyên tương phản với on-brand
 *  brand-soft  — nền nhạt phía sau chữ brand-ink (chip đang chọn)
 *  brand-ink   — chữ/biểu tượng màu thương hiệu trên mọi mặt nền và brand-soft: ≥ 4.5:1; cũng là màu vòng focus
 */
export function deriveBrand(input, theme = 'dark') {
  const S = SURFACES[theme];
  const { L, C, h } = hexToOklch(input);
  const fills = [S.surface, S.raised, S.overlay];
  const fillOk = (hex) => fills.every((s) => contrast(hex, s) >= 3);

  const search = (pred) => {
    let best = null;
    for (const dir of [-1, 1]) {
      for (let i = 0; i <= 160; i++) {
        const l = L + dir * i * 0.005;
        if (l < 0.08 || l > 0.97) break;
        const hex = oklchToHex(l, C, h);
        if (pred(hex)) { if (!best || i * 0.005 < best.dl) best = { hex, l, dl: i * 0.005 }; break; }
      }
    }
    return best;
  };
  const w = search((x) => contrast(ON_LIGHT_TEXT, x) >= 4.5 && fillOk(x));
  const d = search((x) => contrast(ON_DARK_TEXT, x) >= 4.5 && fillOk(x));
  const pick = w && (w.dl <= 0.08 || !d) ? { ...w, on: ON_LIGHT_TEXT } : { ...d, on: ON_DARK_TEXT };

  // hover: đi xa khỏi màu chữ để tương phản không giảm
  const hoverL = pick.on === ON_LIGHT_TEXT ? pick.l - 0.05 : pick.l + 0.05;
  const hover = oklchToHex(Math.min(0.97, Math.max(0.1, hoverL)), C, h);

  const soft = theme === 'dark' ? oklchToHex(0.29, Math.min(C, 0.07), h) : oklchToHex(0.955, Math.min(C, 0.035), h);

  const inkGrounds = theme === 'dark' ? [S.surface, S.raised, S.overlay, soft] : [S.surface, S.raised, S.sunken, soft];
  let inkL = theme === 'dark' ? Math.max(L, 0.7) : Math.min(L, 0.55);
  let ink = oklchToHex(inkL, C, h);
  for (let i = 0; i < 120 && inkGrounds.some((g) => contrast(ink, g) < 4.5); i++) {
    inkL += theme === 'dark' ? 0.005 : -0.005;
    ink = oklchToHex(inkL, C, h);
  }

  return {
    brand: pick.hex,
    'brand-hover': hover,
    'on-brand': pick.on,
    'brand-soft': soft,
    'brand-ink': ink,
    'focus-ring': `0 0 0 2px ${S.surface}, 0 0 0 4px ${ink}`,
  };
}

// Áp bộ màu suy ra lên một phần tử (mặc định :root) — dùng ở booking-web khi biết rạp.
export function applyBrand(input, theme = 'dark', el) {
  const t = deriveBrand(input, theme);
  const target = el || document.documentElement;
  Object.entries(t).forEach(([k, v]) => target.style.setProperty('--' + k, v));
  // bí danh khai báo ở :root không tự đổi theo khi ghi đè trên phần tử con — khai báo lại
  if (target !== document.documentElement) { target.style.setProperty('--seat-mine', 'var(--brand)'); target.style.setProperty('--on-seat-mine', 'var(--on-brand)'); target.style.setProperty('--screen', 'var(--brand)'); }
  return t;
}
