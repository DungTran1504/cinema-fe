import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { oklchToHex } from '../brand/color';

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PosterShape {
  kind: 'circle' | 'rect' | 'path';
  attrs: Record<string, string | number>;
}

const c = (L: number, C: number, h: number) => oklchToHex(L, C, ((h % 360) + 360) % 360);

/** Poster trừu tượng khi phim chưa có ảnh: 4 biến thể, cố định theo tên (port PosterArt của browse.jsx). */
export function posterArt(seed: string, hue: number, variant?: number): { bg: string; shapes: PosterShape[] } {
  const r = rng(hashStr(seed));
  const v = variant ?? (hashStr(seed) >>> 7) % 4;
  const bg = c(0.24, 0.05, hue);
  const mid = c(0.46, 0.11, hue + 18);
  const hi = c(0.78, 0.13, hue + 40);
  const acc = c(0.88, 0.09, hue + 70);
  const deep = c(0.16, 0.03, hue);
  const cx0 = 40 + r() * 120;
  const cy0 = 70 + r() * 70;
  const R0 = 38 + r() * 30;
  const circle = (attrs: PosterShape['attrs']): PosterShape => ({ kind: 'circle', attrs });
  const rect = (attrs: PosterShape['attrs']): PosterShape => ({ kind: 'rect', attrs });
  const shapes: PosterShape[] = [];
  if (v === 0) {
    shapes.push(
      circle({ cx: cx0, cy: cy0, r: R0, fill: hi }),
      circle({ cx: cx0, cy: cy0, r: R0 + 22, fill: 'none', stroke: acc, 'stroke-width': 2 }),
      circle({ cx: cx0, cy: cy0, r: R0 + 44, fill: 'none', stroke: mid, 'stroke-width': 2 }),
      rect({ x: 0, y: 210, width: 200, height: 90, fill: deep }),
      rect({ x: 0, y: 200, width: 200, height: 10, fill: mid }),
    );
  } else if (v === 1) {
    shapes.push(circle({ cx: cx0, cy: 190, r: R0 + 10, fill: hi }));
    for (let i = 0; i < 4; i++) shapes.push(rect({ x: 0, y: 200 + i * 26, width: 200, height: 14 - i * 2, fill: i % 2 ? acc : mid }));
    shapes.push(rect({ x: 0, y: 292, width: 200, height: 8, fill: deep }));
  } else if (v === 2) {
    for (let i = 0; i < 12; i++) {
      const fill = [mid, hi, deep, acc][Math.floor(r() * 4)];
      shapes.push(rect({ x: (i % 3) * 66 + 4, y: Math.floor(i / 3) * 74 + 8, width: 58, height: 66, rx: r() > 0.6 ? 29 : 6, fill }));
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const d = `M -20 ${120 + i * 36} Q 100 ${60 + i * 36 + r() * 40} 220 ${120 + i * 36}`;
      shapes.push({ kind: 'path', attrs: { d, fill: 'none', stroke: i === 2 ? acc : i % 2 ? hi : mid, 'stroke-width': i === 2 ? 10 : 6 } });
    }
    shapes.push(circle({ cx: cx0, cy: 60, r: 22, fill: acc }));
  }
  return { bg, shapes };
}

@Component({
  selector: 'cb-poster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'cb-poster', role: 'img', '[attr.aria-label]': '"Poster " + title()' },
  template: `
    @if (src() !== broken() && src(); as s) {
      <img [src]="s" alt="" (error)="broken.set(s)" />
    } @else {
      <svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <svg:rect width="200" height="300" [attr.fill]="drawing().bg" />
        @for (sh of drawing().shapes; track $index) {
          @switch (sh.kind) {
            @case ('circle') {
              <svg:circle [attr.cx]="sh.attrs['cx']" [attr.cy]="sh.attrs['cy']" [attr.r]="sh.attrs['r']" [attr.fill]="sh.attrs['fill']"
                [attr.stroke]="sh.attrs['stroke']" [attr.stroke-width]="sh.attrs['stroke-width']" />
            }
            @case ('rect') {
              <svg:rect [attr.x]="sh.attrs['x']" [attr.y]="sh.attrs['y']" [attr.width]="sh.attrs['width']" [attr.height]="sh.attrs['height']"
                [attr.rx]="sh.attrs['rx']" [attr.fill]="sh.attrs['fill']" />
            }
            @case ('path') {
              <svg:path [attr.d]="sh.attrs['d']" [attr.fill]="sh.attrs['fill']" [attr.stroke]="sh.attrs['stroke']" [attr.stroke-width]="sh.attrs['stroke-width']" />
            }
          }
        }
      </svg>
    }
  `,
})
export class PosterComponent {
  readonly src = input<string | null>();
  readonly title = input('');
  readonly hue = input<number>();
  readonly art = input<number>();

  /** Ảnh không tải được: vẽ theo tên thay cho biểu tượng ảnh vỡ. */
  protected readonly broken = signal<string | undefined>(undefined);
  protected readonly drawing = computed(() => posterArt(this.title(), this.hue() ?? hashStr(this.title()) % 360, this.art()));
}
