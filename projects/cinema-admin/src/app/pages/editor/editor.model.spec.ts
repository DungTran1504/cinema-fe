import { RoomLayout } from '@cinema/api-client';
import { PaintCell, seatAt } from '@cinema/seat-map';
import { Cell, changedCells, Direction, filled, fromLayout, History, paint, problems, resize, seatsLost, Sketch, stats, template, toLayout, Tool, toRoom } from './editor.model';
import { LAYOUTS } from './editor.fixture';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Khóa sâu: hàm nào sửa tham số thì ném lỗi ngay. */
function freeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    Object.values(x).forEach(freeze);
  }
  return x;
}

/** S thường, V VIP, D- ghế đôi, dấu chấm là ô trống; chữ thường (và =) là ghế hỏng. */
const CELLS: Record<string, Cell> = {
  '.': null,
  S: { type: 'standard', broken: false },
  s: { type: 'standard', broken: true },
  V: { type: 'vip', broken: false },
  v: { type: 'vip', broken: true },
  D: { type: 'couple', broken: false },
  d: { type: 'couple', broken: true },
  '-': { type: 'tail', broken: false },
  '=': { type: 'tail', broken: true },
};
const charOf = (x: Cell) => Object.entries(CELLS).find(([, y]) => x?.type === y?.type && x?.broken === y?.broken)?.[0] ?? '?';
const draw = (s: Sketch) => s.cells.map((r) => r.map(charOf).join(''));
const sk = (...rows: string[]): Sketch => freeze({ labels: [...LETTERS.slice(0, rows.length)], cells: rows.map((r) => [...r].map((c) => CELLS[c] && { ...CELLS[c] })) });

/** Các ô của một hàng, ghi gọn: on('A', 0, 1). */
const on = (row: string, ...cols: number[]): PaintCell[] => cols.map((col) => ({ row, col }));
const painted = (tool: Tool, row: string, ...cols: number[]) => draw(paint(sk(row), tool, on('A', ...cols)))[0];

/** Vùng kéo chuột như cb-seat-map phát: ghế đôi chạm một nửa vẫn phát ô đầu, đúng một lần. */
function drag(s: Sketch, r0: number, r1: number, c0: number, c1: number): PaintCell[] {
  const hit = new Map<string, PaintCell>();
  for (const { label, cells } of toRoom('', s, 'ltr').rows.slice(r0, r1 + 1))
    for (let c = c0; c <= c1; c++) {
      const seat = seatAt(cells, c);
      const col = seat?.col ?? c;
      hit.set(`${label}:${col}`, { row: label, col, ...(seat ? { seatId: seat.id } : {}) });
    }
  return [...hit.values()];
}

/** Chép từ RoomLayoutValidator của core-api. */
function serverErrors(l: RoomLayout): string[] {
  const errors: string[] = [];
  if (l.rows < 1 || l.rows > 30) errors.push('Số hàng phải từ 1 đến 30');
  if (l.cols < 1 || l.cols > 40) errors.push('Số cột phải từ 1 đến 40');
  if (l.rowLabels.length !== l.rows) errors.push('Số nhãn hàng phải bằng số hàng');
  if (!l.seats.length) return [...errors, 'Phòng phải có ít nhất một ghế'];
  if (errors.length) return errors;
  const used = new Set<string>();
  const labels = new Set<string>();
  for (const x of l.seats) {
    if (x.span !== (x.type === 'COUPLE' ? 2 : 1)) errors.push(`Ghế ${x.label}: loại ${x.type} sai số ô`);
    else if (x.row < 0 || x.row >= l.rows || x.col < 0 || x.col + x.span > l.cols) errors.push(`Ghế ${x.label} nằm ngoài lưới`);
    else {
      for (let c = x.col; c < x.col + x.span; c++) {
        if (used.has(`${x.row}:${c}`)) errors.push(`Ghế ${x.label} chồng lên ghế khác`);
        used.add(`${x.row}:${c}`);
      }
      if (!x.label.trim()) errors.push('Có ghế chưa đặt nhãn');
      else if (labels.has(x.label)) errors.push(`Nhãn ghế ${x.label} bị trùng`);
      labels.add(x.label);
    }
  }
  return errors;
}

