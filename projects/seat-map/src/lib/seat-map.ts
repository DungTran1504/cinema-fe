import { Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { LiveIndicatorComponent } from './live-indicator';
import { Connection, Prices, Room, SeatData, SeatMapMode, SeatStateMap, SeatStatus } from './model';
import { firstFocusable, moveFocus, NavKey } from './nav';
import { mergeState, PRICES, seatAriaLabel } from './room';
import { SeatComponent } from './seat';
import { SeatLegendComponent } from './seat-legend';

const NAV_KEYS: string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

export interface PaintCell {
  row: string;
  col: number;
  seatId?: string;
}

/** Sơ đồ ghế trực tiếp cho 3 chế độ. Chỉ nhận room + state + connection, không tự mở WebSocket. */
@Component({
  selector: 'cb-seat-map',
  imports: [SeatComponent, SeatLegendComponent, LiveIndicatorComponent],
  styles: ':host { display: contents; }',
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

  protected readonly view = signal({ k: 1, x: 0, y: 0 });
  protected readonly transform = computed(() => `translate(${this.view().x}px, ${this.view().y}px) scale(${this.view().k})`);
  protected readonly vh = computed(() => this.height() ?? Math.min(this.maxHeight(), Math.max(this.minHeight(), 300)));

  readonly focusId = signal<string | null>(null);
  protected readonly curFocus = computed(() => {
    const id = this.focusId();
    return id && this.byId().has(id) ? id : firstFocusable(this.seatRows());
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
    inject(DestroyRef).onDestroy(() => {
      this.timers.forEach(clearTimeout);
      clearTimeout(this.flashTimer);
      clearTimeout(this.shakeTimer);
    });

    // Ghế đổi trạng thái do người khác thì nhấp sáng; bỏ qua ghế liên quan "của tôi".
    effect(() => {
      const flat = this.flat();
      const p = this.prevStatus;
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

  protected onSeatClick(s: SeatData) {
    this.focusId.set(s.id);
    this.handleSeat(s);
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
    if (!NAV_KEYS.includes(e.key)) return;
    e.preventDefault();
    const t = moveFocus(this.seatRows(), s, e.key as NavKey);
    if (!t) return;
    this.focusId.set(t.id);
    this.seatEl(t.id)?.focus();
  }

  protected seatEl(id: string): HTMLElement | undefined {
    const all = this.cv().nativeElement.querySelectorAll<HTMLElement>('button[data-seat]');
    return [...all].find((el) => el.getAttribute('data-seat') === id);
  }
}
