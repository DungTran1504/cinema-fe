// Dữ liệu mẫu brief §12 và các hàm thuần dựng phòng, lịch chiếu, ghế bán mẫu cho seed-dev.

export const PRICES = { NORMAL: 75000, VIP: 95000, COUPLE: 180000 };

export const TENANTS = [
  {
    name: 'Rạp Mây Xanh',
    slug: 'may-xanh',
    brandColor: '#2f80ed',
    cinemas: [
      { name: 'Mây Xanh Quận 1', address: 'Quận 1, TP Hồ Chí Minh', rooms: ['p1', 'p3', 'p5'] },
      // không có suất thứ Hai để kiểm trạng thái "ngày không có suất"
      {
        name: 'Mây Xanh Thủ Đức',
        address: 'TP Thủ Đức, TP Hồ Chí Minh',
        rooms: ['p1', 'p3'],
        skipMonday: true,
      },
    ],
  },
  {
    name: 'Rạp Hải Đăng',
    slug: 'hai-dang',
    brandColor: '#f2542d',
    cinemas: [
      { name: 'Hải Đăng Nha Trang', address: 'TP Nha Trang, Khánh Hòa', rooms: ['p1', 'p3'] },
    ],
  },
];

export const STAFF = [
  { local: 'quan-ly', name: 'Quản lý', role: 'CINEMA_MANAGER' },
  { local: 'thu-ngan', name: 'Thu ngân', role: 'CASHIER' },
  { local: 'soat-ve', name: 'Soát vé', role: 'TICKET_CHECKER' },
];

// Bán mẫu ở các suất ngày mai: [thứ tự suất trong ngày (-1 = suất cuối), cách chọn ghế]
export const SAMPLE_SALES = {
  slug: 'may-xanh',
  cinema: 'Mây Xanh Quận 1',
  room: 'Phòng 3',
  picks: [
    [1, 'leave6', 'còn 6'],
    [2, 'all', 'hết vé'],
    [-1, 'half', '~55%'],
  ],
};

// Giống hệt ROOMS trong projects/seat-map/src/lib/room.ts; p3 thêm 2 ghế hỏng.
export const ROOM_SPECS = {
  p1: { name: 'Phòng 1', rows: 8, seatsPerRow: 12, coupleRows: ['H'] },
  p3: {
    name: 'Phòng 3',
    rows: 12,
    seatsPerRow: 18,
    aisleAfter: [4, 14],
    vip: { rows: ['E', 'F', 'G', 'H'], from: 5, to: 14 },
    coupleRows: ['L'],
    broken: ['B1', 'J18'],
  },
  p5: {
    name: 'Phòng 5',
    rows: 16,
    seatsPerRow: 24,
    aisleAfter: [6, 18],
    vip: { rows: ['G', 'H', 'I', 'J'], from: 7, to: 18 },
    coupleRows: ['P'],
  },
};

