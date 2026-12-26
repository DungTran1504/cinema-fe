import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StaffUser } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { settle, staffUser } from '@cinema/staff/testing';
import { deriveBrand } from '@cinema/ui';
import { CINEMAS, CINEMAS_URL, flushRap, TENANT, TENANT_URL } from './rap.fixture';
import { RapStore } from './rap.store';

const SAVED = 'cb-admin-cinema';

function setup(first: StaffUser | null = staffUser()) {
  const user = signal(first);
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SessionStore, useValue: { user } }] });
  return { user, rap: TestBed.inject(RapStore), ctrl: TestBed.inject(HttpTestingController) };
}

async function loaded() {
  const s = setup();
  const p = s.rap.load();
  await flushRap(s.ctrl);
  await p;
  return s;
}

describe('RapStore', () => {
  const root = document.documentElement;
  const brand = () => root.style.getPropertyValue('--brand-ink');
  beforeEach(() => {
    localStorage.clear();
    root.dataset['theme'] = 'light';
  });
  afterEach(() => {
    root.removeAttribute('style');
    delete root.dataset['theme'];
  });

  it('tải rạp và cụm, áp màu rạp nền sáng', async () => {
    const { rap } = await loaded();
    expect(rap.tenant()!.name).toBe('Rạp Mây Xanh');
    expect(rap.cinemas().length).toBe(2);
    expect(rap.cinema()!.id).toBe('c1');
    expect(brand()).toBe(deriveBrand('#2f80ed', 'light')['brand-ink']);
  });

  it('chưa đăng nhập thì không gọi API', async () => {
    const { rap, ctrl } = setup(null);
    await rap.load();
    ctrl.verify();
    expect(rap.cinema()).toBeUndefined();
  });

  it('cụm đã lưu còn quyền thì giữ', async () => {
    localStorage.setItem(SAVED, 'c2');
    const { rap } = await loaded();
    expect(rap.cinema()!.id).toBe('c2');
  });

  it('cụm đã lưu không còn quyền thì lấy cụm đầu', async () => {
    localStorage.setItem(SAVED, 'c9');
    const { rap } = await loaded();
    expect(rap.cinema()!.id).toBe('c1');
  });

  it('đổi cụm thì lưu lại', async () => {
    const { rap } = await loaded();
    rap.selectCinema('c2');
    expect(rap.cinema()!.id).toBe('c2');
    expect(localStorage.getItem(SAVED)).toBe('c2');
  });

  describe('refreshCinemas', () => {
    const NEW = { id: 'c0', name: 'Thử 6b', address: null, openingHours: null, roomCount: 0 };

    it('giữ cụm đang chọn, kể cả khi chưa từng chọn mà đang xem cụm đầu', async () => {
      const { rap, ctrl } = await loaded();
      const p = rap.refreshCinemas();
      ctrl.expectOne(CINEMAS_URL).flush([NEW, ...CINEMAS]);
      expect(await p).toEqual([NEW, ...CINEMAS]);
      expect([rap.cinemas().map((c) => c.id), rap.cinema()!.id]).toEqual([['c0', 'c1', 'c2'], 'c1']);
      rap.selectCinema('c2');
      const again = rap.refreshCinemas();
      ctrl.expectOne(CINEMAS_URL).flush([NEW, CINEMAS[0], { ...CINEMAS[1], name: 'Tên mới' }]);
      await again;
      expect([rap.cinema()!.name, localStorage.getItem(SAVED)]).toEqual(['Tên mới', 'c2']);
    });

    it('cụm đang chọn không còn thì lấy cụm đầu', async () => {
      const { rap, ctrl } = await loaded();
      rap.selectCinema('c2');
      const p = rap.refreshCinemas();
      ctrl.expectOne(CINEMAS_URL).flush([NEW]);
      await p;
      expect(rap.cinema()!.id).toBe('c0');
    });

    it('lỗi thì ném, danh sách cũ còn nguyên', async () => {
      const { rap, ctrl } = await loaded();
      const p = rap.refreshCinemas();
      ctrl.expectOne(CINEMAS_URL).error(new ProgressEvent('error'));
      await expect(p).rejects.toMatchObject({ code: 'NETWORK' });
      expect(rap.cinemas()).toHaveLength(2);
    });

    it('lượt cũ về muộn, hoặc đã đổi người đăng nhập: không đè', async () => {
      const { rap, ctrl, user } = await loaded();
      const old = rap.refreshCinemas();
      const latest = rap.refreshCinemas();
      const [a, b] = ctrl.match(CINEMAS_URL);
      b.flush([...CINEMAS, NEW]);
      a.flush(CINEMAS);
      expect([(await old).length, (await latest).length, rap.cinemas().length]).toEqual([2, 3, 3]);
      const mine = rap.refreshCinemas();
      const mineReq = ctrl.expectOne(CINEMAS_URL);
      user.set(staffUser({ id: 'u2' }));
      const p = rap.load();
      ctrl.expectOne(TENANT_URL).flush({ ...TENANT, name: 'Rạp Hải Đăng' });
      ctrl.expectOne(CINEMAS_URL).flush([]);
      await p;
      mineReq.flush(CINEMAS);
      await mine;
      expect(rap.cinemas()).toEqual([]);
    });
  });

  describe('refreshTenant', () => {
    const NOW = { ...TENANT, name: 'Mây Xanh Cinema', logoUrl: '/logo', brandColor: '#f2542d' };

    it('tải lại tên, logo, màu và áp màu mới cho cả khung, không tải lại cụm', async () => {
      const { rap, ctrl } = await loaded();
      const p = rap.refreshTenant();
      ctrl.expectOne(TENANT_URL).flush(NOW);
      await p;
      ctrl.verify();
      expect([rap.tenant(), brand()]).toEqual([NOW, deriveBrand('#f2542d', 'light')['brand-ink']]);
      const none = rap.refreshTenant();
      ctrl.expectOne(TENANT_URL).flush({ ...NOW, brandColor: null });
      await none;
      expect(brand()).toBe('');
    });

    it('đang ở màn nền tối thì áp màu nền tối', async () => {
      const { rap, ctrl } = await loaded();
      rap.theme('dark');
      const p = rap.refreshTenant();
      ctrl.expectOne(TENANT_URL).flush(NOW);
      await p;
      expect([root.dataset['theme'], brand()]).toEqual(['dark', deriveBrand('#f2542d', 'dark')['brand-ink']]);
    });

    it('lỗi thì ném, rạp và màu cũ còn nguyên', async () => {
      const { rap, ctrl } = await loaded();
      const p = rap.refreshTenant();
      ctrl.expectOne(TENANT_URL).error(new ProgressEvent('error'));
      await expect(p).rejects.toMatchObject({ code: 'NETWORK' });
      expect([rap.tenant()!.name, brand()]).toEqual(['Rạp Mây Xanh', deriveBrand('#2f80ed', 'light')['brand-ink']]);
    });

    it('lượt cũ về muộn, đã đổi người hoặc đã đăng xuất: không đè', async () => {
      const { rap, ctrl, user } = await loaded();
      const old = rap.refreshTenant();
      const latest = rap.refreshTenant();
      const [a, b] = ctrl.match(TENANT_URL);
      b.flush(NOW);
      a.flush(TENANT);
      await Promise.all([old, latest]);
      expect([rap.tenant()!.name, brand()]).toEqual(['Mây Xanh Cinema', deriveBrand('#f2542d', 'light')['brand-ink']]);
      for (const next of [staffUser({ id: 'u2' }), null]) {
        const mine = rap.refreshTenant();
        user.set(next);
        ctrl.expectOne(TENANT_URL).flush(TENANT);
        await mine;
        expect([rap.tenant()!.name, brand()]).toEqual(['Mây Xanh Cinema', deriveBrand('#f2542d', 'light')['brand-ink']]);
      }
    });
  });

  describe('locked', () => {
    const MINUTE = 60_000;
    const LOCKED = { ...TENANT, onlineSalesEnabled: false, locked: true };
    let visibility: DocumentVisibilityState;
    beforeEach(() => {
      visibility = 'visible';
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    });
    afterEach(() => {
      TestBed.resetTestingModule();
      vi.useRealTimers();
      Reflect.deleteProperty(document, 'visibilityState');
    });

    /** Rạp đã khóa từ lúc mở app. */
    async function opened(first: object = LOCKED) {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const s = setup();
      const p = s.rap.load();
      s.ctrl.expectOne(TENANT_URL).flush(first);
      s.ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
      await p;
      TestBed.tick();
      const wait = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms);
        TestBed.tick();
      };
      const reply = async (t: object) => {
        s.ctrl.expectOne(TENANT_URL).flush(t);
        await settle();
        TestBed.tick();
      };
      return { ...s, wait, reply };
    }

    it('đang khóa thì hỏi lại rạp mỗi 60 giây, mở khóa rồi thì thôi', async () => {
      const { rap, ctrl, wait, reply } = await opened();
      expect(rap.locked()).toBe(true);
      await wait(MINUTE - 1);
      ctrl.verify();
      await wait(1);
      await reply(LOCKED);
      expect(rap.locked()).toBe(true);
      await wait(MINUTE);
      await reply(TENANT);
      expect([rap.locked(), vi.getTimerCount()]).toEqual([false, 0]);
      await wait(5 * MINUTE);
      ctrl.verify();
    });

    it('không khóa, hoặc backend cũ chưa có cờ: không hỏi lại', async () => {
      for (const t of [TENANT, { ...TENANT, locked: false }]) {
        const { rap, ctrl, wait } = await opened(t);
        expect([rap.locked(), vi.getTimerCount()]).toEqual([false, 0]);
        await wait(5 * MINUTE);
        ctrl.verify();
        TestBed.resetTestingModule();
      }
    });

    it('hỏi lỗi thì dải còn nguyên, nhịp sau hỏi tiếp; tab ẩn thì ngừng, hiện lại hỏi ngay', async () => {
      const { rap, ctrl, wait, reply } = await opened();
      await wait(MINUTE);
      ctrl.expectOne(TENANT_URL).error(new ProgressEvent('error'));
      await settle();
      expect(rap.locked()).toBe(true);
      visibility = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      await wait(10 * MINUTE);
      ctrl.verify();
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await reply(TENANT);
      expect(rap.locked()).toBe(false);
    });

    it('người khác đăng nhập trên tab này, hoặc đã đăng xuất: thôi báo khóa và thôi hỏi ngay', async () => {
      for (const next of [staffUser({ id: 'u2', roles: [] }), null]) {
        const { rap, ctrl, user, wait } = await opened();
        user.set(next);
        TestBed.tick();
        expect([rap.locked(), vi.getTimerCount()]).toEqual([false, 0]);
        await wait(5 * MINUTE);
        ctrl.verify();
        TestBed.resetTestingModule();
      }
    });

    it('người đăng nhập sau cũng ở rạp bị khóa: tải xong là báo', async () => {
      const { rap, ctrl, user } = await opened();
      user.set(staffUser({ id: 'u2' }));
      const p = rap.load();
      ctrl.expectOne(TENANT_URL).flush(LOCKED);
      ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
      await p;
      expect(rap.locked()).toBe(true);
    });
  });

  describe('putCinema', () => {
    const NEW = { id: 'c0', name: 'Thử 6b', address: null, openingHours: null, roomCount: 0 };

    it('cụm mới đứng cuối như thứ tự server, cụm đã có thì thay tại chỗ; giữ cụm đang chọn', async () => {
      const { rap } = await loaded();
      rap.putCinema(NEW);
      rap.putCinema({ ...CINEMAS[0], name: 'Tên mới' });
      expect(rap.cinemas().map((c) => c.name)).toEqual(['Tên mới', CINEMAS[1].name, 'Thử 6b']);
      expect(rap.cinema()!.id).toBe('c1');
    });

    it('lượt tải đọc trước khi lưu về muộn thì không đè', async () => {
      const { rap, ctrl } = await loaded();
      const old = rap.refreshCinemas();
      rap.putCinema(NEW);
      ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
      await old;
      expect(rap.cinemas()).toHaveLength(3);
    });
  });

  describe('chủ rạp đổi cụm được giao', () => {
    const NEW = { id: 'c3', name: 'Mây Xanh Gò Vấp', address: null, openingHours: null, roomCount: 2 };

    it('đăng nhập lại ở cùng tab: tải lại cụm', async () => {
      const { rap, ctrl, user } = await loaded();
      user.set(null);
      user.set(staffUser({ cinemaIds: ['c3'] }));
      const p = rap.load();
      ctrl.expectOne(TENANT_URL).flush(TENANT);
      ctrl.expectOne(CINEMAS_URL).flush([NEW]);
      await p;
      expect(rap.cinema()!.id).toBe('c3');
    });

    it('phiên làm mới lúc đang mở màn: tự tải lại, không cần chuyển trang', async () => {
      const { rap, ctrl, user } = await loaded();
      rap.selectCinema('c2');
      TestBed.tick();
      ctrl.verify();
      user.set(staffUser({ cinemaIds: ['c3'] }));
      TestBed.tick();
      ctrl.expectOne(TENANT_URL).flush(TENANT);
      ctrl.expectOne(CINEMAS_URL).flush([NEW]);
      await settle();
      expect([rap.cinemas(), rap.cinema()!.id]).toEqual([[NEW], 'c3']);
    });

    it('cụm vẫn thế, khác thứ tự: không tải lại', async () => {
      const { rap, ctrl, user } = await loaded();
      user.set(staffUser({ cinemaIds: ['c2', 'c1'] }));
      TestBed.tick();
      await rap.load();
      ctrl.verify();
    });

    it('tải lại lỗi: giữ danh sách cũ, lần chuyển trang sau tải lại', async () => {
      const { rap, ctrl, user } = await loaded();
      user.set(staffUser({ cinemaIds: ['c3'] }));
      TestBed.tick();
      ctrl.expectOne(TENANT_URL).flush(TENANT);
      ctrl.expectOne(CINEMAS_URL).error(new ProgressEvent('error'));
      await settle();
      expect(rap.cinemas()).toHaveLength(2);
      const p = rap.load();
      ctrl.expectOne(TENANT_URL).flush(TENANT);
      ctrl.expectOne(CINEMAS_URL).flush([NEW]);
      await p;
      expect(rap.cinema()!.id).toBe('c3');
    });

    it('người khác đăng nhập thì chờ màn cần rạp mới tải', async () => {
      const { ctrl, user } = await loaded();
      user.set(staffUser({ id: 'u2', cinemaIds: ['c3'], roles: [] }));
      TestBed.tick();
      ctrl.verify();
    });
  });

  it('cùng người thì tải một lần, đổi người thì tải lại', async () => {
    const { rap, ctrl, user } = await loaded();
    await rap.load();
    ctrl.verify();
    user.set(staffUser({ id: 'u2' }));
    const p = rap.load();
    ctrl.expectOne(TENANT_URL).flush({ ...TENANT, name: 'Rạp Hải Đăng', brandColor: null });
    ctrl.expectOne(CINEMAS_URL).flush([]);
    await p;
    expect(rap.tenant()!.name).toBe('Rạp Hải Đăng');
    expect(rap.cinema()).toBeUndefined();
    expect(brand()).toBe(''); // rạp không có màu: gỡ màu rạp trước
  });

  it('đổi người khi lượt tải cũ chưa xong: kết quả cũ về muộn bị bỏ', async () => {
    const { rap, ctrl, user } = setup();
    const old = rap.load();
    const [t1, c1] = [ctrl.expectOne(TENANT_URL), ctrl.expectOne(CINEMAS_URL)];
    user.set(staffUser({ id: 'u2' }));
    const p = rap.load();
    ctrl.expectOne(TENANT_URL).flush({ ...TENANT, name: 'Rạp Hải Đăng' });
    ctrl.expectOne(CINEMAS_URL).flush([]);
    await p;
    t1.flush(TENANT);
    c1.flush(CINEMAS);
    await old;
    expect(rap.tenant()!.name).toBe('Rạp Hải Đăng');
  });

  it('lỗi thì ném, lần sau tải lại', async () => {
    const { rap, ctrl } = setup();
    const p = rap.load();
    ctrl.expectOne(TENANT_URL).error(new ProgressEvent('error'));
    await expect(p).rejects.toMatchObject({ code: 'NETWORK' });
    ctrl.match(CINEMAS_URL);
    const again = rap.load();
    await flushRap(ctrl);
    await again;
    expect(rap.tenant()!.name).toBe('Rạp Mây Xanh');
  });

  it('theme tối đổi data-theme và màu rạp', async () => {
    const { rap } = await loaded();
    const light = brand();
    rap.theme('dark');
    expect(root.dataset['theme']).toBe('dark');
    expect(root.style.getPropertyValue('--brand')).toBe(deriveBrand('#2f80ed', 'dark').brand);
    expect(brand()).toBe(deriveBrand('#2f80ed', 'dark')['brand-ink']);
    expect(brand()).not.toBe(light);
    // vào trang khác không làm mất theme đang đặt
    await rap.load();
    expect(brand()).toBe(deriveBrand('#2f80ed', 'dark')['brand-ink']);
  });
});
