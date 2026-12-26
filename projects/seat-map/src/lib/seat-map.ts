import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { IconDirective } from '@cinema/ui';
import { LiveIndicatorComponent } from './live-indicator';
import { Connection, PaintCell, Prices, Room, SeatData, SeatMapMode, SeatStateMap, SeatStatus } from './model';
import { firstFocusable, GridPos, moveCell, moveFocus, nearestCell, NavKey, seatAt } from './nav';
import { mergeState, PRICES, seatAriaLabel } from './room';
import { SeatComponent } from './seat';
import { SeatLegendComponent } from './seat-legend';
import { hitIds, paintCells, pickForCounter } from './band';
import { clampView, ensureVisible, fitScale, Rect, Size, View, zoomAt } from './viewport';

const MM_W = 112;

type Gesture =
  | { type: 'pinch'; d0: number; k0: number; x0: number; y0: number; m: { x: number; y: number } }
  | { type: 'pan' | 'band'; start: { x: number; y: number }; x0: number; y0: number };

const samePos = (a: Record<string, Rect>, b: Record<string, Rect>) => {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => {
    const p = a[k];
    const q = b[k];
    return !!q && p.x === q.x && p.y === q.y && p.w === q.w && p.h === q.h;
  });
};

const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
const isNavKey = (key: string): key is NavKey => NAV_KEYS.includes(key);

