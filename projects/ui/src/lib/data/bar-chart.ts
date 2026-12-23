import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { formatCompactVND, formatVND } from '../format/format';

export interface BarDatum {
  label: string;
  online: number;
  counter: number;
}

const SERIES = [
  { key: 'online', label: 'Online' },
  { key: 'counter', label: 'Tại quầy' },
] as const;
const W = 640;
const PAD_L = 48;
const PAD_B = 28;
const PAD_T = 8;

/** Biểu đồ cột xếp chồng Online / Tại quầy; rê chuột hoặc Tab vào cột để xem số. */
@Component({
  selector: 'cb-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: contents; }',
  template: `
    <figure class="cb-chart" style="margin: 0">
      <figcaption class="cb-chart__head">
        @if (title()) {
          <h3 class="cb-chart__title">{{ title() }}</h3>
        }
        <span class="cb-chart__legend">
          @for (s of series; track s.key) {
            <span><span class="cb-key" [class]="'cb-key--' + s.key"></span>{{ s.label }}</span>
          }
        </span>
      </figcaption>
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + height()" [attr.height]="height()" role="img" [attr.aria-label]="summary()">
        @for (t of ticks(); track t.label) {
          <g>
            <line class="cb-chart__grid" [attr.x1]="padL" [attr.x2]="width" [attr.y1]="t.y" [attr.y2]="t.y" />
            <text class="cb-chart__tick" [attr.x]="padL - 8" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
          </g>
        }
        @for (c of cols(); track c.label; let i = $index) {
          <g class="cb-chart__col" tabindex="0" [attr.aria-label]="c.aria"
            (mouseenter)="active.set(i)" (mouseleave)="active.set(null)" (focus)="active.set(i)" (blur)="active.set(null)"
          >
            <rect class="cb-chart__hit" [attr.x]="c.hitX" [attr.y]="padT" [attr.width]="c.hitWidth" [attr.height]="plot()" rx="6" />
            @for (b of c.bars; track b.key) {
              <rect [class]="'cb-chart__bar--' + b.key" [attr.x]="c.x" [attr.y]="b.y" [attr.width]="c.width" [attr.height]="b.height" [attr.rx]="b.rx" />
            }
            <text class="cb-chart__xlabel" [attr.x]="c.center" [attr.y]="height() - 8" text-anchor="middle">{{ c.label }}</text>
          </g>
        }
      </svg>
      @if (tip(); as c) {
        <div class="cb-chart__tip" [style.left]="c.tipLeft" [style.top]="c.tipTop" [style.transform]="c.tipShift">
          <b>{{ c.label }}</b> · {{ c.total }}<br />{{ c.detail }}
        </div>
      }
    </figure>
  `,
})
export class BarChartComponent {
  readonly data = input.required<BarDatum[]>();
  readonly title = input<string>();
  readonly height = input(220);

  protected readonly series = SERIES;
  protected readonly width = W;
  protected readonly padL = PAD_L;
  protected readonly padT = PAD_T;
  protected readonly active = signal<number | null>(null);
  protected readonly plot = computed(() => this.height() - PAD_T - PAD_B);

  /** Bước trục tròn số (1, 2, 2,5, 5 × 10ⁿ), tối đa 4 khoảng; mọi cột bằng 0 thì trục 0–1. */
  private readonly scale = computed(() => {
    const top = Math.max(1, ...this.data().map((d) => d.online + d.counter));
    const mag = 10 ** Math.floor(Math.log10(top));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => top / s <= 4) ?? mag * 10;
    return { step, max: Math.ceil(top / step) * step };
  });

  protected readonly ticks = computed(() => {
    const { step, max } = this.scale();
    return Array.from({ length: Math.round(max / step) + 1 }, (_, i) => ({ y: this.y(i * step), label: formatCompactVND(i * step) }));
  });

  protected readonly cols = computed(() => {
    const data = this.data();
    const cw = (W - PAD_L) / data.length;
    const width = Math.min(40, cw * 0.56);
    return data.map((d, i) => {
      const left = PAD_L + i * cw;
      const center = left + cw / 2;
      const total = d.online + d.counter;
      const parts = SERIES.map((s) => `${s.label} ${formatVND(d[s.key])}`);
      let acc = 0;
      const bars = SERIES.map((s, si) => {
        const [y0, y1] = [this.y(acc), this.y(acc + d[s.key])];
        acc += d[s.key];
        return { key: s.key, y: y1, height: Math.max(0, y0 - y1 - (si > 0 ? 2 : 0)), rx: si === SERIES.length - 1 ? 4 : 0 };
      }).filter((b) => d[b.key] > 0);
      return {
        label: d.label,
        total: formatVND(total),
        detail: parts.join(' · '),
        aria: `${d.label}: ${parts.join(', ')}`,
        x: center - width / 2,
        center,
        width,
        hitX: left + 2,
        hitWidth: cw - 4,
        bars,
        // Hình SVG không rộng quá W và nằm giữa khung nên tính từ tâm và từ đáy; dịch theo vị trí cột để chú giải không tràn khung.
        tipLeft: `calc(50% + min(${W}px, 100%) * ${(center - W / 2) / W})`,
        tipTop: `calc(100% - ${this.height() - this.y(total) + 8}px)`,
        tipShift: `translate(-${(center / W) * 100}%, -100%)`,
      };
    });
  });

  protected readonly summary = computed(() => {
    const title = this.title();
    return (title ? `${title}: ` : '') + this.cols().map((c) => `${c.label} ${c.total}`).join(', ');
  });

  protected readonly tip = computed(() => {
    const i = this.active();
    return i === null ? undefined : this.cols()[i];
  });

  private y(value: number): number {
    return PAD_T + this.plot() * (1 - value / this.scale().max);
  }
}