/** Đánh số lại từng hàng từ phải sang. */
function rtl(l: RoomLayout): RoomLayout {
  const inRow = (row: number) => l.seats.filter((x) => x.row === row);
  return { ...l, seats: l.seats.map((x) => ({ ...x, label: inRow(x.row).at(-1 - inRow(x.row).indexOf(x))!.label })) };
}

describe('editor.model', () => {
  describe('đọc và ghi sơ đồ', () => {
    for (const [name, layout] of Object.entries(LAYOUTS)) {
      it(`${name}: đọc rồi ghi lại không đổi, cả hai chiều đánh số`, () => {
        for (const [dir, l] of [['ltr', layout], ['rtl', rtl(layout)]] as [Direction, RoomLayout][]) {
          freeze(l);
          const read = fromLayout(l);
          expect([read.dir, read.custom]).toEqual([dir, false]);
          expect(toLayout(freeze(read.sketch), dir)).toEqual(l);
        }
      });
    }

    it('đọc đủ loại ghế, ô thứ hai của ghế đôi, ghế hỏng, lối đi', () => {
      const rows = draw(fromLayout(LAYOUTS.p3).sketch);
      expect(rows[1]).toBe('sSSS.SSSSSSSSSS.SSSS');
      expect(rows[4]).toBe('SSSS.VVVVVVVVVV.SSSS');
      expect(rows[11]).toBe('D-D-.D-D-D-D-D-.D-D-');
    });

    it('đánh số: từ 1, bỏ qua ô trống, ghế đôi tính một số, ghế hỏng vẫn có số', () => {
      const s = sk('S.sD-V');
      const labels = (dir: Direction) => toLayout(s, dir).seats.map((x) => [x.col, x.span, x.type, x.label, x.broken]);
      expect(labels('ltr')).toEqual([[0, 1, 'NORMAL', 'A1', false], [2, 1, 'NORMAL', 'A2', true], [3, 2, 'COUPLE', 'A3', false], [5, 1, 'VIP', 'A4', false]]);
      expect(labels('rtl').map((x) => x[3])).toEqual(['A4', 'A3', 'A2', 'A1']);
    });

    it('đánh số riêng', () => {
      const [first, ...rest] = LAYOUTS.p1.seats;
      const read = fromLayout({ ...LAYOUTS.p1, seats: [{ ...first, label: 'A01' }, ...rest] });
      expect([read.dir, read.custom]).toEqual(['ltr', true]);
      expect(toLayout(read.sketch, read.dir)).toEqual(LAYOUTS.p1);
      // Mỗi hàng một chiều cũng là đánh số riêng.
      const mixed = { ...LAYOUTS.p1, seats: [...LAYOUTS.p1.seats.filter((x) => x.row < 4), ...rtl(LAYOUTS.p1).seats.filter((x) => x.row >= 4)] };
      expect(fromLayout(mixed)).toMatchObject({ dir: 'ltr', custom: true });
    });

    it('hàng trống giữ nguyên', () => {
      const seats = LAYOUTS.p1.seats.filter((x) => x.row !== 3);
      const l = { ...LAYOUTS.p1, seats };
      const { sketch, custom } = fromLayout(l);
      expect(custom).toBe(false);
      expect(sketch.labels).toEqual([...'ABCDEFGH']);
      expect(draw(sketch)[3]).toBe('............');
      expect(toLayout(sketch, 'ltr')).toEqual(l);
    });

    it('ghế đôi thiếu ô ở dữ liệu cũ: đọc được, ghi lại y nguyên', () => {
      const couple = { row: 0, span: 1, type: 'COUPLE' as const, broken: false };
      const l: RoomLayout = { rows: 1, cols: 4, rowLabels: ['A'], seats: [{ ...couple, col: 0, label: 'A1' }, { ...couple, col: 3, label: 'A2' }] };
      const { sketch } = fromLayout(l);
      expect(draw(sketch)).toEqual(['D..D']);
      expect(toLayout(sketch, 'ltr')).toEqual(l);
      // Ô thứ hai đã có ghế khác, hoặc nằm ngoài lưới.
      const over = fromLayout({ ...l, seats: [{ ...couple, span: 2, col: 0, label: 'A1' }, { ...couple, type: 'VIP', col: 1, label: 'A2' }, { ...couple, span: 2, col: 3, label: 'A3' }] });
      expect(draw(over.sketch)).toEqual(['DV.D']);
    });

    it('phòng cho cb-seat-map: id theo vị trí, không đổi khi đánh số lại', () => {
      const s = sk('....', 'S.d=');
      expect(toRoom('Phòng 6', s, 'ltr')).toEqual({
        name: 'Phòng 6',
        cols: 4,
        rows: [
          { label: 'A', cells: [] },
          {
            label: 'B',
            cells: [
              { id: '1:0', label: 'B1', row: 'B', number: 1, type: 'standard', status: 'available', col: 0, span: 1 },
              { id: '1:2', label: 'B2', row: 'B', number: 2, type: 'couple', status: 'blocked', col: 2, span: 2 },
            ],
          },
        ],
      });
      expect(toRoom('', s, 'rtl').rows[1].cells.map((x) => [x.id, x.label, x.number])).toEqual([['1:0', 'B2', 2], ['1:2', 'B1', 1]]);
    });
  });

  describe('paint', () => {
    it('Thường, VIP lên ô trống và ghế đơn: thành loại đó, giữ dấu hỏng', () => {
      expect(painted('standard', '.SVsv', 0, 1, 2, 3, 4)).toBe('SSSss');
      expect(painted('vip', '.SVsvS', 0, 1, 2, 3, 4)).toBe('VVVvvS');
    });

    it('Thường, VIP lên ghế đôi: cả hai ô thành loại đó', () => {
      expect(painted('vip', 'D-D-', 0)).toBe('VVD-');
      expect(painted('standard', 'D-d=', 2)).toBe('D-ss');
      expect(painted('vip', 'SD-S', 0, 1, 3)).toBe('VVVV');
    });

    it('Đôi: ô bấm và ô bên phải thành một ghế đôi', () => {
      expect(painted('couple', '....', 1)).toBe('.D-.');
      expect(painted('couple', 'SVSS', 0)).toBe('D-SS');
      expect(painted('couple', 'SsSS', 0)).toBe('d=SS');
    });

    it('Đôi, vùng nhiều ô: ghép từng cặp, lẻ một ô thì lấy thêm ô bên phải', () => {
      expect(painted('couple', 'SSSSSS', 0, 1, 2, 3)).toBe('D-D-SS');
      expect(painted('couple', 'SSSSSS', 0, 1, 2)).toBe('D-D-SS');
      expect(painted('couple', 'SSSSSSS', 0, 1, 2, 5)).toBe('D-D-SD-');
    });

    it('Đôi ở cột cuối, không còn ô bên phải: không đổi', () => {
      const s = sk('SSS', 'SSV');
      expect(paint(s, 'couple', on('B', 2))).toBe(s);
      expect(painted('couple', 'SSV', 0, 1, 2)).toBe('D-V');
    });

    it('Đôi đè một nửa ghế đôi khác: nửa còn lại thành ghế thường', () => {
      expect(painted('couple', 'SD-S', 0)).toBe('D-SS');
      expect(painted('couple', 'Sd=S', 0)).toBe('d=sS');
    });

    it('Đôi, vùng đi qua ghế đôi có sẵn lệch một ô: ghép lại từ trái, không sót ô', () => {
      const s = sk('SD-D-S.');
      // cb-seat-map chỉ phát ô đầu của ghế đôi: 0, 1, 3, 5.
      expect(drag(s, 0, 0, 0, 5).map((x) => x.col)).toEqual([0, 1, 3, 5]);
      expect(draw(paint(s, 'couple', drag(s, 0, 0, 0, 5)))).toEqual(['D-D-D-.']);
      expect(draw(paint(s, 'couple', drag(s, 0, 0, 0, 1)))).toEqual(['D-D-SS.']);
      expect(painted('couple', 'SD-D-', 0, 1, 3)).toBe('D-D-S');
      // Vùng bắt đầu từ nửa sau: ghế đôi đó giữ nguyên chỗ.
      expect(draw(paint(s, 'couple', drag(s, 0, 0, 2, 4)))).toEqual(['SD-D-S.']);
    });

    it('Đôi lên đúng ghế đôi có sẵn: không đổi, kể cả ghế hỏng', () => {
      const s = sk('.D-d=.');
      expect(paint(s, 'couple', on('A', 1, 3))).toBe(s);
      expect(painted('couple', '.D-d=.', 5, 0, 1)).toBe('D-d=s.');
    });

    it('Lối đi: ghế đơn, ghế đôi thành ô trống', () => {
      expect(painted('aisle', 'SvD-S', 0, 1, 2)).toBe('....S');
      expect(painted('aisle', 'D-D-', 2)).toBe('D-..');
    });

    it('Ghế hỏng, vùng còn ghế chưa hỏng: hỏng hết, bỏ qua ô trống', () => {
      expect(painted('blocked', 'Ss.D-V', 0, 1, 2, 3)).toBe('ss.d=V');
      // Xét cả vùng chứ không riêng từng hàng.
      expect(draw(paint(sk('ss', 'sS'), 'blocked', [...on('A', 0, 1), ...on('B', 0, 1)]))).toEqual(['ss', 'ss']);
    });

    it('Ghế hỏng, mọi ghế trong vùng đã hỏng: bỏ hỏng hết', () => {
      expect(painted('blocked', 'sv.d=s', 0, 1, 2, 3)).toBe('SV.D-s');
    });

    it('Chọn: không đổi', () => {
      const s = sk('S.D-');
      expect(paint(s, 'select', on('A', 0, 1, 2))).toBe(s);
    });

    it('thứ tự và ô lặp trong vùng không ảnh hưởng', () => {
      expect(painted('couple', 'SSSSS', 3, 1, 0, 2, 0, 3, 1)).toBe('D-D-S');
      expect(painted('blocked', 'SS', 0, 0)).toBe('sS');
    });

    it('nửa sau của ghế đôi tính là cả ghế; ô ngoài lưới bỏ qua', () => {
      expect(painted('aisle', 'SD-S', 2)).toBe('S..S');
      expect(painted('vip', 'SD-S', 2)).toBe('SVVS');
      const s = sk('SS');
      expect(paint(s, 'vip', [...on('A', -1, 2), ...on('Z', 0)])).toBe(s);
    });

    it('ghế đôi thiếu ô: vẽ Đôi lần nữa hoặc đổi thành Thường là hết lỗi', () => {
      expect(painted('couple', 'D.S', 0)).toBe('D-S');
      expect(painted('standard', 'S.D', 2)).toBe('S.S');
      expect(painted('aisle', 'DS', 0)).toBe('.S');
    });

    it('nhiều hàng một lần; hàng không đụng tới giữ nguyên đối tượng', () => {
      const s = sk('....', 'SSSS', 'SSSS');
      const out = paint(s, 'couple', [...on('C', 0, 1), ...on('A', 1)]);
      expect(draw(out)).toEqual(['.D-.', 'SSSS', 'D-SS']);
      expect(out.cells[1]).toBe(s.cells[1]);
      expect(out.labels).toEqual(['A', 'B', 'C']);
    });

    it('không có gì đổi thì trả lại đúng đối tượng cũ', () => {
      const s = sk('S.sD-');
      expect(paint(s, 'standard', on('A', 0, 2))).toBe(s);
      expect(paint(s, 'aisle', on('A', 1))).toBe(s);
      expect(paint(s, 'blocked', on('A', 1))).toBe(s);
      expect(paint(s, 'vip', [])).toBe(s);
      expect(paint(s, 'vip', on('A', 0))).not.toBe(s);
    });

    it('không sửa sơ đồ và vùng tô truyền vào', () => {
      const s = freeze(fromLayout(LAYOUTS.p3).sketch);
      const before = draw(s);
      const at = freeze(drag(s, 0, 11, 0, 19));
      const after = (['standard', 'vip', 'couple', 'aisle', 'blocked'] as Tool[]).map((tool) => draw(paint(s, tool, at)).join());
      expect(new Set([before.join(), ...after]).size).toBe(6);
      expect(draw(s)).toEqual(before);
    });

    it('26 × 40: tô cả phòng dưới 50 ms', () => {
      let s = filled(26, 40);
      for (const tool of ['vip', 'couple', 'blocked', 'standard', 'aisle'] as Tool[]) {
        const at = drag(s, 0, 25, 0, 39);
        const t0 = performance.now();
        const next = paint(s, tool, at);
        expect(performance.now() - t0).toBeLessThan(50);
        expect(next).not.toBe(s);
        s = next;
      }
      expect(s.cells.flat()).toHaveLength(1040);
    });
  });

  describe('dựng và đổi kích thước', () => {
    it('tự nhập số hàng, số cột: toàn ghế thường', () => {
      const s = filled(10, 14);
      expect(s.labels).toEqual([...'ABCDEFGHIJ']);
      expect(draw(s)).toEqual(Array(10).fill('S'.repeat(14)));
      expect(stats(s)).toEqual({ standard: 140, vip: 0, couple: 0, broken: 0, sellable: 140 });
      expect(filled(26, 40).labels.at(-1)).toBe('Z');
    });

    it('ba mẫu là Phòng 1, 3, 5', () => {
      const whole = (l: RoomLayout) => ({ ...l, seats: l.seats.map((x) => ({ ...x, broken: false })) });
      expect(toLayout(template('small'), 'ltr')).toEqual(LAYOUTS.p1);
      expect(toLayout(template('medium'), 'ltr')).toEqual(whole(LAYOUTS.p3));
      expect(toLayout(template('large'), 'ltr')).toEqual(LAYOUTS.p5);
    });

    it('thêm hàng, thêm cột: ô thêm là ô trống, ở mép phải và mép dưới', () => {
      const out = resize(sk('SD-', 'V.s'), 4, 5);
      expect(draw(out)).toEqual(['SD-..', 'V.s..', '.....', '.....']);
      expect(out.labels).toEqual(['A', 'B', 'C', 'D']);
    });

    it('bớt hàng, bớt cột; cắt ngang ghế đôi thì nửa còn lại thành ghế thường', () => {
      expect(draw(resize(sk('SD-S', 'Sd=S', 'SSD-', 'VVVV'), 3, 2))).toEqual(['SS', 'Ss', 'SS']);
      expect(draw(resize(sk('SD-S'), 1, 3))).toEqual(['SD-']);
      expect(draw(resize(sk('SSD'), 1, 3))).toEqual(['SSD']);
    });

    it('cùng kích thước thì trả lại đúng đối tượng cũ', () => {
      const s = sk('SS', 'SS');
      expect(resize(s, 2, 2)).toBe(s);
      expect(draw(resize(s, 2, 3))).toEqual(['SS.', 'SS.']);
    });

    it('nhãn hàng thêm: chữ kế tiếp chưa dùng; bớt rồi thêm lại ra nhãn cũ', () => {
      const custom = freeze({ ...sk('S', 'S', 'S'), labels: ['A', 'B', 'D'] });
      expect(resize(custom, 5, 1).labels).toEqual(['A', 'B', 'D', 'E', 'F']);
      expect(resize(freeze({ ...custom, labels: ['C', 'B', 'A'] }), 5, 1).labels).toEqual(['C', 'B', 'A', 'D', 'E']);
      expect(resize(freeze({ ...custom, labels: ['1', '2', '3'] }), 4, 1).labels).toEqual(['1', '2', '3', 'A']);
      const p3 = fromLayout(LAYOUTS.p3).sketch;
      expect(resize(resize(p3, 5, 20), 12, 20).labels).toEqual(p3.labels);
    });

    it('quá Z thì không thêm nữa; phòng cũ nhiều hàng hơn thì giữ', () => {
      expect(resize(filled(25, 2), 30, 2).labels.join('')).toBe(LETTERS);
      const noC = resize(freeze({ ...sk('S', 'S', 'S'), labels: ['A', 'B', 'D'] }), 99, 1);
      expect(noC.labels.join('')).toBe('ABDEFGHIJKLMNOPQRSTUVWXYZC');
      const old: Sketch = freeze({ labels: Array.from({ length: 28 }, (_, i) => `H${i}.`), cells: Array.from({ length: 28 }, () => [CELLS['S'], null]) });
      expect(resize(old, 30, 2)).toBe(old);
      expect(resize(old, 30, 3).labels).toEqual(old.labels);
      expect(resize(old, 27, 2).labels).toEqual(old.labels.slice(0, 27));
      expect(resize(filled(1, 40), 1, 41).cells[0]).toHaveLength(40);
    });

    it('số ghế mất khi thu nhỏ: ghế đôi bị cắt là một ghế', () => {
      const s = sk('SSD-', 'S.d=', 'VVVV');
      expect(seatsLost(s, 3, 4)).toBe(0);
      expect(seatsLost(s, 9, 9)).toBe(0);
      expect(seatsLost(s, 3, 3)).toBe(3);
      expect(seatsLost(s, 2, 4)).toBe(4);
      expect(seatsLost(s, 1, 2)).toBe(7);
    });
  });

  describe('thống kê và kiểm lỗi', () => {
    it('Phòng 3: 158 thường, 40 VIP, 9 đôi, 2 hỏng, bán được 205', () => {
      const { sketch } = fromLayout(LAYOUTS.p3);
      expect(stats(sketch)).toEqual({ standard: 158, vip: 40, couple: 9, broken: 2, sellable: 205 });
      expect(problems(sketch)).toEqual([]);
    });

    it('ghế đôi thiếu ô như trong ảnh: báo lỗi, không tính là ghế đôi, không bán được', () => {
      const seats = LAYOUTS.p3.seats.map((x) => (x.label === 'L9' ? { ...x, span: 1 } : x));
      const { sketch } = fromLayout({ ...LAYOUTS.p3, seats });
      expect(stats(sketch)).toEqual({ standard: 158, vip: 40, couple: 8, broken: 2, sellable: 204 });
      const text = (seat: string) => `Hàng L, ghế ${seat}: ghế đôi chỉ có 1 ô. Vẽ thêm ô liền bên cạnh hoặc đổi thành ghế thường.`;
      expect(problems(sketch)).toEqual([{ text: text('L9'), ids: ['11:18'] }]);
      // Tên ghế trong câu báo phải theo chiều đánh số đang hiện trên sơ đồ.
      expect(problems(sketch, 'rtl')).toEqual([{ text: text('L1'), ids: ['11:18'] }]);
    });

    it('phòng không có ghế nào', () => {
      expect(problems(sk('...', '...'))).toEqual([{ text: 'Phòng chưa có ghế nào.', ids: [] }]);
      expect(problems(sk('...', '.s.'))).toEqual([]);
    });
  });

  describe('History', () => {
    const undoAll = <T>(h: History<T>) => {
      let steps = 0;
      while (h.canUndo && steps < 1000) {
        h = h.undo();
        steps++;
      }
      return { h, steps };
    };

    it('hoàn tác, làm lại; bản cũ không bị sửa', () => {
      const h0 = new History('a');
      const h2 = h0.push('b').push('c');
      expect([h0.value, h0.canUndo, h0.canRedo]).toEqual(['a', false, false]);
      expect([h2.value, h2.canUndo, h2.canRedo]).toEqual(['c', true, false]);
      const back = h2.undo();
      expect([back.value, back.canUndo, back.canRedo]).toEqual(['b', true, true]);
      expect(back.undo().value).toBe('a');
      expect(back.undo().redo().redo().value).toBe('c');
      expect(h2.value).toBe('c');
    });

    it('hết bước thì đứng yên', () => {
      const h = new History('a').push('b');
      expect(h.redo()).toBe(h);
      expect(h.undo().undo().value).toBe('a');
      expect(h.undo().undo().canRedo).toBe(true);
    });

    it('vẽ tiếp thì không làm lại được nữa', () => {
      const h = new History('a').push('b').undo().push('c');
      expect([h.value, h.canUndo, h.canRedo]).toEqual(['c', true, false]);
      expect(h.undo().value).toBe('a');
    });

    it('cùng giá trị thì không thêm bước, không mất phần làm lại', () => {
      const h = new History('a').push('b').undo();
      expect(h.push('a')).toBe(h);
      expect(h.canRedo).toBe(true);
    });

    it('giữ 100 bước: vẽ 101 lần thì hoàn tác về được bước thứ nhất, không về lúc đầu', () => {
      let h = new History(0);
      for (let i = 1; i <= 101; i++) h = h.push(i);
      const { h: first, steps } = undoAll(h);
      expect([steps, first.value]).toEqual([100, 1]);
      let redo = first;
      while (redo.canRedo) redo = redo.redo();
      expect(redo.value).toBe(101);
      expect(undoAll(redo).steps).toBe(100);
    });
  });

  describe('vẽ ngẫu nhiên', () => {
    /** mulberry32, hạt cố định. */
    function random(seed: number) {
      let a = seed;
      return (n: number) => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) % n;
      };
    }

    function faults(s: Sketch): string[] {
      const out: string[] = [];
      if (s.labels.length !== s.cells.length || new Set(s.labels).size !== s.labels.length) out.push('nhãn hàng sai');
      if (new Set(s.cells.map((r) => r.length)).size !== 1) out.push('hàng dài ngắn khác nhau');
      s.cells.forEach((row, r) =>
        row.forEach((x, c) => {
          if (x?.type === 'tail' && row[c - 1]?.type !== 'couple') out.push(`ô ${r}:${c} mồ côi`);
          if (x?.type === 'couple' && row[c + 1]?.type !== 'tail') out.push(`ghế đôi ${r}:${c} thiếu ô`);
          if (x?.type === 'couple' && row[c + 1]?.broken !== x.broken) out.push(`ghế đôi ${r}:${c} hỏng một nửa`);
        }),
      );
      const found = problems(s).map((x) => x.text);
      const empty = s.cells.flat().every((x) => !x);
      if (found.join() !== (empty ? 'Phòng chưa có ghế nào.' : '')) out.push('kiểm lỗi sai: ' + found);
      for (const dir of ['ltr', 'rtl'] as Direction[]) {
        const l = toLayout(s, dir);
        const errors = serverErrors(l);
        if (errors.join() !== (empty ? 'Phòng phải có ít nhất một ghế' : '')) out.push('server từ chối: ' + errors);
        const read = fromLayout(l);
        if (read.custom || draw(read.sketch).join() !== draw(s).join()) out.push('đọc lại khác');
      }
      return out;
    }

    /** Sau khi tô, mọi ô trong vùng phải đúng công cụ; riêng Đôi được bỏ cột cuối. */
    function missed(s: Sketch, tool: Tool, [r0, r1, c0, c1]: number[]): boolean {
      const area = s.cells.slice(r0, r1 + 1).flatMap((row) => row.map((x, c) => ({ x, last: c === row.length - 1 })).slice(c0, c1 + 1));
      if (tool === 'select') return false;
      if (tool === 'aisle') return area.some(({ x }) => x);
      if (tool === 'blocked') return new Set(area.flatMap(({ x }) => (x ? [x.broken] : []))).size > 1;
      if (tool === 'couple') return area.some(({ x, last }) => x?.type !== 'couple' && x?.type !== 'tail' && !last);
      return area.some(({ x }) => x?.type !== tool);
    }

    it('4.000 thao tác: không nửa ghế đôi, không trùng nhãn, server luôn nhận', () => {
      const rand = random(20261225);
      const tools: Tool[] = ['standard', 'vip', 'couple', 'couple', 'aisle', 'blocked', 'select'];
      let s = freeze(filled(4, 7));
      const seen = { changed: 0, same: 0, resized: 0 };
      for (let i = 0; i < 4000; i++) {
        const before = s;
        const [rows, cols] = [s.cells.length, s.cells[0].length];
        let log: string;
        if (rand(12) === 0) {
          const [r, c] = [1 + rand(6), 1 + rand(9)];
          const seats = (x: Sketch) => toLayout(x, 'ltr').seats.length;
          const cut = s.cells.slice(0, r).filter((row) => row[c]?.type === 'tail').length;
          log = `resize ${r} × ${c}`;
          s = resize(before, r, c);
          expect(seats(before) - seats(s) + cut, `#${i} ${log}`).toBe(seatsLost(before, r, c));
          seen.resized++;
        } else {
          const tool = tools[rand(tools.length)];
          const [r0, c0] = [rand(rows), rand(cols)];
          const box = [r0, Math.min(rows - 1, r0 + rand(3)), c0, Math.min(cols - 1, c0 + rand(5))];
          // Thỉnh thoảng thêm ô lặp, nửa sau ghế đôi, ô ngoài lưới; đảo thứ tự.
          const extra = rand(5) ? [] : on(LETTERS[rand(8)], rand(10), rand(10));
          const at = freeze([...extra, ...drag(s, box[0], box[1], box[2], box[3]).reverse(), ...extra]);
          log = `${tool} ${box} ${JSON.stringify(extra)}`;
          s = paint(before, tool, at);
          if (missed(s, tool, box)) expect.fail(`#${i} ${log}: ${draw(before)} ⇒ ${draw(s)} còn sót ô`);
        }
        const same = draw(before).join() === draw(s).join() && before.labels.join() === s.labels.join();
        expect(s === before, `#${i} ${log}: đối tượng cũ`).toBe(same);
        const bad = faults(freeze(s));
        if (bad.length) expect.fail(`#${i} ${log}: ${draw(before)} ⇒ ${draw(s)}: ${bad}`);
        seen[same ? 'same' : 'changed']++;
      }
      expect(seen.changed).toBeGreaterThan(1500);
      expect(seen.same).toBeGreaterThan(200);
      expect(seen.resized).toBeGreaterThan(200);
    }, 2000);
  });
});

it('changedCells đếm đúng số ô khác nhau', () => {
  const before = sk('SSV.', 'D-SS');
  expect(changedCells(before, before)).toBe(0);
  expect(changedCells(before, paint(before, 'couple', on('A', 0)))).toBe(2);
  expect(changedCells(before, paint(before, 'vip', [...on('A', 1, 2, 3), ...on('B', 0)]))).toBe(4);
  expect(changedCells(before, paint(before, 'blocked', on('B', 0, 2)))).toBe(3);
});
