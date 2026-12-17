// Suy bộ màu thương hiệu đạt WCAG AA từ 1 màu chủ đạo của rạp. Port nguyên văn color.js (deriveBrand, applyBrand).
import { contrast, hexToOklch, isHexColor, ON_DARK_TEXT, ON_LIGHT_TEXT, oklchToHex, SURFACES } from './color';

export type BrandTheme = 'dark' | 'light';

export interface BrandTokens {
  brand: string;
  'brand-hover': string;
  'on-brand': string;
  'brand-soft': string;
  'brand-ink': string;
  'focus-ring': string;
}

interface Pick {
  hex: string;
  l: number;
  dl: number;
}

export function deriveBrand(input: string, theme: BrandTheme = 'dark'): BrandTokens {
  const S = SURFACES[theme];
  const { L, C, h } = hexToOklch(input);
  const fills = [S.surface, S.raised, S.overlay];
  const fillOk = (hex: string) => fills.every((s) => contrast(hex, s) >= 3);

  const search = (pred: (hex: string) => boolean): Pick | null => {
    let best: Pick | null = null;
    for (const dir of [-1, 1]) {
      for (let i = 0; i <= 160; i++) {
        const l = L + dir * i * 0.005;
        if (l < 0.08 || l > 0.97) break;
        const hex = oklchToHex(l, C, h);
        if (pred(hex)) {
          if (!best || i * 0.005 < best.dl) best = { hex, l, dl: i * 0.005 };
          break;
        }
      }
    }
    return best;
  };
  const w = search((x) => contrast(ON_LIGHT_TEXT, x) >= 4.5 && fillOk(x));
  const d = search((x) => contrast(ON_DARK_TEXT, x) >= 4.5 && fillOk(x));
  const pick = w && (w.dl <= 0.08 || !d) ? { ...w, on: ON_LIGHT_TEXT } : { ...(d as Pick), on: ON_DARK_TEXT };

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

/** Áp bộ màu lên `el` (mặc định <html>). Màu không hợp lệ: không ghi gì, trả null. */
export function applyBrand(input: string, theme: BrandTheme = 'dark', el?: HTMLElement): BrandTokens | null {
  if (!isHexColor(input)) return null;
  const t = deriveBrand(input, theme);
  const target = el ?? document.documentElement;
  Object.entries(t).forEach(([k, v]) => target.style.setProperty('--' + k, v));
  // bí danh khai ở :root không tự đổi khi ghi đè trên phần tử con — khai lại
  if (target !== document.documentElement) {
    target.style.setProperty('--seat-mine', 'var(--brand)');
    target.style.setProperty('--on-seat-mine', 'var(--on-brand)');
    target.style.setProperty('--screen', 'var(--brand)');
  }
  return t;
}
