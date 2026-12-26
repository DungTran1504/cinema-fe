import { PriceType, RoomLayout } from '@cinema/api-client';
import { PaintCell, Room, ROOMS, SeatType, toSeatType } from '@cinema/seat-map';

export type Tool = 'select' | 'standard' | 'vip' | 'couple' | 'aisle' | 'blocked';
export type Direction = 'ltr' | 'rtl';
/** 'tail' là ô thứ hai của ghế đôi. */
export type Cell = { type: SeatType | 'tail'; broken: boolean } | null;
export interface Sketch {
  labels: string[];
  cells: Cell[][];
}

export const MAX_ROWS = 26;
export const MAX_COLS = 40;
const UNDO_STEPS = 100;
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const PRICE_TYPES: Record<SeatType, PriceType> = { standard: 'NORMAL', vip: 'VIP', couple: 'COUPLE' };

interface Seat {
  row: number;
  col: number;
  span: 1 | 2;
  type: SeatType;
  broken: boolean;
}

function build(labels: string[], cols: number, seats: (Omit<Seat, 'span'> & { span: number })[]): Sketch {
  const cells = labels.map(() => Array<Cell>(cols).fill(null));
  for (const { row, col, type, broken } of seats) cells[row][col] = { type, broken };
  // Ô thứ hai đặt sau cùng: chỗ đã có ghế khác hoặc ngoài lưới thì ghế đôi thiếu ô, để problems báo.
  for (const { row, col, span, broken } of seats) if (span === 2 && col + 1 < cols) cells[row][col + 1] ??= { type: 'tail', broken };
  return { labels, cells };
}

/** Ghế của từng hàng, đã đánh số; thứ tự hàng rồi cột, như server trả. */
function seatRows(s: Sketch, dir: Direction): (Seat & { number: number; label: string })[][] {
  return s.cells.map((cells, row) => {
    const seats = cells.flatMap((x, col): Seat[] =>
      x && x.type !== 'tail' ? [{ row, col, span: cells[col + 1]?.type === 'tail' ? 2 : 1, type: x.type, broken: x.broken }] : [],
    );
    return seats.map((x, i) => {
      const number = dir === 'ltr' ? i + 1 : seats.length - i;
      return { ...x, number, label: s.labels[row] + number };
    });
  });
}

const seatId = (x: { row: number; col: number }) => `${x.row}:${x.col}`;
const isLone = (x: Seat) => x.type === 'couple' && x.span === 1;

/** `custom`: nhãn ghế đang có không khớp chiều đánh số nào. */
export function fromLayout(l: RoomLayout): { sketch: Sketch; dir: Direction; custom: boolean } {
  const sketch = build(l.rowLabels, l.cols, l.seats.map((x) => ({ ...x, type: toSeatType(x.type) })));
  const dir = (['ltr', 'rtl'] as const).find((d) => {
    const labels = new Map(seatRows(sketch, d).flat().map((x) => [seatId(x), x.label]));
    return l.seats.every((x) => labels.get(seatId(x)) === x.label);
  });
  return { sketch, dir: dir ?? 'ltr', custom: !dir };
}

export function toLayout(s: Sketch, dir: Direction): RoomLayout {
  const seats = seatRows(s, dir)
    .flat()
    .map(({ row, col, span, type, label, broken }) => ({ row, col, span, type: PRICE_TYPES[type], label, broken }));
  return { rows: s.cells.length, cols: s.cells[0]?.length ?? 0, rowLabels: s.labels, seats };
}

/** Phòng cho cb-seat-map; id theo vị trí nên không đổi khi đánh số lại. */
export function toRoom(name: string, s: Sketch, dir: Direction): Room {
  const rows = seatRows(s, dir).map((seats, r) => ({
    label: s.labels[r],
    cells: seats.map((x) => ({
      id: seatId(x),
      label: x.label,
      row: s.labels[r],
      number: x.number,
      type: x.type,
      status: x.broken ? ('blocked' as const) : ('available' as const),
      col: x.col,
      span: x.span,
    })),
  }));
  return { name, cols: s.cells[0]?.length ?? 0, rows };
}

/** Các cột phải tô của từng hàng, trái sang phải; chạm nửa nào của ghế đôi cũng là chạm cả ghế. */
function areaOf(s: Sketch, at: PaintCell[]): Map<number, number[]> {
  const area = new Map<number, Set<number>>();
  for (const { row, col } of at) {
    const r = s.labels.indexOf(row);
    const cells = s.cells[r];
    if (!cells || !(col in cells)) continue;
    const cols = area.get(r) ?? new Set();
    area.set(r, cols);
    const head = cells[col]?.type === 'tail' ? col - 1 : col;
    cols.add(head);
    if (cells[head + 1]?.type === 'tail') cols.add(head + 1);
  }
  return new Map([...area].map(([r, cols]) => [r, [...cols].sort((a, b) => a - b)]));
}

const asStandard = (x: Cell): Cell => x && { type: 'standard', broken: x.broken };
const sameCell = (a: Cell, b: Cell) => a?.type === b?.type && a?.broken === b?.broken;

/** Ghép từng cặp vào `row`. Dấu hỏng ở lại với ghế: một trong hai ô đang hỏng thì ghế đôi hỏng. */
function pairUp(row: Cell[], cols: number[]) {
  let free = 0;
  for (const c of cols) {
    if (c < free || c + 1 >= row.length) continue;
    // Ô bên phải là nửa đầu của ghế đôi khác: nửa còn lại thành ghế thường.
    if (row[c + 1]?.type === 'couple' && row[c + 2]?.type === 'tail') row[c + 2] = asStandard(row[c + 2]);
    const broken = !!row[c]?.broken || !!row[c + 1]?.broken;
    row[c] = { type: 'couple', broken };
    row[c + 1] = { type: 'tail', broken };
    free = c + 2;
  }
}

