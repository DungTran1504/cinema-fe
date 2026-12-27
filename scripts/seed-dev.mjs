// Nạp dữ liệu mẫu brief §12 vào backend local qua API thật. Chạy lại được: tìm theo slug, tên cụm, tên phòng, tên phim, email.
import { readFileSync } from 'node:fs';
import {
  MOVIES,
  PRICES,
  ROOM_SPECS,
  SAMPLE_SALES,
  STAFF,
  TENANTS,
  addDays,
  assertSeedTarget,
  daySchedule,
  isMonday,
  missingShowtimes,
  needsSampleSale,
  pickSeats,
  roomLayout,
  vnDateKeys,
} from './seed-data.mjs';

const CORE_URL = process.env.CORE_URL ?? 'http://localhost:18081';
const CORE = CORE_URL + '/api/v1/core';
const BOOKING = (process.env.BOOKING_URL ?? 'http://localhost:18082') + '/api/v1/booking';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;
const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD;
const MAX_PER_HOLD = 8;

async function api(method, url, { token, tenant, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (tenant) headers['X-Tenant'] = tenant;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(
      `Không gọi được ${method} ${url} (${e.cause?.code ?? e.message}). Backend đã bật chưa?`,
    );
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.code ? `${data.code} ${data.message ?? ''}` : text.slice(0, 200);
    throw new Error(`${method} ${new URL(url).pathname} → HTTP ${res.status} ${detail}`.trim());
  }
  return data;
}

async function login(email) {
  const password = email === ADMIN_EMAIL ? ADMIN_PASSWORD : STAFF_PASSWORD;
  try {
    return (await api('POST', `${CORE}/auth/login`, { body: { email, password } })).accessToken;
  } catch (e) {
    throw new Error(`Đăng nhập ${email} không được: ${e.message}`);
  }
}

const hhmm = (iso) =>
  new Date(iso).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