/** Sơ đồ ghế trực tiếp cho 3 chế độ. Chỉ nhận room + state + connection, không tự mở WebSocket. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cb-seat-map',
  imports: [SeatComponent, SeatLegendComponent, LiveIndicatorComponent, IconDirective],
  styles: `
    :host { display: contents; }
    .cb-cell-empty:focus-visible { outline: none; box-shadow: var(--focus-ring); z-index: 1; }
  `,
  templateUrl: './seat-map.html',
})
export class SeatMapComponent {
  readonly room = input.required<Room>();
  readonly state = input<SeatStateMap>({});
  readonly prices = input<Prices>(PRICES);
  readonly mode = input<SeatMapMode>('customer');
  readonly maxSeats = input(8);
  readonly connection = input<Connection>('live');
  readonly showLive = input(true);
  readonly legend = input(true);
  readonly height = input<number>();
  readonly maxHeight = input(560);
  readonly minHeight = input(320);
  readonly selection = input<Set<string>>();
  readonly shake = input<{ id: string; key: unknown }>();
  readonly announcement = input<string>();
  readonly label = input<string>();

  // eslint-disable-next-line @angular-eslint/no-output-native -- giữ tên onToggle của bản thiết kế
  readonly toggle = output<{ seat: SeatData; on: boolean }>();
  readonly selectMany = output<SeatData[]>();
  readonly limit = output<SeatData | undefined>();
  readonly blocked = output<{ seat: SeatData; reason: SeatStatus | 'offline' }>();
  readonly paint = output<PaintCell[]>();

  protected readonly vp = viewChild.required<ElementRef<HTMLElement>>('vp');
  protected readonly cv = viewChild.required<ElementRef<HTMLElement>>('cv');

  protected readonly size = computed(() => (this.mode() === 'cashier' ? 'lg' : 'md'));
  protected readonly live = computed(() => this.connection() === 'live');
  protected readonly seatRows = computed(() => mergeState(this.room(), this.state()));
  protected readonly rows = computed(() => this.room().rows.map((r, i) => ({ label: r.label, cells: this.seatRows()[i] })));
  protected readonly flat = computed(() => this.seatRows().flat());
  protected readonly byId = computed(() => new Map(this.flat().map((s) => [s.id, s])));
  protected readonly mineCount = computed(() => this.flat().filter((s) => s.status === 'mine').length);

  protected readonly gridLabel = computed(
    () => this.label() || `Sơ đồ ghế ${this.room().name}. Dùng phím mũi tên để di chuyển, Enter để chọn.`,
  );
  protected readonly gridColumns = computed(() => `22px repeat(${this.room().cols}, var(--s)) 22px`);

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  protected readonly vw = signal(0);
  protected readonly nat = signal<Size>({ w: 0, h: 0 }, { equal: (a, b) => a.w === b.w && a.h === b.h });
  /** Vị trí từng ô trên canvas (chưa phóng), cho bản đồ thu nhỏ và chọn vùng. */
  protected readonly pos = signal<Record<string, Rect>>({}, { equal: samePos });
  /** null = đang vừa khung. */
  protected readonly viewState = signal<View | null>(null);

  protected readonly fitK = computed(() => fitScale(this.vw(), this.nat(), this.height() ?? this.maxHeight(), this.mode()));
  protected readonly vh = computed(
    () => this.height() ?? Math.min(this.maxHeight(), Math.max(this.minHeight(), Math.ceil(this.nat().h * this.fitK()) || 300)),
  );
  protected readonly maxK = computed(() => Math.max(this.fitK() * 3, 1.5));
  protected readonly view = computed<View>(() => {
    const n = this.nat();
    if (!n.w) return { k: 1, x: 0, y: 0 };
    const fitK = this.fitK();
    const s = this.viewState();
    // Khung đổi cỡ (xoay máy) thì kẹp lại mức phóng; về đúng fitK thì coi như vừa khung.
    const k = s ? Math.min(this.maxK(), Math.max(fitK, s.k)) : fitK;
    if (!s || Math.abs(k - fitK) < 1e-3) return clampView(fitK, 0, 0, n, this.vw(), this.vh());
    return clampView(k, s.x, s.y, n, this.vw(), this.vh());
  });
  protected readonly zoomed = computed(() => this.view().k > this.fitK() + 1e-3);
  protected readonly transform = computed(() => `translate(${this.view().x}px, ${this.view().y}px) scale(${this.view().k})`);

  protected readonly minimap = computed(() => {
    const n = this.nat();
    if (!this.zoomed() || !n.w) return null;
    const s = MM_W / n.w;
    const v = this.view();
    const pos = this.pos();
    const rects = this.flat().flatMap((seat) => {
      const p = pos[seat.id];
      return p
        ? [
            {
              id: seat.id,
              cls: 'cb-mm--' + seat.status,
              x: p.x * s,
              y: p.y * s,
              w: Math.max(1, p.w * s - 0.5),
              h: Math.max(1, p.h * s - 0.5),
            },
          ]
        : [];
    });
    const view = { x: (-v.x / v.k) * s, y: (-v.y / v.k) * s, w: (this.vw() / v.k) * s, h: (this.vh() / v.k) * s };
    return { w: MM_W, h: n.h * s, rects, view };
  });

  /** Trình vẽ: các ô không có ghế (lối đi, chỗ trống) theo từng hàng. */
  protected readonly emptyCells = computed(() => {
    const room = this.room();
    if (this.mode() !== 'editor') return room.rows.map(() => []);
    return room.rows.map((r) => {
      const used = new Set<number>();
      r.cells.forEach((c) => {
        for (let i = 0; i < c.span; i++) used.add(c.col + i);
      });
      const out: { key: string; col: number }[] = [];
      for (let c = 0; c < room.cols; c++) if (!used.has(c)) out.push({ key: r.label + ':' + c, col: c });
      return out;
    });
  });

  protected readonly band = signal<Rect | null>(null);
  private readonly ptrs = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  private dragged = false;

  readonly focusId = signal<string | null>(null);
  /** Trình vẽ: ô đang đứng. Theo vị trí chứ không theo id, vì tô xong thì ghế và phần tử của ô đều đổi. */
  protected readonly at = linkedSignal<Room, GridPos | null>({
    source: this.room,
    computation: (room, prev) => nearestCell(room, prev?.value ?? null, prev?.source),
    equal: (a, b) => a?.row === b?.row && a?.col === b?.col,
  });
  protected readonly curFocus = computed(() => {
    if (this.mode() === 'editor') return this.editorSeat()?.id;
    const id = this.focusId();
    return id && this.byId().has(id) ? id : firstFocusable(this.seatRows());
  });
  private readonly editorSeat = computed(() => {
    const at = this.at();
    return at ? seatAt(this.room().rows.find((r) => r.label === at.row)?.cells ?? [], at.col) : undefined;
  });
  /** Trình vẽ: khoá ô trống nhận Tab; null khi đang đứng trên ghế. */
  protected readonly curCell = computed(() => {
    const at = this.at();
    return at && !this.editorSeat() ? at.row + ':' + at.col : null;
  });

  protected readonly flash = signal<Record<string, boolean>>({});
  protected readonly shakeId = signal<string | null>(null);
  protected readonly say = signal('');

  private prevStatus: Map<string, SeatStatus> | null = null;
  private lastShakeKey: unknown = undefined;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private flashTimer?: ReturnType<typeof setTimeout>;
  private shakeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => {
      const vp = this.vp().nativeElement;
      const ro = new ResizeObserver(() => this.measure());
      ro.observe(vp);
      vp.addEventListener('wheel', this.onWheel, { passive: false });
      vp.addEventListener('click', this.onClickCapture, true);
      vp.addEventListener('scroll', this.onScroll);
      this.destroyRef.onDestroy(() => {
        ro.disconnect();
        vp.removeEventListener('scroll', this.onScroll);
        vp.removeEventListener('wheel', this.onWheel);
        vp.removeEventListener('click', this.onClickCapture, true);
      });
    });
    effect(() => {
      this.room();
      this.mode();
      afterNextRender(() => this.measure(), { injector: this.injector });
    });
    // Trình vẽ: phòng vừa đổi mà DOM chưa vẽ lại, nên còn biết focus có đang ở trong sơ đồ không.
    effect(() => {
      this.room();
      if (untracked(this.mode) !== 'editor' || !this.host.contains(document.activeElement)) return;
      afterNextRender(() => this.focusStop(), { injector: this.injector });
    });

    this.destroyRef.onDestroy(() => {
      this.timers.forEach(clearTimeout);
      clearTimeout(this.flashTimer);
      clearTimeout(this.shakeTimer);
    });

    // Ghế đổi trạng thái do người khác thì nhấp sáng; bỏ qua ghế liên quan "của tôi". Trình vẽ chỉ có một người bấm nên không nhấp.
    effect(() => {
      const flat = this.flat();
      const p = this.prevStatus;
      if (this.mode() === 'editor') {
        this.prevStatus = null;
        return;
      }
      const changed: Record<string, boolean> = {};
      if (p)
        for (const s of flat) {
          const o = p.get(s.id);
          if (o && o !== s.status && o !== 'mine' && s.status !== 'mine') changed[s.id] = true;
        }
      this.prevStatus = new Map(flat.map((s) => [s.id, s.status]));
      if (Object.keys(changed).length) {
        clearTimeout(this.flashTimer);
        this.flash.set(changed);
        this.flashTimer = setTimeout(() => this.flash.set({}), 320);
      }
    });

    effect(() => {
      const sh = this.shake();
      if (!sh || sh.key === this.lastShakeKey) return;
      this.lastShakeKey = sh.key;
      clearTimeout(this.shakeTimer);
      this.shakeId.set(sh.id);
      this.shakeTimer = setTimeout(() => this.shakeId.set(null), 380);
    });

    effect(() => {
      const a = this.announcement();
      if (a) this.say.set(a);
    });
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  /** Xoá rồi đặt lại để trình đọc màn hình đọc cả khi lời báo trùng lần trước. */
  protected tell(m: string) {
    this.say.set('');
    this.later(() => this.say.set(m), 30);
  }

  protected onSeatFocus(s: SeatData) {
    this.focusId.set(s.id);
    this.at.set({ row: s.row, col: s.col });
  }

  protected onSeatClick(s: SeatData) {
    this.onSeatFocus(s);
    this.handleSeat(s);
  }

  protected onCellClick(row: string, col: number) {
    this.at.set({ row, col });
    this.paint.emit([{ row, col }]);
  }

  private handleSeat(s: SeatData) {
    if (this.mode() === 'editor') {
      this.paint.emit([{ row: s.row, col: s.col, seatId: s.id }]);
      return;
    }
    if (s.status === 'mine') {
      this.toggle.emit({ seat: s, on: false });
      return;
    }
    if (s.status !== 'available') {
      this.blocked.emit({ seat: s, reason: s.status });
      this.tell(`Ghế ${s.label} ${seatAriaLabel(s, 0, this.mode()).split(', ').pop()}`);
      return;
    }
    if (!this.live()) {
      this.blocked.emit({ seat: s, reason: 'offline' });
      this.tell('Đang kết nối lại, tạm thời chưa chọn được ghế mới');
      return;
    }
    if (this.mineCount() >= this.maxSeats()) {
      this.limit.emit(s);
      this.tell(`Bạn chỉ chọn được tối đa ${this.maxSeats()} ghế mỗi lượt`);
      return;
    }
    this.toggle.emit({ seat: s, on: true });
  }

  protected onSeatKey(e: KeyboardEvent, s: SeatData) {
    if (this.mode() === 'editor') {
      this.onEditorKey(e);
      return;
    }
    if (!isNavKey(e.key)) return;
    e.preventDefault();
    const t = moveFocus(this.seatRows(), s, e.key);
    if (!t) return;
    this.focusId.set(t.id);
    this.seatEl(t.id)?.focus({ preventScroll: true });
    const p = this.pos()[t.id];
    if (p && this.zoomed()) this.setView(ensureVisible(this.view(), p, this.vw(), this.vh(), this.nat()));
  }

  protected onEditorKey(e: KeyboardEvent) {
    // Giữ phím Enter thì trình duyệt bấm liên tục, công cụ bật tắt sẽ nhảy qua nhảy lại.
    if (e.key === 'Enter' && e.repeat) return e.preventDefault();
    const from = this.at();
    if (!from || !isNavKey(e.key)) return;
    e.preventDefault();
    this.at.set(moveCell(this.room(), from, e.key));
    const id = this.curFocus();
    const cell = this.curCell();
    const el = id !== undefined ? this.seatEl(id) : this.cellEl(cell);
    // Chưa phóng thì để trình duyệt cuộn trang tới ô; đang phóng thì tự kéo khung nhìn.
    const zoomed = this.zoomed();
    el?.focus({ preventScroll: zoomed });
    const p = this.pos()[id ?? 'cell:' + cell];
    if (p && zoomed) this.setView(ensureVisible(this.view(), p, this.vw(), this.vh(), this.nat()));
  }

  private focusStop() {
    this.cv().nativeElement.querySelector<HTMLElement>('button[tabindex="0"]')?.focus({ preventScroll: true });
  }

  private finishBand(hit: string[]) {
    if (this.mode() === 'editor') {
      const cells = paintCells(hit, this.byId());
      if (cells.length) this.paint.emit(cells);
      return;
    }
    const seats = hit.flatMap((id) => this.byId().get(id) ?? []);
    const { pick, overLimit } = pickForCounter(seats, this.mineCount(), this.maxSeats());
    if (!this.live()) {
      if (pick.length) this.tell('Đang kết nối lại, tạm thời chưa chọn được ghế mới');
      return;
    }
    if (overLimit) {
      this.limit.emit(undefined);
      this.tell(`Bạn chỉ chọn được tối đa ${this.maxSeats()} ghế mỗi lượt`);
    }
    if (pick.length) this.selectMany.emit(pick);
  }

  private measure() {
    const vp = this.vp().nativeElement;
    const cv = this.cv().nativeElement;
    this.vw.set(vp.clientWidth);
    this.nat.set({ w: cv.offsetWidth, h: cv.offsetHeight });
    const rect = (el: HTMLElement): Rect => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    const P: Record<string, Rect> = {};
    cv.querySelectorAll<HTMLElement>('[data-seat]').forEach((el) => (P[el.getAttribute('data-seat')!] = rect(el)));
    cv.querySelectorAll<HTMLElement>('[data-cell]').forEach((el) => (P['cell:' + el.getAttribute('data-cell')] = rect(el)));
    this.pos.set(P);
  }

  private setView(v: View) {
    this.viewState.set(Math.abs(v.k - this.fitK()) < 1e-3 ? null : v);
  }

  protected zoomTo(k: number, px = this.vw() / 2, py = this.vh() / 2) {
    const r = zoomAt(this.view(), k, px, py, this.fitK(), this.maxK(), this.nat(), this.vw(), this.vh());
    this.viewState.set(r.fit ? null : { k: r.k, x: r.x, y: r.y });
  }

  private clamp(k: number, x: number, y: number) {
    return clampView(k, x, y, this.nat(), this.vw(), this.vh());
  }

  private local(e: { clientX: number; clientY: number }) {
    const r = this.vp().nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private readonly onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !this.zoomed()) return;
    e.preventDefault();
    const p = this.local(e);
    const v = this.view();
    if (e.ctrlKey) this.zoomTo(v.k * Math.exp(-e.deltaY * 0.01), p.x, p.y);
    else this.setView(this.clamp(v.k, v.x - e.deltaX, v.y - e.deltaY));
  };

  /** Trình duyệt tự cuộn khung khi focus ghế (Tab, trình đọc màn hình): đổi phần cuộn thành kéo khung nhìn. */
  private readonly onScroll = () => {
    const vp = this.vp().nativeElement;
    const sl = vp.scrollLeft;
    const st = vp.scrollTop;
    if (!sl && !st) return;
    vp.scrollLeft = 0;
    vp.scrollTop = 0;
    const v = this.view();
    this.setView(this.clamp(v.k, v.x - sl, v.y - st));
  };

  /** Vừa kéo xong thì bỏ cú click đi kèm. */
  private readonly onClickCapture = (e: MouseEvent) => {
    if (!this.dragged) return;
    // detail 0: click từ bàn phím/trình đọc màn hình, không đi kèm cú kéo nào.
    if (e.detail === 0) {
      this.dragged = false;
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    this.dragged = false;
  };

  protected onPointerDown(e: PointerEvent) {
    if ((e.target as Element).closest('.cb-seatmap__controls')) return;
    this.ptrs.set(e.pointerId, this.local(e));
    this.dragged = false;
    const v = this.view();
    if (this.ptrs.size === 2) {
      this.band.set(null);
      const [a, b] = [...this.ptrs.values()];
      this.gesture = {
        type: 'pinch',
        d0: Math.hypot(a.x - b.x, a.y - b.y),
        k0: v.k,
        x0: v.x,
        y0: v.y,
        m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    } else this.gesture = { type: this.mode() === 'customer' ? 'pan' : 'band', start: this.local(e), x0: v.x, y0: v.y };
  }

  protected onPointerMove(e: PointerEvent) {
    if (!this.ptrs.has(e.pointerId)) return;
    const p = this.local(e);
    this.ptrs.set(e.pointerId, p);
    const G = this.gesture;
    if (!G) return;
    if (G.type === 'pinch') {
      if (this.ptrs.size !== 2) return;
      const [a, b] = [...this.ptrs.values()];
      const k = Math.min(this.maxK(), Math.max(this.fitK(), (G.k0 * Math.hypot(a.x - b.x, a.y - b.y)) / G.d0));
      this.dragged = true;
      this.setView(this.clamp(k, G.m.x - (G.m.x - G.x0) * (k / G.k0), G.m.y - (G.m.y - G.y0) * (k / G.k0)));
      return;
    }
    const dx = p.x - G.start.x;
    const dy = p.y - G.start.y;
    if (!this.dragged && Math.hypot(dx, dy) < 6) return;
    if (!this.dragged) {
      this.dragged = true;
      try {
        this.vp().nativeElement.setPointerCapture(e.pointerId);
      } catch {
        // con trỏ đã nhả
      }
    }
    if (G.type === 'pan') {
      if (this.zoomed()) this.setView(this.clamp(this.view().k, G.x0 + dx, G.y0 + dy));
    } else this.band.set({ x: Math.min(G.start.x, p.x), y: Math.min(G.start.y, p.y), w: Math.abs(dx), h: Math.abs(dy) });
  }

  protected onPointerUp(e: PointerEvent) {
    this.ptrs.delete(e.pointerId);
    const b = this.band();
    if (b) {
      this.band.set(null);
      this.finishBand(hitIds(this.pos(), b, this.view()));
    }
    if (this.ptrs.size === 0) this.gesture = null;
  }

  protected seatEl(id: string): HTMLElement | undefined {
    const all = this.cv().nativeElement.querySelectorAll<HTMLElement>('button[data-seat]');
    return [...all].find((el) => el.getAttribute('data-seat') === id);
  }

  private cellEl(key: string | null): HTMLElement | undefined {
    const all = this.cv().nativeElement.querySelectorAll<HTMLElement>('button[data-cell]');
    return [...all].find((el) => el.getAttribute('data-cell') === key);
  }
}
