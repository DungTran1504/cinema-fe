import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SeatMapComponent } from './seat-map';
import { Connection, Room, SeatData, SeatMapMode, SeatStateMap, SeatStatus } from './model';
import { ROOMS } from './room';

@Component({
  imports: [SeatMapComponent],
  template: `
    <cb-seat-map
      [room]="room()"
      [state]="state()"
      [mode]="mode()"
      [connection]="connection()"
      [shake]="shake()"
      [selection]="selection()"
      (paint)="paints.push($event)"
      (toggle)="toggles.push($event)"
      (blocked)="blockeds.push($event)"
      (limit)="limits.push($event)"
      (selectMany)="selects.push($event)"
    />
  `,
})
class Host {
  room = signal(ROOMS.p1());
  state = signal<SeatStateMap>({});
  mode = signal<SeatMapMode>('customer');
  connection = signal<Connection>('live');
  shake = signal<{ id: string; key: unknown } | undefined>(undefined);
  selection = signal<Set<string> | undefined>(undefined);
  paints: { row: string; col: number; seatId?: string }[][] = [];
  toggles: { seat: SeatData; on: boolean }[] = [];
  blockeds: { seat: SeatData; reason: SeatStatus | 'offline' }[] = [];
  limits: (SeatData | undefined)[] = [];
  selects: SeatData[][] = [];
}

function pointer(f: { detectChanges(): void }, el: HTMLElement, type: string, id: number, x: number, y: number) {
  const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
  Object.defineProperty(e, 'pointerId', { value: id });
  vp.dispatchEvent(e);
  f.detectChanges();
}

/** Đặt A1–A4 thành ô 36px cách nhau 40px ở hàng trên, các ghế khác cỡ 0 ở gốc. */
function placeRowA(el: HTMLElement) {
  ['A1', 'A2', 'A3', 'A4'].forEach((id, i) => {
    const b = el.querySelector(`button[data-seat="${id}"]`) as HTMLElement;
    for (const [k, v] of Object.entries({ offsetLeft: 10 + 40 * i, offsetTop: 10, offsetWidth: 36, offsetHeight: 36 }))
      Object.defineProperty(b, k, { value: v, configurable: true });
  });
  observers.forEach((cb) => cb());
}

function dragOverRowA(f: { detectChanges(): void }, el: HTMLElement) {
  pointer(f, el, 'pointerdown', 1, 5, 5);
  pointer(f, el, 'pointermove', 1, 170, 30);
  pointer(f, el, 'pointerup', 1, 170, 30);
}

// jsdom không có ResizeObserver: giữ callback để test tự gọi khi giả số đo.
const observers: (() => void)[] = [];
class FakeResizeObserver {
  constructor(private cb: () => void) {}
  observe() {
    observers.push(this.cb);
  }
  disconnect() {
    const i = observers.indexOf(this.cb);
    if (i >= 0) observers.splice(i, 1);
  }
  unobserve() {
    this.disconnect();
  }
}
beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
});

function fakeSize(el: HTMLElement, vw: number, w: number, h: number) {
  const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
  const cv = el.querySelector('.cb-seatmap__canvas') as HTMLElement;
  Object.defineProperty(vp, 'clientWidth', { value: vw, configurable: true });
  Object.defineProperty(cv, 'offsetWidth', { value: w, configurable: true });
  Object.defineProperty(cv, 'offsetHeight', { value: h, configurable: true });
  observers.forEach((cb) => cb());
}

function render(init?: (h: Host) => void) {
  const f = TestBed.createComponent(Host);
  init?.(f.componentInstance);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const seat = (id: string) => el.querySelector(`button[data-seat="${id}"]`) as HTMLButtonElement;
  return { f, h: f.componentInstance, el, seat };
}