async function seedTenant(t, existing, adminToken, days, stats) {
  const ownerEmail = `chu-rap@${t.slug}.example.com`;
  let tenant = existing.find((x) => x.slug === t.slug);
  if (!tenant) {
    tenant = await api('POST', `${CORE}/platform/tenants`, {
      token: adminToken,
      body: {
        name: t.name,
        slug: t.slug,
        ownerEmail,
        ownerName: 'Chủ rạp',
        ownerPassword: STAFF_PASSWORD,
        brandColor: t.brandColor,
      },
    });
    stats.tenants++;
  }
  const token = await login(ownerEmail);
  const auth = { token };

  // Cụm, giá, phòng
  const cinemas = await api('GET', `${CORE}/admin/cinemas`, auth);
  const seeded = [];
  for (const c of t.cinemas) {
    let cinema = cinemas.find((x) => x.name === c.name);
    if (!cinema) {
      cinema = await api('POST', `${CORE}/admin/cinemas`, {
        ...auth,
        body: { name: c.name, address: c.address },
      });
      stats.cinemas++;
    }
    await api('PUT', `${CORE}/admin/cinemas/${cinema.id}/prices`, { ...auth, body: PRICES });
    const rooms = await api('GET', `${CORE}/admin/cinemas/${cinema.id}/rooms`, auth);
    const roomIds = new Map();
    for (const key of c.rooms) {
      const spec = ROOM_SPECS[key];
      let room = rooms.find((x) => x.name === spec.name);
      if (!room) {
        room = await api('POST', `${CORE}/admin/cinemas/${cinema.id}/rooms`, {
          ...auth,
          body: { name: spec.name, layout: roomLayout(spec) },
        });
        stats.rooms++;
      }
      roomIds.set(spec.name, room.id);
    }
    seeded.push({ ...c, id: cinema.id, roomIds });
  }

  // Phim
  const movies = await api('GET', `${CORE}/admin/movies`, auth);
  const movieIds = new Map();
  for (const m of MOVIES) {
    let movie = movies.find((x) => x.title === m.title);
    if (!movie) {
      const { releaseInDays, ...req } = m;
      if (releaseInDays !== undefined) req.releaseDate = addDays(days[0], releaseInDays);
      movie = await api('POST', `${CORE}/admin/movies`, {
        ...auth,
        body: { ...req, posterUrl: null },
      });
      stats.movies++;
    }
    movieIds.set(m.title, movie.id);
  }

  // Nhân viên mỗi vai trò, quản lý mọi cụm
  const allCinemaIds = seeded.map((c) => c.id);
  const staff = await api('GET', `${CORE}/admin/staff`, auth);
  for (const s of STAFF) {
    const email = `${s.local}@${t.slug}.example.com`;
    const found = staff.find((x) => x.email === email);
    if (!found) {
      await api('POST', `${CORE}/admin/staff`, {
        ...auth,
        body: {
          email,
          name: s.name,
          password: STAFF_PASSWORD,
          roles: [s.role],
          cinemaIds: allCinemaIds,
        },
      });
      stats.staff++;
    } else if (allCinemaIds.some((id) => !found.cinemaIds.includes(id))) {
      await api('PATCH', `${CORE}/admin/staff/${found.id}`, {
        ...auth,
        body: { cinemaIds: allCinemaIds },
      });
    }
  }

  // Suất 7 ngày: tạo các suất còn thiếu theo lịch (lần trước lỗi giữa chừng thì bù), mở bán suất DRAFT
  for (const c of seeded) {
    for (const day of days) {
      if (c.skipMonday && isMonday(day)) continue;
      const list = await api('GET', `${CORE}/admin/showtimes?cinemaId=${c.id}&date=${day}`, auth);
      const ids = list.filter((s) => s.status === 'DRAFT').map((s) => s.id);
      for (const [roomName, roomId] of c.roomIds) {
        const plan = daySchedule(roomName, MOVIES, day);
        const inRoom = list.filter((s) => s.roomId === roomId);
        for (const s of missingShowtimes(plan, inRoom, MOVIES)) {
          const show = await api('POST', `${CORE}/admin/showtimes`, {
            ...auth,
            body: {
              roomId,
              movieId: movieIds.get(s.movieTitle),
              startsAt: s.startsAt,
              format: s.format,
              language: s.language,
            },
          });
          ids.push(show.id);
          stats.showtimes++;
        }
      }
      if (ids.length === 0) continue;
      const results = await api('POST', `${CORE}/admin/showtimes/open`, { ...auth, body: { ids } });
      for (const r of results) {
        if (r.ok) stats.opened++;
        else stats.errors.push(`${c.name} ${day}: mở bán ${r.id} lỗi ${r.code}`);
      }
    }
  }
  return { tenant, token, seeded };
}

async function sell(map, showtimeId, mode, cashierToken, maxPerHold) {
  const idOf = new Map(map.seats.map((s) => [s.label, s.seatId]));
  const layout = {
    seats: map.seats.map((s) => ({ label: s.label, broken: s.status === 'BLOCKED' })),
  };
  const seatIds = pickSeats(layout, mode).map((l) => idOf.get(l));
  for (let i = 0; i < seatIds.length; i += maxPerHold) {
    const hold = await api('POST', `${BOOKING}/holds`, {
      token: cashierToken,
      body: { showtimeId, seatIds: seatIds.slice(i, i + maxPerHold) },
    });
    await api('POST', `${BOOKING}/counter/orders`, {
      token: cashierToken,
      body: { holdId: hold.holdId, paymentMethod: 'CASH' },
    });
  }
  return seatIds.length;
}

