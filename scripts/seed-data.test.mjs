import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MOVIES,
  ROOM_SPECS,
  daySchedule,
  isMonday,
  pickSeats,
  roomLayout,
  vnDateKeys,
} from './seed-data.mjs';

const at = (iso) => new Date(iso).getTime();
const usable = (layout) => layout.seats.filter((s) => !s.broken);

test('phòng 3 đúng bố cục', () => {
  const l = roomLayout(ROOM_SPECS.p3);
  assert.equal(l.rows, 12);
  assert.equal(l.cols, 20);
  assert.equal(l.rowLabels.length, 12);
  const rowL = l.seats.filter((s) => s.row === 11);
  assert.equal(rowL.length, 9);
  assert.ok(rowL.every((s) => s.type === 'COUPLE' && s.span === 2));
  const byLabel = new Map(l.seats.map((s) => [s.label, s]));
  assert.equal(byLabel.get('E5').type, 'VIP');
  assert.equal(byLabel.get('E4').type, 'NORMAL');
  assert.equal(byLabel.get('A5').col, 5);
  assert.equal(byLabel.size, l.seats.length);
  assert.deepEqual(
    l.seats.filter((s) => s.broken).map((s) => s.label),
    ['B1', 'J18'],
  );
});

test('phòng 1 và 5', () => {
  assert.equal(roomLayout(ROOM_SPECS.p1).seats.length, 90);
  assert.equal(roomLayout(ROOM_SPECS.p5).cols, 26);
});

test('ngày theo giờ VN', () => {
  const keys = vnDateKeys(7, new Date('2026-12-12T18:00:00Z'));
  assert.equal(keys[0], '2026-12-13');
  assert.equal(keys.length, 7);
  assert.equal(isMonday('2026-12-14'), true);
  assert.equal(isMonday('2026-12-13'), false);
});

test('lịch một phòng không trùng', () => {
  const list = daySchedule('Phòng 3', MOVIES, '2026-12-13');
  const duration = new Map(MOVIES.map((m) => [m.title, m.durationMinutes]));
  assert.ok(list.length > 1);
  assert.equal(list[0].startsAt, '2026-12-13T09:45:00+07:00');
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1];
    const min = at(prev.startsAt) + (duration.get(prev.movieTitle) + 15) * 60_000;
    assert.ok(at(list[i].startsAt) >= min, `${list[i].startsAt} chồng ${prev.startsAt}`);
  }
  assert.ok(at(list.at(-1).startsAt) <= at('2026-12-13T22:30:00+07:00'));
  assert.ok(list.every((s) => s.format === '2D' && s.language === 'SUB'));
  assert.ok(list.every((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+07:00$/.test(s.startsAt)));
});

test('chọn ghế bán mẫu', () => {
  const l = roomLayout(ROOM_SPECS.p3);
  const n = usable(l).length;
  const broken = new Set(l.seats.filter((s) => s.broken).map((s) => s.label));
  for (const mode of ['leave6', 'all', 'half']) {
    const picked = pickSeats(l, mode);
    assert.equal(new Set(picked).size, picked.length, mode);
    assert.ok(
      picked.every((x) => !broken.has(x)),
      mode,
    );
    assert.deepEqual(pickSeats(l, mode), picked, `${mode} cố định`);
  }
  assert.equal(n - pickSeats(l, 'leave6').length, 6);
  assert.equal(pickSeats(l, 'all').length, n);
  const ratio = pickSeats(l, 'half').length / n;
  assert.ok(ratio >= 0.5 && ratio <= 0.6, String(ratio));
});