describe('SeatMapComponent', () => {
  afterEach(() => vi.useRealTimers());

  it('vẽ đủ ghế và nhãn hàng', () => {
    const { el } = render();
    expect(el.querySelectorAll('button.cb-seat').length).toBe(90 + 8);
    expect(el.querySelectorAll('.cb-seatmap__grid button.cb-seat').length).toBe(90);
    expect(el.querySelectorAll('.cb-seatmap__rowlabel').length).toBe(16);
    expect(el.querySelector('.cb-seatmap__screen-label')!.textContent).toBe('MÀN HÌNH');
    const map = el.querySelector('.cb-seatmap') as HTMLElement;
    expect(map.classList.contains('cb-seatmap--customer')).toBe(true);
    expect(map.style.getPropertyValue('--s')).toBe('var(--seat-md)');
    const grid = el.querySelector('.cb-seatmap__grid') as HTMLElement;
    expect(grid.getAttribute('role')).toBe('group');
    expect(grid.getAttribute('aria-label')).toBe('Sơ đồ ghế Phòng 1. Dùng phím mũi tên để di chuyển, Enter để chọn.');
    expect(grid.style.gridTemplateColumns).toBe('22px repeat(12, var(--s)) 22px');
    expect(el.querySelector('.cb-seatmap__live .cb-live--live')).not.toBeNull();
    expect(el.querySelector('.cb-legend')).not.toBeNull();
  });

  it('bấm ghế trống thì toggle on', () => {
    const { h, seat } = render();
    seat('A1').click();
    expect(h.toggles.length).toBe(1);
    expect(h.toggles[0].on).toBe(true);
    expect(h.toggles[0].seat.id).toBe('A1');
  });

  it('bấm ghế của mình thì nhả, kể cả mất kết nối', () => {
    const { h, seat } = render((x) => {
      x.state.set({ A1: 'mine' });
      x.connection.set('reconnecting');
    });
    seat('A1').click();
    expect(h.toggles).toEqual([expect.objectContaining({ on: false })]);
  });

  it('mất kết nối chặn ghế mới', () => {
    vi.useFakeTimers();
    const { f, h, el, seat } = render((x) => x.connection.set('reconnecting'));
    seat('A2').click();
    expect(h.toggles.length).toBe(0);
    expect(h.blockeds[0].reason).toBe('offline');
    expect(el.querySelector('.cb-live-banner')).not.toBeNull();
    expect(el.querySelector('.cb-seatmap')!.classList.contains('cb-seatmap--offline')).toBe(true);
    vi.advanceTimersByTime(30);
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap > .cb-sr')!.textContent).toBe('Đang kết nối lại, tạm thời chưa chọn được ghế mới');
  });

  it('giới hạn 8', () => {
    const mine = Object.fromEntries(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'].map((id) => [id, 'mine' as const]));
    const { h, seat } = render((x) => x.state.set(mine));
    seat('B1').click();
    expect(h.limits.length).toBe(1);
    expect(h.limits[0]!.id).toBe('B1');
    expect(h.toggles.length).toBe(0);
  });

  it('ghế đã bán', () => {
    vi.useFakeTimers();
    const { f, h, el, seat } = render((x) => x.state.set({ C3: 'sold' }));
    seat('C3').click();
    expect(h.blockeds[0].reason).toBe('sold');
    expect(h.toggles.length).toBe(0);
    vi.advanceTimersByTime(30);
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap > .cb-sr')!.textContent).toBe('Ghế C3 đã bán');
  });

  it('nhấp sáng khi người khác đổi', () => {
    vi.useFakeTimers();
    const { f, h, seat } = render();
    h.state.set({ A3: 'sold' });
    f.detectChanges();
    expect(seat('A3').classList.contains('cb-seat--flash')).toBe(true);
    expect(seat('A4').classList.contains('cb-seat--flash')).toBe(false);
    vi.advanceTimersByTime(320);
    f.detectChanges();
    expect(seat('A3').classList.contains('cb-seat--flash')).toBe(false);
    h.state.set({ A3: 'sold', A5: 'mine' });
    f.detectChanges();
    expect(seat('A5').classList.contains('cb-seat--flash')).toBe(false);
  });

  it('trình vẽ: ghế đổi dấu hỏng thì không nhấp sáng, vì chính người vẽ vừa bấm', () => {
    const { f, h, el, seat } = render((x) => x.mode.set('editor'));
    h.state.set({ A3: 'blocked' });
    f.detectChanges();
    expect(seat('A3').classList.contains('cb-seat--blocked')).toBe(true);
    expect(el.querySelectorAll('.cb-seat--flash')).toHaveLength(0);
  });

  it('rung khi 409', () => {
    vi.useFakeTimers();
    const { f, h, seat } = render();
    h.shake.set({ id: 'A4', key: 1 });
    f.detectChanges();
    expect(seat('A4').classList.contains('cb-seat--shake')).toBe(true);
    vi.advanceTimersByTime(380);
    f.detectChanges();
    expect(seat('A4').classList.contains('cb-seat--shake')).toBe(false);
  });

  it('một ghế nhận Tab', () => {
    const { f, h, el, seat } = render();
    const tabbable = () => el.querySelectorAll('.cb-seatmap__grid button[tabindex="0"]');
    expect(tabbable().length).toBe(1);
    expect(tabbable()[0].getAttribute('data-seat')).toBe('A1');
    seat('A1').focus();
    h.state.set({ A1: 'sold' });
    f.detectChanges();
    expect(tabbable().length).toBe(1);
  });

  it('mũi tên di chuyển focus', () => {
    const { f, el, seat } = render();
    seat('A1').focus();
    seat('A1').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    f.detectChanges();
    expect(document.activeElement).toBe(seat('A2'));
    expect(el.querySelectorAll('.cb-seatmap__grid button[tabindex="0"]')[0].getAttribute('data-seat')).toBe('A2');
  });

  it('thu ngân dùng ô lớn', () => {
    const { el } = render((x) => x.mode.set('cashier'));
    const map = el.querySelector('.cb-seatmap') as HTMLElement;
    expect(map.style.getPropertyValue('--s')).toBe('var(--seat-lg)');
    expect(el.querySelector('.cb-seatmap__grid button.cb-seat--lg')).not.toBeNull();
  });

  it('cụm nút phóng ẩn khi vừa khung', () => {
    const { el } = render();
    expect(observers.length).toBeGreaterThan(0);
    expect(el.querySelector('.cb-seatmap__controls')).toBeNull();
    expect(el.querySelector('.cb-seatmap__minimap')).toBeNull();
  });

  it('phóng to rồi vừa màn hình', () => {
    const { f, el } = render();
    fakeSize(el, 390, 600, 400);
    f.detectChanges();
    const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
    const cv = el.querySelector('.cb-seatmap__canvas') as HTMLElement;
    expect(vp.style.height).toBe('320px');
    expect(cv.style.transform).toContain('scale(0.49)');
    const ctl = (name: string) => el.querySelector(`.cb-seatmap__ctl[aria-label="${name}"]`) as HTMLButtonElement;
    expect(ctl('Phóng to').disabled).toBe(false);
    expect(ctl('Thu nhỏ').disabled).toBe(true);
    expect(ctl('Vừa màn hình').disabled).toBe(true);

    ctl('Phóng to').click();
    f.detectChanges();
    expect(cv.style.transform).toContain('scale(0.735)');
    expect(el.querySelector('.cb-seatmap__minimap svg')).not.toBeNull();
    expect(vp.classList.contains('cb-seatmap__viewport--pan')).toBe(true);

    ctl('Vừa màn hình').click();
    f.detectChanges();
    expect(cv.style.transform).toContain('scale(0.49)');
    expect(el.querySelector('.cb-seatmap__minimap')).toBeNull();
  });

  it('trình vẽ không có cụm nút phóng', () => {
    const { f, el } = render((x) => x.mode.set('editor'));
    fakeSize(el, 390, 600, 400);
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap__controls')).toBeNull();
    expect(el.querySelector('.cb-legend')).toBeNull();
    expect(el.querySelector('.cb-seatmap__live')).toBeNull();
  });

  it('trình vẽ có ô trống', () => {
    const { h, el, seat } = render((x) => {
      x.room.set(ROOMS.p3());
      x.mode.set('editor');
    });
    expect(el.querySelectorAll('button.cb-cell-empty').length).toBe(24);
    const cell = el.querySelector('button.cb-cell-empty[aria-label="Ô trống hàng A, cột 5"]') as HTMLButtonElement;
    expect(cell.getAttribute('tabindex')).toBe('-1');
    cell.click();
    expect(h.paints).toEqual([[{ row: 'A', col: 4 }]]);
    seat('A1').click();
    expect(h.paints[1]).toEqual([{ row: 'A', col: 0, seatId: 'A1' }]);
    expect(h.toggles.length).toBe(0);
  });

  it('khách không có ô trống', () => {
    const { el } = render((x) => x.room.set(ROOMS.p3()));
    expect(el.querySelector('button.cb-cell-empty')).toBeNull();
  });

  it('selection tô viền', () => {
    const { el, seat } = render((x) => {
      x.room.set(ROOMS.p3());
      x.mode.set('editor');
      x.selection.set(new Set(['A1', 'cell:A:4']));
    });
    expect(seat('A1').classList.contains('cb-seat--sel')).toBe(true);
    expect(seat('A2').classList.contains('cb-seat--sel')).toBe(false);
    const cell = el.querySelector('button.cb-cell-empty[aria-label="Ô trống hàng A, cột 5"]')!;
    expect(cell.classList.contains('cb-cell-empty--sel')).toBe(true);
    expect(el.querySelector('button.cb-cell-empty[aria-label="Ô trống hàng B, cột 5"]')!.classList.contains('cb-cell-empty--sel')).toBe(false);
  });

  it('cuộn do focus đổi thành kéo khung nhìn', () => {
    const { f, el } = render();
    fakeSize(el, 390, 600, 400);
    f.detectChanges();
    (el.querySelector('.cb-seatmap__ctl[aria-label="Phóng to"]') as HTMLButtonElement).click();
    f.detectChanges();
    const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
    const cv = el.querySelector('.cb-seatmap__canvas') as HTMLElement;
    expect(cv.style.transform).toBe('translate(-25.5px, 13px) scale(0.735)');
    let sl = 20;
    let st = 10;
    Object.defineProperty(vp, 'scrollLeft', { get: () => sl, set: (v) => (sl = v), configurable: true });
    Object.defineProperty(vp, 'scrollTop', { get: () => st, set: (v) => (st = v), configurable: true });
    vp.dispatchEvent(new Event('scroll'));
    f.detectChanges();
    expect(sl).toBe(0);
    expect(st).toBe(0);
    expect(cv.style.transform).toBe('translate(-45.5px, 13px) scale(0.735)');
  });

  it('phím mũi tên focus không cuộn khung', () => {
    const { seat } = render();
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    seat('A1').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(spy).toHaveBeenLastCalledWith({ preventScroll: true });
    spy.mockRestore();
  });

  it('chụm hai ngón xoá vùng kéo đang vẽ', () => {
    const selected: unknown[] = [];
    const { f, el } = render((x) => x.mode.set('cashier'));
    const map = f.debugElement.query((d) => d.name === 'cb-seat-map').componentInstance as SeatMapComponent;
    map.selectMany.subscribe((s) => selected.push(s));
    const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
    const ptr = (type: string, id: number, x: number, y: number) => {
      const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
      Object.defineProperty(e, 'pointerId', { value: id });
      vp.dispatchEvent(e);
      f.detectChanges();
    };
    ptr('pointerdown', 1, 10, 10);
    ptr('pointermove', 1, 80, 60);
    expect(el.querySelector('.cb-seatmap__band')).not.toBeNull();
    ptr('pointerdown', 2, 200, 200);
    expect(el.querySelector('.cb-seatmap__band')).toBeNull();
    ptr('pointerup', 1, 80, 60);
    ptr('pointerup', 2, 200, 200);
    expect(selected).toEqual([]);
  });

  it('click bàn phím sau khi kéo không bị nuốt, click chuột kèm cú kéo thì bị bỏ', () => {
    const { f, h, el, seat } = render();
    pointer(f, el, 'pointerdown', 1, 10, 10);
    pointer(f, el, 'pointermove', 1, 40, 40);
    pointer(f, el, 'pointerup', 1, 40, 40);
    seat('A1').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(h.toggles.length).toBe(0);
    pointer(f, el, 'pointerdown', 1, 10, 10);
    pointer(f, el, 'pointermove', 1, 40, 40);
    pointer(f, el, 'pointerup', 1, 40, 40);
    seat('A1').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(h.toggles.length).toBe(1);
  });

  it('đổi cỡ khung khi đang phóng thì kẹp lại mức phóng', () => {
    const { f, el } = render();
    fakeSize(el, 390, 600, 400);
    f.detectChanges();
    (el.querySelector('.cb-seatmap__ctl[aria-label="Phóng to"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap__minimap')).not.toBeNull();
    fakeSize(el, 1440, 600, 400);
    f.detectChanges();
    const cv = el.querySelector('.cb-seatmap__canvas') as HTMLElement;
    expect(cv.style.transform).toBe('translate(420px, 0px) scale(1)');
    expect(el.querySelector('.cb-seatmap__minimap')).toBeNull();
    expect(el.querySelector('.cb-seatmap__controls')).toBeNull();
  });

  it('thu ngân kéo vùng chỉ lấy ghế trống', () => {
    const { f, h, el } = render((x) => {
      x.mode.set('cashier');
      x.state.set({ A2: 'sold' });
    });
    placeRowA(el);
    dragOverRowA(f, el);
    expect(h.selects.map((g) => g.map((s) => s.id))).toEqual([['A1', 'A3', 'A4']]);
    expect(h.limits.length).toBe(0);
  });

  it('thu ngân kéo vùng quá giới hạn chỉ lấy phần còn được chọn', () => {
    vi.useFakeTimers();
    const mine = Object.fromEntries(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'].map((id) => [id, 'mine' as const]));
    const { f, h, el } = render((x) => {
      x.mode.set('cashier');
      x.state.set(mine);
    });
    placeRowA(el);
    dragOverRowA(f, el);
    expect(h.selects.map((g) => g.map((s) => s.id))).toEqual([['A1']]);
    expect(h.limits).toEqual([undefined]);
    vi.advanceTimersByTime(30);
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap > .cb-sr')!.textContent).toBe('Bạn chỉ chọn được tối đa 8 ghế mỗi lượt');
  });

  it('thu ngân kéo vùng khi mất kết nối thì không chọn', () => {
    vi.useFakeTimers();
    const { f, h, el } = render((x) => {
      x.mode.set('cashier');
      x.connection.set('reconnecting');
    });
    placeRowA(el);
    dragOverRowA(f, el);
    expect(h.selects).toEqual([]);
    expect(h.limits).toEqual([]);
    vi.advanceTimersByTime(30);
    f.detectChanges();
    expect(el.querySelector('.cb-seatmap > .cb-sr')!.textContent).toBe('Đang kết nối lại, tạm thời chưa chọn được ghế mới');
  });

  it('khách chưa phóng thì vuốt dọc cuộn được trang', () => {
    const { f, el } = render();
    const vp = el.querySelector('.cb-seatmap__viewport') as HTMLElement;
    expect(vp.style.touchAction).toBe('pan-y');
    fakeSize(el, 390, 600, 400);
    f.detectChanges();
    expect(vp.style.touchAction).toBe('pan-y');
    (el.querySelector('.cb-seatmap__ctl[aria-label="Phóng to"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(vp.style.touchAction).toBe('');
  });

  it('thu ngân giữ touch-action của CSS để kéo vùng', () => {
    const { el } = render((x) => x.mode.set('cashier'));
    expect((el.querySelector('.cb-seatmap__viewport') as HTMLElement).style.touchAction).toBe('');
  });
});

function emptyRoom(rows: number, cols: number): Room {
  return { name: 'P', cols, rows: [...'ABCDEFGH'].slice(0, rows).map((label) => ({ label, cells: [] })) };
}

/** Đặt ghế tại hàng, cột; `id` để thử trường hợp đánh số lại. */
function put(room: Room, row: string, col: number, span: 1 | 2 = 1, id = `${row}:${col}`): Room {
  const seat: SeatData = { id, label: id, row, number: col + 1, type: span === 2 ? 'couple' : 'standard', status: 'available', col, span };
  return { ...room, rows: room.rows.map((r) => (r.label === row ? { ...r, cells: [...r.cells, seat].sort((a, b) => a.col - b.col) } : r)) };
}

describe('trình vẽ bằng bàn phím', () => {
  function editor(room: Room, mode: SeatMapMode = 'editor') {
    const t = render((x) => {
      x.room.set(room);
      x.mode.set(mode);
    });
    const { f, h, el } = t;
    const cell = (key: string) => el.querySelector<HTMLButtonElement>(`button[data-cell="${key}"]`)!;
    const stops = () =>
      [...el.querySelectorAll('.cb-seatmap__grid button[tabindex="0"]')].map((b) => b.getAttribute('data-seat') ?? 'cell:' + b.getAttribute('data-cell'));
    /** Như trình duyệt: Enter, Space trên button thành click nếu keydown không bị chặn. */
    const press = (key: string, repeat = false) => {
      const at = document.activeElement as HTMLElement;
      const go = at.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
      if (go && (key === 'Enter' || key === ' ')) at.click();
      f.detectChanges();
      return go;
    };
    const redraw = (r: Room) => {
      h.room.set(r);
      f.detectChanges();
    };
    return { ...t, cell, stops, press, redraw };
  }

  it('phòng toàn ô trống vẫn vào được bằng Tab', () => {
    const { stops } = editor(emptyRoom(3, 5));
    expect(stops()).toEqual(['cell:A:0']);
  });

  it('một điểm dừng Tab', () => {
    const { cell, seat, stops, press, h } = editor(put(emptyRoom(2, 5), 'B', 1, 2));
    cell('A:0').focus();
    expect(press('ArrowRight')).toBe(false);
    expect(document.activeElement).toBe(cell('A:1'));
    expect(stops()).toEqual(['cell:A:1']);
    press('ArrowDown');
    expect(document.activeElement).toBe(seat('B:1'));
    expect(stops()).toEqual(['B:1']);
    press('ArrowRight');
    expect(document.activeElement).toBe(cell('B:3'));
    press('End');
    press('ArrowRight');
    expect(document.activeElement).toBe(cell('B:4'));
    expect(stops()).toEqual(['cell:B:4']);
    expect(h.paints).toEqual([]);
  });

  it('Enter trên ô trống phát paint, xóa rồi thì focus ở lại ô đó', () => {
    const blank = emptyRoom(3, 5);
    const { h, cell, seat, stops, press, redraw } = editor(blank);
    cell('B:2').focus();
    press('Enter');
    expect(h.paints).toEqual([[{ row: 'B', col: 2 }]]);
    redraw(put(blank, 'B', 2));
    expect(cell('B:2')).toBeNull();
    expect(document.activeElement).toBe(seat('B:2'));
    expect(stops()).toEqual(['B:2']);
    press(' ');
    expect(h.paints[1]).toEqual([{ row: 'B', col: 2, seatId: 'B:2' }]);
    redraw(blank);
    expect(document.activeElement).toBe(cell('B:2'));
    expect(stops()).toEqual(['cell:B:2']);
  });

  it('giữ phím Enter thì chỉ tô một lần', () => {
    const { h, cell, press } = editor(emptyRoom(1, 3));
    cell('A:0').focus();
    press('Enter');
    press('Enter', true);
    press('Enter', true);
    expect(h.paints).toHaveLength(1);
    expect(press('Tab', true)).toBe(true);
    press('ArrowRight');
    press('ArrowRight', true);
    expect(document.activeElement).toBe(cell('A:2'));
    press('Enter');
    expect(h.paints).toHaveLength(2);
  });

  it('đánh số lại đổi id ghế thì vẫn đứng ở ô cũ', () => {
    const blank = emptyRoom(1, 4);
    const { seat, stops, redraw } = editor(put(put(blank, 'A', 1, 1, 'A1'), 'A', 2, 1, 'A2'));
    seat('A2').focus();
    redraw(put(put(put(blank, 'A', 0, 1, 'A1'), 'A', 1, 1, 'A2'), 'A', 2, 1, 'A3'));
    expect(document.activeElement).toBe(seat('A3'));
    expect(stops()).toEqual(['A3']);
  });

  it('đứng ở ô bên phải rồi thành ghế đôi thì focus về đầu ghế', () => {
    const blank = emptyRoom(1, 4);
    const { cell, seat, stops, redraw } = editor(blank);
    cell('A:2').focus();
    redraw(put(blank, 'A', 1, 2));
    expect(document.activeElement).toBe(seat('A:1'));
    expect(stops()).toEqual(['A:1']);
  });

  it('bớt hàng, bớt cột thì focus về ô gần nhất còn lại', () => {
    const { cell, stops, redraw } = editor(emptyRoom(4, 6));
    cell('D:5').focus();
    redraw(emptyRoom(2, 3));
    expect(document.activeElement).toBe(cell('B:2'));
    expect(stops()).toEqual(['cell:B:2']);
  });

  it('room đổi lúc focus ở ngoài thì không cướp focus', () => {
    const blank = emptyRoom(2, 4);
    const { cell, seat, stops, redraw } = editor(blank);
    const outside = document.body.appendChild(document.createElement('button'));
    try {
      cell('B:1').focus();
      outside.focus();
      redraw(put(blank, 'B', 1));
      expect(document.activeElement).toBe(outside);
      expect(seat('B:1')).not.toBeNull();
      expect(stops()).toEqual(['B:1']);
    } finally {
      outside.remove();
    }
  });

  it('bấm chuột vào ô thì điểm dừng Tab chuyển tới ô đó', () => {
    // Safari không focus button khi bấm, nên không dựa vào sự kiện focus.
    const { f, cell, seat, stops } = editor(put(emptyRoom(2, 4), 'A', 3));
    cell('B:2').click();
    f.detectChanges();
    expect(stops()).toEqual(['cell:B:2']);
    seat('A:3').click();
    f.detectChanges();
    expect(stops()).toEqual(['A:3']);
  });

  it('khách và quầy: mũi tên vẫn bỏ qua lối đi, room đổi không tự focus lại', () => {
    for (const mode of ['customer', 'cashier'] as const) {
      const room = put(put(emptyRoom(1, 5), 'A', 0), 'A', 3);
      const { seat, stops, press, redraw, f } = editor(room, mode);
      seat('A:0').focus();
      press('ArrowRight');
      expect(document.activeElement).toBe(seat('A:3'));
      expect(stops()).toEqual(['A:3']);
      redraw(put(emptyRoom(1, 5), 'A', 0));
      expect(document.activeElement).toBe(document.body);
      expect(stops()).toEqual(['A:0']);
      f.destroy();
    }
  });
});