async function dayRoom(token, cinemaId, day, roomName) {
  const list = await api('GET', `${CORE}/admin/showtimes?cinemaId=${cinemaId}&date=${day}`, {
    token,
  });
  return list
    .filter((s) => s.roomName === roomName && s.status !== 'CANCELLED')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

async function main() {
  const missing = ['SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'SEED_STAFF_PASSWORD'].filter(
    (k) => !process.env[k],
  );
  if (missing.length)
    throw new Error(
      `Thiếu biến môi trường: ${missing.join(', ')} (xem scripts/seed-dev.example.env)`,
    );
  if (STAFF_PASSWORD.length < 8) throw new Error('SEED_STAFF_PASSWORD phải từ 8 ký tự');
  const example = readFileSync(new URL('./seed-dev.example.env', import.meta.url), 'utf8');
  const examplePassword = /^SEED_STAFF_PASSWORD=(.*)$/m.exec(example)?.[1].trim();
  if (!examplePassword) throw new Error('seed-dev.example.env thiếu SEED_STAFF_PASSWORD');
  assertSeedTarget(CORE_URL, STAFF_PASSWORD, examplePassword);

  const days = vnDateKeys(7, new Date());
  const tomorrow = days[1];
  const stats = {
    tenants: 0,
    cinemas: 0,
    rooms: 0,
    movies: 0,
    staff: 0,
    showtimes: 0,
    opened: 0,
    sold: 0,
    errors: [],
  };
  const adminToken = await login(ADMIN_EMAIL);
  const existing = await api('GET', `${CORE}/platform/tenants`, { token: adminToken });

  const done = new Map();
  for (const t of TENANTS) {
    done.set(t.slug, await seedTenant(t, existing, adminToken, days, stats));
    console.log(`✓ ${t.name} (${t.slug})`);
  }

  // Bán mẫu tại quầy trên suất mẫu chưa có ghế nào bán/giữ (theo sơ đồ thật, chạy lại không bán chồng)
  const s = SAMPLE_SALES;
  const own = done.get(s.slug);
  const cinema = own.seeded.find((c) => c.name === s.cinema);
  const shows = await dayRoom(own.token, cinema.id, tomorrow, s.room);
  const samples = s.picks
    .map(([index, mode, label]) => ({ show: shows.at(index), mode, label }))
    .filter((x) => x.show);
  const maxPerHold = Math.min(MAX_PER_HOLD, own.tenant.maxSeatsPerHold ?? MAX_PER_HOLD);
  let cashier;
  for (const x of samples) {
    const map = await api('GET', `${BOOKING}/showtimes/${x.show.id}/seats`, { tenant: s.slug });
    if (!needsSampleSale(map.seats)) continue;
    cashier ??= await login(`thu-ngan@${s.slug}.example.com`);
    stats.sold += await sell(map, x.show.id, x.mode, cashier, maxPerHold);
  }
  const avail = samples.length
    ? await api(
        'GET',
        `${BOOKING}/showtimes/availability?ids=${samples.map((x) => x.show.id).join(',')}`,
        { tenant: s.slug },
      )
    : [];

  // Một suất mẫu của rạp thứ hai (đổi màu theo rạp)
  const other = TENANTS.find((t) => t.slug !== s.slug);
  const otherOwn = done.get(other.slug);
  const otherRoom = (await dayRoom(otherOwn.token, otherOwn.seeded[0].id, tomorrow, s.room))[0];

  console.log('');
  console.log(
    `Mới: ${stats.tenants} rạp, ${stats.cinemas} cụm, ${stats.rooms} phòng, ${stats.movies} phim, ` +
      `${stats.staff} nhân viên, ${stats.showtimes} suất mới, mở bán ${stats.opened} suất, bán mẫu ${stats.sold} ghế`,
  );
  console.log(`Suất mẫu ngày mai ${tomorrow} (${s.cinema} · ${s.room}):`);
  for (const x of samples) {
    const a = avail.find((v) => v.showtimeId === x.show.id);
    console.log(
      `  ${x.label.padEnd(7)} ${hhmm(x.show.startsAt)}  ${x.show.id}  còn ${a?.available ?? '?'}/${a?.total ?? '?'} ghế`,
    );
  }
  if (otherRoom) {
    console.log(
      `Suất mẫu ${other.name} (${otherOwn.seeded[0].name} · ${s.room} ${hhmm(otherRoom.startsAt)} ngày mai): ${otherRoom.id}`,
    );
  }
  console.log(
    `Trang rạp: http://${TENANTS[0].slug}.localhost:4200  http://${TENANTS[1].slug}.localhost:4200`,
  );
  console.log(
    `Tài khoản: chu-rap@, quan-ly@, thu-ngan@, soat-ve@<slug>.example.com (mật khẩu SEED_STAFF_PASSWORD)`,
  );
  if (stats.errors.length) {
    console.error(`\n${stats.errors.length} lỗi:`);
    stats.errors.forEach((e) => console.error(`  ${e}`));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`seed-dev lỗi: ${e.message}`);
  process.exit(1);
});
