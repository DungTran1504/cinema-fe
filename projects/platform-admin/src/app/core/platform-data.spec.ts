import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, networkError, PlatformApi, PlatformOverview, ServerClock } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { Observable, of, Subject, throwError } from 'rxjs';
import { PlatformData, platformFailure } from './platform-data';
import { overview } from './platform.fixture';

const MINUTE = 60_000;

@Component({ template: '', providers: [PlatformData] })
class Shell {
  readonly data = inject(PlatformData);
}

let visibility: DocumentVisibilityState;
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('PlatformData', () => {
  let reply: () => Observable<PlatformOverview>;
  let asked: number;

  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    vi.useFakeTimers();
    asked = 0;
    reply = () => of(overview());
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  async function setup() {
    const api = {
      overview: () => {
        asked++;
        return reply();
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: PlatformApi, useValue: api },
        { provide: SessionStore, useValue: { state: signal('in') } },
      ],
    });
    const f = TestBed.createComponent(Shell);
    await vi.advanceTimersByTimeAsync(0);
    return { f, data: f.componentInstance.data };
  }

  it('hỏi ngay khi mở khung rồi mỗi 60 giây, rời khung thì thôi', async () => {
    const { f, data } = await setup();
    expect([asked, data.live.data()?.tenants.length]).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(MINUTE - 1);
    expect(asked).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toBe(2);
    f.destroy();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect([asked, vi.getTimerCount()]).toEqual([2, 0]);
  });

  describe('fresh', () => {
    it('chưa có số thì trống, có rồi thì còn mãi qua các nhịp hỏi', async () => {
      const first = new Subject<PlatformOverview>();
      reply = () => first;
      const { data } = await setup();
      expect(data.fresh()).toBeUndefined();
      first.next(overview());
      await vi.advanceTimersByTimeAsync(0);
      expect(data.fresh()).toBeDefined();
      // nhịp sau đang chờ trả lời: không nháy
      reply = () => new Subject();
      await vi.advanceTimersByTimeAsync(MINUTE + 5_000);
      expect([asked, data.fresh() !== undefined]).toEqual([2, true]);
    });

    it.each([
      ['mất mạng', networkError()],
      ['máy chủ lỗi', new ApiError(503, 'HTTP_503', 'x')],
      ['hết phiên', new ApiError(401, 'SESSION_EXPIRED', 'x')],
    ])('hỏi lại lỗi (%s) thì trống ngay từ lần đầu, số cũ vẫn giữ cho trang; hỏi được thì có lại', async (_name, error) => {
      const { data } = await setup();
      reply = () => throwError(() => error);
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect([data.fresh(), data.live.data() !== undefined]).toEqual([undefined, true]);
      reply = () => of(overview());
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect(data.fresh()).toBeDefined();
    });

    it('tab ẩn lâu rồi mở lại: trống tới khi hỏi xong', async () => {
      const { data } = await setup();
      setVisibility('hidden');
      await vi.advanceTimersByTimeAsync(60 * MINUTE);
      const later = new Subject<PlatformOverview>();
      reply = () => later;
      setVisibility('visible');
      expect([asked, data.live.status(), data.fresh()]).toEqual([2, 'ready', undefined]);
      later.next(overview());
      await vi.advanceTimersByTimeAsync(0);
      expect(data.fresh()).toBeDefined();
    });

    it('giờ máy lệch giờ server không làm số thành cũ', async () => {
      // chỉ biết lệch bao nhiêu sau khi có lời trả lời đầu tiên
      reply = () => {
        TestBed.inject(ServerClock).observe(new Date(Date.now() - 30 * MINUTE).toUTCString());
        return of(overview());
      };
      const { data } = await setup();
      expect(data.fresh()).toBeDefined();
    });
  });

  describe('chaosUrl', () => {
    it.each([
      ['http://localhost:18084/admin/chaos', 'http://localhost:18084/admin/chaos'],
      ['https://pay.x.vn/admin/chaos', 'https://pay.x.vn/admin/chaos'],
      ['javascript:alert(1)', null],
      [' JaVaScRiPt:alert(1)', null],
      ['data:text/html,<script>alert(1)</script>', null],
      ['/admin/chaos', null],
      ['', null],
    ])('%s ⇒ %s', async (url, want) => {
      reply = () => of(overview({ chaos: { url, on: true } }));
      const { data } = await setup();
      expect(data.chaosUrl()).toBe(want);
    });

    it('nút vặn tắt hẳn thì không có; hỏi lại lỗi thì giữ link đang có', async () => {
      const off = await setup();
      expect(off.data.chaosUrl()).toBeNull();
      TestBed.resetTestingModule();
      reply = () => of(overview({ chaos: { url: 'https://pay.x.vn/admin/chaos', on: false } }));
      const { data } = await setup();
      reply = () => throwError(networkError);
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect(data.chaosUrl()).toBe('https://pay.x.vn/admin/chaos');
    });
  });
});

describe('platformFailure', () => {
  it('403 nói với chủ nền tảng, không nhắc cụm hay chủ rạp', () => {
    expect(platformFailure(new ApiError(403, 'FORBIDDEN', 'x'), 'danh sách rạp')).toEqual({
      kind: 'forbidden',
      description: 'Tài khoản này không xem được danh sách rạp. Bạn đăng nhập bằng tài khoản chủ nền tảng nhé.',
    });
  });

  it('lỗi khác như mọi trang quản trị', () => {
    expect(platformFailure(networkError(), 'danh sách rạp')).toEqual({ kind: 'offline' });
    expect(platformFailure(new ApiError(503, 'HTTP_503', 'x'), 'danh sách rạp').description).toContain('khi tải danh sách rạp (mã lỗi 503)');
    expect(platformFailure(undefined, 'danh sách rạp')).toEqual({ kind: 'error' });
  });
});
