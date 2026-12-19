import { computed, DestroyRef, inject, Injectable, InjectionToken, Signal, signal, WritableSignal } from '@angular/core';
import { applyDelta, SeatChange, SeatsLive } from './apply';

export type Connection = 'live' | 'reconnecting' | 'offline';

export interface SnapshotSeat {
  seatId: string;
  label: string;
  type: string;
  price: number;
  status: string;
  heldBy: string | null;
  row: number;
  col: number;
  span: number;
}

export interface SnapshotMsg {
  type: 'snapshot';
  showtimeId: string;
  version: number;
  salesStatus: string;
  salesCloseAt: string | null;
  startsAt: string;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  rows: number;
  cols: number;
  rowLabels: string[];
  seats: SnapshotSeat[];
}

export interface SeatFeed {
  snapshot: Signal<SnapshotMsg | null>;
  seats: Signal<SeatsLive>;
  version: Signal<number>;
  connection: Signal<Connection>;
  error: Signal<string | null>;
  /** Xin lại snapshot (vd. sau khi giữ ghế trả 409). */
  resync(): void;
  close(): void;
}

export const SEAT_SOCKET_URL = new InjectionToken<string>('SEAT_SOCKET_URL', {
  providedIn: 'root',
  factory: () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`,
});

export const WEB_SOCKET_FACTORY = new InjectionToken<(url: string) => WebSocket>('WEB_SOCKET_FACTORY', {
  providedIn: 'root',
  factory: () => (url: string) => new WebSocket(url),
});

const OPEN = 1;
const PING_MS = 25_000;
const SYNC_MS = 30_000;
/** Gửi ping mà không nhận được tin nào trong khoảng này thì coi kết nối đã chết. */
const PONG_WAIT_MS = 10_000;

interface Entry {
  refs: number;
  snapshot: WritableSignal<SnapshotMsg | null>;
  live: WritableSignal<{ version: number; seats: SeatsLive }>;
  connection: WritableSignal<Connection>;
  error: WritableSignal<string | null>;
  /** Đã xin lại snapshot vì lệch phiên bản, đang chờ. */
  resyncing: boolean;
}

type ServerMsg =
  | SnapshotMsg
  | { type: 'delta'; showtimeId: string; version: number; changes: SeatChange[] }
  | { type: 'pong' }
  | { type: 'reconnect' }
  | { type: 'error'; code: string };

/** Một kết nối WebSocket cho cả app, theo dõi trạng thái ghế từng suất theo phiên bản. */
@Injectable({ providedIn: 'root' })
export class SeatSocket {
  private readonly url = inject(SEAT_SOCKET_URL);
  private readonly create = inject(WEB_SOCKET_FACTORY);
  private readonly feeds = new Map<string, Entry>();
  private ws: WebSocket | null = null;
  private attempts = 0;
  private offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private syncTimer?: ReturnType<typeof setInterval>;
  private pongTimer?: ReturnType<typeof setTimeout>;
  private lastMessageAt = 0;
  /** Các subscribe đang chờ trả lời: server trả lời từng cái theo thứ tự (snapshot hoặc error). */
  private pending: string[] = [];

  constructor() {
    const onOffline = () => {
      this.offline = true;
      this.setAll('offline');
    };
    const onOnline = () => {
      this.offline = false;
      if (!this.feeds.size) return;
      this.setAll('reconnecting');
      if (this.ws?.readyState === OPEN) this.subscribeAll();
      else if (!this.ws) {
        clearTimeout(this.reconnectTimer);
        this.connect();
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      this.feeds.clear();
      this.shutdown();
    });
  }

  watch(showtimeId: string): SeatFeed {
    let e = this.feeds.get(showtimeId);
    if (!e) {
      e = {
        refs: 0,
        snapshot: signal(null),
        live: signal({ version: 0, seats: {} }),
        connection: signal(this.offline ? 'offline' : 'reconnecting'),
        error: signal(null),
        resyncing: false,
      };
      this.feeds.set(showtimeId, e);
      if (this.ws?.readyState === OPEN) this.subscribe(showtimeId);
      else if (!this.ws && !this.reconnectTimer) this.connect();
    }
    e.refs++;
    const entry = e;
    let closed = false;
    return {
      snapshot: entry.snapshot.asReadonly(),
      seats: computed(() => entry.live().seats),
      version: computed(() => entry.live().version),
      connection: entry.connection.asReadonly(),
      error: entry.error.asReadonly(),
      resync: () => {
        if (!closed) this.subscribe(showtimeId);
      },
      close: () => {
        if (closed) return;
        closed = true;
        if (--entry.refs > 0) return;
        this.feeds.delete(showtimeId);
        this.send({ type: 'unsubscribe', showtimeId });
        if (!this.feeds.size) this.shutdown();
      },
    };
  }

  private connect() {
    this.reconnectTimer = undefined;
    let ws: WebSocket;
    try {
      ws = this.create(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.lastMessageAt = Date.now();
      this.pending = [];
      this.subscribeAll();
      this.pingTimer = setInterval(() => {
        const sentAt = Date.now();
        this.send({ type: 'ping' });
        clearTimeout(this.pongTimer);
        this.pongTimer = setTimeout(() => {
          if (this.lastMessageAt < sentAt) this.lost(ws, true);
        }, PONG_WAIT_MS);
      }, PING_MS);
      this.syncTimer = setInterval(() => this.subscribeAll(), SYNC_MS);
    };
    ws.onmessage = (ev: MessageEvent) => {
      if (ws !== this.ws) return;
      this.lastMessageAt = Date.now();
      // Socket vẫn nhận được tin: sự kiện offline của trình duyệt là báo nhầm.
      if (this.offline) {
        this.offline = false;
        this.feeds.forEach((e) => {
          if (e.connection() === 'offline') e.connection.set(e.snapshot() ? 'live' : 'reconnecting');
        });
      }
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.handle(msg);
    };
    ws.onclose = () => this.lost(ws, false);
  }

  /** Socket đóng hoặc chết (mạng rớt nửa chừng): bỏ socket, hẹn nối lại. */
  private lost(ws: WebSocket, close: boolean) {
    if (ws !== this.ws) return;
    this.ws = null;
    this.stopTimers();
    if (close) ws.close();
    this.pending = [];
    this.feeds.forEach((e) => (e.resyncing = false));
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (!this.feeds.size) return;
    if (this.offline) return this.setAll('offline');
    this.setAll('reconnecting');
    const delay = Math.min(15_000, 500 * 2 ** this.attempts) * (0.5 + Math.random() / 2);
    this.attempts++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private handle(msg: ServerMsg) {
    switch (msg.type) {
      case 'snapshot': {
        const i = this.pending.indexOf(msg.showtimeId);
        if (i >= 0) this.pending.splice(i, 1);
        const e = this.feeds.get(msg.showtimeId);
        if (!e) return;
        const seats: SeatsLive = {};
        for (const s of msg.seats) seats[s.seatId] = { status: s.status, heldBy: s.heldBy };
        e.snapshot.set(msg);
        e.live.set({ version: msg.version, seats });
        e.error.set(null);
        e.resyncing = false;
        if (!this.offline) e.connection.set('live');
        this.attempts = 0;
        return;
      }
      case 'delta': {
        const e = this.feeds.get(msg.showtimeId);
        if (!e || !e.snapshot()) return;
        const r = applyDelta(e.live(), msg);
        if (r.kind === 'applied') e.live.set(r.next!);
        else if (r.kind === 'gap' && !e.resyncing) {
          // Chỉ xin một lần tới khi snapshot về: server giới hạn tin nhắn và đóng socket nếu vượt.
          e.resyncing = true;
          this.subscribe(msg.showtimeId);
        }
        return;
      }
      case 'reconnect':
        this.setAll('reconnecting');
        return;
      case 'error': {
        // RATE_LIMITED: server đóng socket ngay sau đó.
        if (msg.code === 'RATE_LIMITED') return;
        const id = this.pending.shift();
        const e = id === undefined ? undefined : this.feeds.get(id);
        if (!e) return;
        e.error.set(msg.code);
        e.resyncing = false;
        // Server đã huỷ theo dõi suất này: sơ đồ đứng yên tới lần đồng bộ sau.
        if (e.snapshot()) e.connection.set('reconnecting');
        return;
      }
    }
  }

  private send(o: object) {
    if (this.ws?.readyState === OPEN) this.ws.send(JSON.stringify(o));
  }

  private subscribe(showtimeId: string) {
    if (this.ws?.readyState !== OPEN) return;
    this.ws.send(JSON.stringify({ type: 'subscribe', showtimeId }));
    this.pending.push(showtimeId);
  }

  private subscribeAll() {
    this.feeds.forEach((_, showtimeId) => this.subscribe(showtimeId));
  }

  private setAll(c: Connection) {
    this.feeds.forEach((e) => e.connection.set(c));
  }

  private stopTimers() {
    clearInterval(this.pingTimer);
    clearInterval(this.syncTimer);
    clearTimeout(this.pongTimer);
  }

  private shutdown() {
    this.stopTimers();
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.attempts = 0;
    this.pending = [];
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
