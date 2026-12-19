import { SeatMapMode } from './model';

export interface Size {
  w: number;
  h: number;
}
export interface View {
  k: number;
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Tỉ lệ vừa khung; khi phải thu nhỏ thì chừa lề 48px mỗi bên cho cụm nút phóng (trừ trình vẽ). */
export function fitScale(vw: number, nat: Size, availH: number, mode: SeatMapMode): number {
  if (!nat.w || !vw) return 1;
  const fit0 = Math.min(1, vw / nat.w, availH / nat.h);
  return mode !== 'editor' && fit0 < 0.999 && vw > 240 ? Math.min(1, (vw - 96) / nat.w, availH / nat.h) : fit0;
}

/** Nội dung nhỏ hơn khung thì canh giữa, lớn hơn thì kẹp để không lộ khoảng trống. */
export function clampView(k: number, x: number, y: number, nat: Size, vw: number, vh: number): View {
  const cw = nat.w * k;
  const ch = nat.h * k;
  return {
    k,
    x: cw <= vw ? (vw - cw) / 2 : clamp(x, vw - cw, 0),
    y: ch <= vh ? (vh - ch) / 2 : clamp(y, vh - ch, 0),
  };
}

/** Phóng tới k, giữ điểm (px, py) của khung đứng yên. */
export function zoomAt(
  v: View,
  k: number,
  px: number,
  py: number,
  fitK: number,
  maxK: number,
  nat: Size,
  vw: number,
  vh: number,
): View & { fit: boolean } {
  k = clamp(k, fitK, maxK);
  const nx = px - (px - v.x) * (k / v.k);
  const ny = py - (py - v.y) * (k / v.k);
  return { ...clampView(k, nx, ny, nat, vw, vh), fit: Math.abs(k - fitK) < 1e-3 };
}

/** Dời khung nhìn để ô p (toạ độ canvas) nằm trọn trong khung, lề 8px. */
export function ensureVisible(v: View, p: Rect, vw: number, vh: number, nat: Size): View {
  let { x, y } = v;
  const sx = p.x * v.k + x;
  const sy = p.y * v.k + y;
  const sw = p.w * v.k;
  const sh = p.h * v.k;
  if (sx < 8) x += 8 - sx;
  if (sx + sw > vw - 8) x -= sx + sw - (vw - 8);
  if (sy < 8) y += 8 - sy;
  if (sy + sh > vh - 8) y -= sy + sh - (vh - 8);
  return clampView(v.k, x, y, nat, vw, vh);
}
