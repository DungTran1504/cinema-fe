import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  MOVIES,
  ROOM_SPECS,
  assertSeedTarget,
  daySchedule,
  isMonday,
  missingShowtimes,
  needsSampleSale,
  pickSeats,
  roomLayout,
  shopUrl,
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

test('suất còn thiếu của ngày: so theo giờ bắt đầu, bỏ qua suất chồng giờ', () => {
  const plan = daySchedule('Phòng 3', MOVIES, '2026-12-13');
  const utc = (iso) => new Date(iso).toISOString();
  const later = (iso, min) => new Date(at(iso) + min * 60_000).toISOString();
  const existing = [
    // suất seed đã tạo (API trả giờ UTC)
    { startsAt: utc(plan[0].startsAt), endsAt: later(plan[0].startsAt, 143), status: 'ON_SALE' },
    // đã huỷ vẫn tính là có, không tạo lại
    { startsAt: utc(plan[1].startsAt), endsAt: later(plan[1].startsAt, 120), status: 'CANCELLED' },
    // suất tạo tay lệch 30 phút, chồng giờ suất thứ 3 (core-api sẽ từ chối)
    {
      startsAt: later(plan[2].startsAt, 30),
      endsAt: later(plan[2].startsAt, 100),
      status: 'DRAFT',
    },
  ];
  assert.ok(plan.length > 4);
  assert.deepEqual(missingShowtimes(plan, existing, MOVIES), plan.slice(3));
  assert.deepEqual(missingShowtimes(plan, [], MOVIES), plan);
  // suất tạo tay đã huỷ không chặn
  assert.deepEqual(missingShowtimes(plan, [{ ...existing[2], status: 'CANCELLED' }], MOVIES), plan);
});

test('bán mẫu: chỉ suất chưa có ghế nào bán hay đang giữ', () => {
  const seats = (...st) => st.map((status, i) => ({ label: `A${i + 1}`, status }));
  assert.equal(needsSampleSale(seats('AVAILABLE', 'BLOCKED', 'AVAILABLE')), true);
  assert.equal(needsSampleSale(seats('AVAILABLE', 'SOLD')), false);
  assert.equal(needsSampleSale(seats('AVAILABLE', 'HELD')), false);
  assert.equal(needsSampleSale(seats('PENDING_PAYMENT', 'AVAILABLE')), false);
});

test('mật khẩu mẫu chỉ dùng cho máy mình', () => {
  const sample = 'mat-khau-mau';
  for (const url of ['https://admin.x.vn', 'http://localhost.x.vn', 'http://127.0.0.1.x.vn'])
    assert.throws(() => assertSeedTarget(url, sample, sample), /mật khẩu mẫu/);
  assert.doesNotThrow(() => assertSeedTarget('https://admin.x.vn', 'mat-khau-khac', sample));
  for (const url of ['http://localhost:18081', 'http://127.0.0.1:18081', 'http://admin.cinema.localhost:8088'])
    assert.doesNotThrow(() => assertSeedTarget(url, sample, sample));
});

test('seed-dev dừng trước lời gọi API đầu tiên khi mật khẩu mẫu trỏ ra ngoài', () => {
  const env = readFileSync(new URL('./seed-dev.example.env', import.meta.url), 'utf8');
  const sample = /^SEED_STAFF_PASSWORD=(.*)$/m.exec(env)[1].trim();
  // .invalid không bao giờ phân giải được: lỡ gọi API thì cũng không ra ngoài
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./seed-dev.mjs', import.meta.url))], {
    encoding: 'utf8',
    env: {
      CORE_URL: 'https://admin.cinema.invalid',
      SEED_ADMIN_EMAIL: 'a@cinema.invalid',
      SEED_ADMIN_PASSWORD: 'khong-dung-toi',
      SEED_STAFF_PASSWORD: sample,
    },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /mật khẩu mẫu/);
  assert.ok(!run.stderr.includes(sample));
});

test('địa chỉ trang rạp theo nơi đã nạp', () => {
  assert.equal(shopUrl('http://admin.cinema.localhost:8088', 'may-xanh'), 'http://may-xanh.cinema.localhost:8088');
  assert.equal(shopUrl('https://admin.rapviet.vn', 'hai-dang'), 'https://hai-dang.rapviet.vn');
  for (const url of ['http://localhost:18081', 'http://127.0.0.1:18081', 'https://api.rapviet.vn'])
    assert.equal(shopUrl(url, 'may-xanh'), 'http://may-xanh.localhost:4200');
});