export const MOVIES = [
  {
    title: 'Hành Tinh Cuối Cùng',
    durationMinutes: 128,
    ageRating: 'T13',
    genres: ['Khoa học viễn tưởng', 'phiêu lưu'],
    language: 'Tiếng Anh · phụ đề / lồng tiếng Việt',
    description:
      'Năm 2187, phi hành đoàn cuối cùng của trạm Ánh Dương bắt được tín hiệu từ một hành tinh lẽ ra đã chết từ lâu. Họ có 72 giờ để chọn: quay về Trái Đất, hay đi tìm người đã gửi tín hiệu.',
    director: 'Lâm Hoài Nam',
    castNames: 'Vũ Ngọc Hân, Đặng Quốc Bảo, Trịnh Mai Anh',
    releaseDate: '2026-12-05',
    status: 'NOW_SHOWING',
  },
  {
    title: 'Mùa Hè Ở Phố Cũ',
    durationMinutes: 105,
    ageRating: 'P',
    genres: ['Tâm lý, gia đình'],
    language: 'Tiếng Việt',
    description:
      'Mùa hè năm mười hai tuổi, Na về ở với bà trong căn nhà cũ giữa phố. Một hộp thư bị bỏ quên mở ra chuyện gia đình chưa ai kể cho cô bé.',
    director: 'Nguyễn Thu Hà',
    castNames: 'Lê Bảo Ngọc, Trần Thị Mai, Phạm Anh Khoa',
    releaseDate: '2026-11-28',
    status: 'NOW_SHOWING',
  },
  {
    title: 'Bóng Đêm Thứ Bảy',
    durationMinutes: 98,
    ageRating: 'T18',
    genres: ['Kinh dị'],
    language: 'Tiếng Việt',
    description:
      'Nhóm trực đêm của một đài phát thanh nhỏ nhận cuộc gọi từ thính giả đã mất tích ba năm. Mỗi tối thứ Bảy, cuộc gọi đến sớm hơn một phút.',
    director: 'Đỗ Minh Khang',
    castNames: 'Hồ Gia Huy, Phan Thanh Trúc, Võ Đình Phong',
    releaseDate: '2026-12-12',
    status: 'NOW_SHOWING',
  },
  {
    title: 'Biệt Đội Mèo Mây',
    durationMinutes: 92,
    ageRating: 'P',
    genres: ['Hoạt hình'],
    language: 'Tiếng Việt',
    description:
      'Bốn chú mèo sống trên mây phải cứu thành phố bên dưới khỏi cơn mưa không bao giờ dứt.',
    director: 'Trần Khánh Linh',
    castNames: null,
    releaseDate: '2026-12-01',
    status: 'NOW_SHOWING',
  },
  {
    title: 'Cuộc Đua Cuối Năm',
    durationMinutes: 115,
    ageRating: 'T16',
    genres: ['Hành động'],
    language: 'Tiếng Việt',
    description:
      'Một tay đua đã giải nghệ nhận chạy chặng cuối xuyên Việt để trả nợ cho em trai, trên chiếc xe chưa từng về đích.',
    director: 'Bùi Quang Vinh',
    castNames: 'Trương Minh Đức, Hà Phương Linh',
    releaseDate: null,
    releaseInDays: 7, // khởi chiếu = ngày chạy seed + 7
    status: 'COMING_SOON',
  },
];

const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Bố cục phòng cho API (cùng thuật toán makeRoom), hàng/cột tính từ 0. */
export function roomLayout({
  rows = 8,
  seatsPerRow = 12,
  aisleAfter = [],
  vip,
  coupleRows = [],
  broken = [],
}) {
  const cols = seatsPerRow + aisleAfter.length;
  const colOf = (n) => n - 1 + aisleAfter.filter((a) => n > a).length;
  const blocks = [];
  let start = 1;
  for (const a of [...aisleAfter, seatsPerRow]) {
    blocks.push([start, a]);
    start = a + 1;
  }
  const rowLabels = [...ROW_LABELS.slice(0, rows)];
  const seats = [];
  rowLabels.forEach((label, row) => {
    const seat = (number, type, col, span) =>
      seats.push({
        row,
        col,
        span,
        type,
        label: label + number,
        broken: broken.includes(label + number),
      });
    if (coupleRows.includes(label)) {
      let num = 1;
      for (const [a, b] of blocks)
        for (let n = a; n + 1 <= b; n += 2) seat(num++, 'COUPLE', colOf(n), 2);
    } else {
      for (let n = 1; n <= seatsPerRow; n++) {
        const isVip = !!vip && vip.rows.includes(label) && n >= vip.from && n <= vip.to;
        seat(n, isVip ? 'VIP' : 'NORMAL', colOf(n), 1);
      }
    }
  });
  return { rows, cols, rowLabels, seats };
}

const DAY = 86_400_000;
const VN_OFFSET = 7 * 3_600_000;

/** n ngày liên tiếp 'YYYY-MM-DD' theo giờ VN, bắt đầu từ hôm nay. */
export function vnDateKeys(n, now) {
  const base = Math.floor((now.getTime() + VN_OFFSET) / DAY) * DAY;
  return Array.from({ length: n }, (_, i) => new Date(base + i * DAY).toISOString().slice(0, 10));
}