export function paint(s: Sketch, tool: Tool, at: PaintCell[]): Sketch {
  if (tool === 'select') return s;
  const area = areaOf(s, at);
  // Xét cả vùng: còn ghế chưa hỏng thì hỏng hết, hỏng hết rồi thì bỏ hỏng.
  const broken = [...area].some(([r, cols]) => cols.some((c) => s.cells[r][c]?.broken === false));
  let changed = false;
  const cells = s.cells.map((old, r) => {
    const cols = area.get(r);
    if (!cols) return old;
    const row = [...old];
    if (tool === 'couple') pairUp(row, cols);
    else
      for (const c of cols) {
        const x = row[c];
        if (tool === 'aisle') row[c] = null;
        else if (tool === 'blocked') row[c] = x && { ...x, broken };
        else row[c] = { type: tool, broken: !!x?.broken };
      }
    if (row.every((x, c) => sameCell(x, old[c]))) return old;
    changed = true;
    return row;
  });
  return changed ? { ...s, cells } : s;
}

/** Phòng toàn ghế thường. */
export function filled(rows: number, cols: number): Sketch {
  const labels = LETTERS.slice(0, rows);
  return { labels, cells: labels.map(() => Array.from({ length: cols }, () => ({ type: 'standard', broken: false }))) };
}

export function template(id: 'small' | 'medium' | 'large'): Sketch {
  const room = ROOMS[({ small: 'p1', medium: 'p3', large: 'p5' } as const)[id]]();
  const seats = room.rows.flatMap(({ cells }, row) => cells.map((x) => ({ ...x, row, broken: false })));
  return build(room.rows.map((r) => r.label), room.cols, seats);
}

/** Chữ cái chưa dùng, kế tiếp nhãn của hàng cuối; qua Z thì quay lại từ A. */
function nextLabel(labels: string[]): string {
  const i = LETTERS.indexOf(labels.at(-1) ?? '') + 1;
  return [...LETTERS.slice(i), ...LETTERS.slice(0, i)].find((x) => !labels.includes(x))!;
}

/** Thêm bớt ở mép phải và mép dưới. Phòng cũ quá MAX_ROWS hàng thì giữ, chỉ không cho thêm. */
export function resize(s: Sketch, rows: number, cols: number): Sketch {
  const width = Math.min(cols, MAX_COLS);
  const labels = s.labels.slice(0, rows);
  while (labels.length < Math.min(rows, MAX_ROWS)) labels.push(nextLabel(labels));
  if (labels.length === s.labels.length && width === s.cells[0]?.length) return s;
  const cells = labels.map((_, r) => {
    const old = s.cells[r] ?? [];
    const row = Array.from({ length: width }, (_, c) => old[c] ?? null);
    if (old[width]?.type === 'tail') row[width - 1] = asStandard(row[width - 1]);
    return row;
  });
  return { labels, cells };
}

/** Số ghế không còn nguyên vẹn sau khi đổi kích thước. */
export function seatsLost(s: Sketch, rows: number, cols: number): number {
  return seatRows(s, 'ltr').flat().filter((x) => x.row >= rows || x.col + x.span > cols).length;
}

export function stats(s: Sketch): { standard: number; vip: number; couple: number; broken: number; sellable: number } {
  const seats = seatRows(s, 'ltr').flat();
  const whole = seats.filter((x) => !isLone(x));
  const count = (type: SeatType) => whole.filter((x) => x.type === type).length;
  return {
    standard: count('standard'),
    vip: count('vip'),
    couple: count('couple'),
    broken: seats.filter((x) => x.broken).length,
    sellable: whole.filter((x) => !x.broken).length,
  };
}

/** `dir` để tên ghế trong câu báo khớp số đang hiện trên sơ đồ; `ids` là id ghế của toRoom. */
export function problems(s: Sketch, dir: Direction = 'ltr'): { text: string; ids: string[] }[] {
  const seats = seatRows(s, dir).flat();
  if (!seats.length) return [{ text: 'Phòng chưa có ghế nào.', ids: [] }];
  return seats.filter(isLone).map((x) => ({
    text: `Hàng ${s.labels[x.row]}, ghế ${x.label}: ghế đôi chỉ có 1 ô. Vẽ thêm ô liền bên cạnh hoặc đổi thành ghế thường.`,
    ids: [seatId(x)],
  }));
}

/** Lịch sử hoàn tác, bất biến; giữ 100 bước gần nhất. */
export class History<T> {
  constructor(
    readonly value: T,
    private readonly past: readonly T[] = [],
    private readonly future: readonly T[] = [],
  ) {}

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Cùng giá trị (cùng tham chiếu) thì không thêm bước. */
  push(v: T): History<T> {
    return v === this.value ? this : new History(v, [...this.past, this.value].slice(-UNDO_STEPS));
  }

  undo(): History<T> {
    return this.canUndo ? new History(this.past.at(-1)!, this.past.slice(0, -1), [this.value, ...this.future]) : this;
  }

  redo(): History<T> {
    return this.canRedo ? new History(this.future[0], [...this.past, this.value], this.future.slice(1)) : this;
  }
}

/** Số ô khác nhau của hai sơ đồ cùng kích thước. */
export function changedCells(a: Sketch, b: Sketch): number {
  const after = b.cells.flat();
  return a.cells.flat().filter((x, i) => !sameCell(x, after[i])).length;
}
