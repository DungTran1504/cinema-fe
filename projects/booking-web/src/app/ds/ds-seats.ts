import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { ButtonComponent, SwitchComponent, TabItem, TabsComponent, ToastService } from '@cinema/ui';
import {
  Connection,
  HoldTimerComponent,
  LiveIndicatorComponent,
  mergeState,
  PaintCell,
  PRICES,
  Room,
  ROOMS,
  sampleState,
  SeatData,
  SeatMapComponent,
  SeatMapMode,
  SeatStateMap,
  SummaryBarComponent,
} from '@cinema/seat-map';

type RoomKey = keyof typeof ROOMS;
const HOLD_MS = 600_000;

/** Mẫu sơ đồ ghế trên /_ds: Phòng 1/3/5, ba chế độ, giả realtime bằng nút (chưa nối backend). */
@Component({
  selector: 'app-ds-seats',
  imports: [ButtonComponent, SwitchComponent, TabsComponent, SeatMapComponent, SummaryBarComponent, HoldTimerComponent, LiveIndicatorComponent],
  templateUrl: './ds-seats.html',
})
export class DsSeats {
  private readonly toast = inject(ToastService);

  protected readonly roomItems: TabItem[] = [
    { value: 'p1', label: 'Phòng 1' },
    { value: 'p3', label: 'Phòng 3' },
    { value: 'p5', label: 'Phòng 5' },
  ];
  protected readonly modeItems: TabItem[] = [
    { value: 'customer', label: 'Khách' },
    { value: 'cashier', label: 'Thu ngân' },
    { value: 'editor', label: 'Trình vẽ' },
  ];
  protected readonly connItems: TabItem[] = [
    { value: 'live', label: 'Trực tiếp' },
    { value: 'reconnecting', label: 'Đang kết nối lại' },
    { value: 'offline', label: 'Mất kết nối' },
  ];
  protected readonly connections: Connection[] = ['live', 'reconnecting', 'offline'];
  protected readonly timerSamples = [600, 120, 30, 0];
  protected readonly prices = PRICES;

  protected readonly roomKey = signal<string | undefined>('p3');
  protected readonly modeKey = signal<string | undefined>('customer');
  protected readonly connKey = signal<string | undefined>('live');
  protected readonly fake409 = signal(false);

  protected readonly room = computed(() => ROOMS[(this.roomKey() ?? 'p3') as RoomKey]());
  protected readonly mode = computed(() => (this.modeKey() ?? 'customer') as SeatMapMode);
  protected readonly connection = computed(() => (this.connKey() ?? 'live') as Connection);

  protected readonly state = linkedSignal<SeatStateMap>(() => sampleState(this.room()));
  protected readonly expiresAt = linkedSignal<Room, number | undefined>({ source: this.room, computation: () => Date.now() + HOLD_MS });
  protected readonly selection = linkedSignal({ source: () => [this.room(), this.mode()], computation: () => new Set<string>() });
  protected readonly shake = signal<{ id: string; key: number } | undefined>(undefined);

  protected readonly mine = computed(() =>
    mergeState(this.room(), this.state())
      .flat()
      .filter((s) => s.status === 'mine'),
  );
  protected readonly total = computed(() => this.mine().reduce((t, s) => t + PRICES[s.type], 0));

  private set(ids: string[], v: SeatStateMap[string] | undefined) {
    this.state.update((st) => {
      const next = { ...st };
      for (const id of ids) {
        if (v === undefined) delete next[id];
        else next[id] = v;
      }
      return next;
    });
  }

  protected addMine(seats: SeatData[]) {
    if (!seats.length) return;
    if (!this.mine().length) this.expiresAt.set(Date.now() + HOLD_MS);
    this.set(
      seats.map((s) => s.id),
      'mine',
    );
  }

  protected onToggle({ seat, on }: { seat: SeatData; on: boolean }) {
    if (!on) {
      this.set([seat.id], undefined);
      if (!this.mine().length) this.expiresAt.set(undefined);
      return;
    }
    if (this.fake409()) {
      // Giả API giữ ghế trả 409: người khác vừa lấy.
      this.fake409.set(false);
      this.set([seat.id], { status: 'held', heldBy: 'online' });
      this.shake.set({ id: seat.id, key: Date.now() });
      this.toast.show({ tone: 'warning', message: `Ghế ${seat.label} vừa có người khác chọn` });
      return;
    }
    this.addMine([seat]);
  }

  protected onLimit() {
    this.toast.show({ tone: 'warning', message: 'Bạn chỉ chọn được tối đa 8 ghế mỗi lượt' });
  }

  protected onPaint(cells: PaintCell[]) {
    this.selection.update((sel) => {
      const next = new Set(sel);
      for (const c of cells) {
        const id = c.seatId ?? `cell:${c.row}:${c.col}`;
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  /** Giả delta từ WebSocket: một ghế trống ngẫu nhiên chuyển sang người khác giữ. */
  protected otherHolds() {
    const free = mergeState(this.room(), this.state())
      .flat()
      .filter((s) => s.status === 'available');
    const s = free[Math.floor(Math.random() * free.length)];
    if (s) this.set([s.id], { status: 'held', heldBy: Math.random() < 0.5 ? 'online' : 'counter' });
  }

  protected onExpire() {
    this.toast.show({ tone: 'warning', title: 'Hết thời gian giữ ghế', message: 'Ghế bạn chọn đã được nhả.' });
  }
}