export function addDays(key, n) {
  return new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function isMonday(key) {
  return new Date(`${key}T00:00:00Z`).getUTCDay() === 1;
}

const ROOM_SLOTS = {
  'Phòng 1': { format: '2D', language: 'DUB', first: 9 * 60, offset: 0 },
  'Phòng 3': { format: '2D', language: 'SUB', first: 9 * 60 + 45, offset: 1 },
  'Phòng 5': { format: '3D', language: 'DUB', first: 10 * 60 + 30, offset: 2 },
};
const LAST_START = 22 * 60 + 30;

/** Lịch một phòng trong ngày: xoay vòng phim đang chiếu, suất sau = hết suất trước + 15 phút dọn, làm tròn lên 15 phút. */
export function daySchedule(roomName, movies, dateKey) {
  const slot = ROOM_SLOTS[roomName];
  if (!slot) throw new Error(`Chưa có lịch cho ${roomName}`);
  const showing = movies.filter((m) => m.status === 'NOW_SHOWING');
  const out = [];
  for (let t = slot.first, i = slot.offset; showing.length && t <= LAST_START; i++) {
    const movie = showing[i % showing.length];
    const hh = String(Math.floor(t / 60)).padStart(2, '0');
    const mm = String(t % 60).padStart(2, '0');
    out.push({
      movieTitle: movie.title,
      startsAt: `${dateKey}T${hh}:${mm}:00+07:00`,
      format: slot.format,
      language: slot.language,
    });
    t = Math.ceil((t + movie.durationMinutes + 15) / 15) * 15;
  }
  return out;
}

const CLEANUP_MIN = 15; // như CLEANUP của core-api: suất kết thúc = bắt đầu + thời lượng + 15 phút

/**
 * Suất trong lịch của một phòng còn thiếu so với các suất đang có của phòng đó trong ngày:
 * cùng giờ bắt đầu (kể cả đã huỷ) là đã có; chồng giờ suất chưa huỷ thì bỏ qua (core-api từ chối).
 */
export function missingShowtimes(plan, existing, movies) {
  const duration = new Map(movies.map((m) => [m.title, m.durationMinutes]));
  return plan.filter((p) => {
    const start = Date.parse(p.startsAt);
    const end = start + (duration.get(p.movieTitle) + CLEANUP_MIN) * 60_000;
    return !existing.some(
      (e) =>
        Date.parse(e.startsAt) === start ||
        (e.status !== 'CANCELLED' && Date.parse(e.startsAt) < end && start < Date.parse(e.endsAt)),
    );
  });
}

/** Suất mẫu cần bán: chưa có ghế nào bán hay đang giữ (lần trước lỗi giữa chừng thì bù). */
export function needsSampleSale(seats) {
  return seats.every((s) => s.status === 'AVAILABLE' || s.status === 'BLOCKED');
}

// FNV-1a: thứ tự ghế cố định giữa các lần chạy
function hash(s) {
  let h = 0x811c9dc5;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return h;
}

/** Nhãn ghế không hỏng để bán mẫu: còn đúng 6 / hết / ~55%. */
export function pickSeats(layout, mode) {
  const labels = layout.seats
    .filter((s) => !s.broken)
    .map((s) => s.label)
    .sort((a, b) => hash(a) - hash(b) || (a < b ? -1 : 1));
  const n = labels.length;
  const count = { leave6: Math.max(0, n - 6), all: n, half: Math.round(n * 0.55) }[mode];
  if (count === undefined) throw new Error(`Cách chọn ghế không hợp lệ: ${mode}`);
  return labels.slice(0, count);
}

/** Mật khẩu mẫu nằm công khai trong repo nên chỉ được nạp vào máy mình. */
export function assertSeedTarget(coreUrl, staffPassword, examplePassword) {
  const host = new URL(coreUrl).hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');
  if (!local && staffPassword === examplePassword)
    throw new Error(`${host} không phải máy mình: không nạp bằng mật khẩu mẫu, hãy đặt SEED_STAFF_PASSWORD khác`);
}

/** Trang của rạp, suy từ nơi đã nạp: admin.<miền> là cụm, còn lại là máy dev. */
export function shopUrl(coreUrl, slug) {
  const { protocol, hostname, port } = new URL(coreUrl);
  const domain = /^admin\.(.+)$/.exec(hostname)?.[1];
  if (!domain) return `http://${slug}.localhost:4200`;
  return `${protocol}//${slug}.${domain}${port ? `:${port}` : ''}`;
}
