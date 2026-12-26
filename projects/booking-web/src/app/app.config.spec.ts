import { Location, ViewportScroller } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { CinemaView, MovieView, ServerClock } from '@cinema/api-client';
import { filter, firstValueFrom } from 'rxjs';
import { App } from './app';
import { appConfig } from './app.config';
import { provideFakeTenant } from './core/tenant.store.fake';

const CORE = '/api/v1/core/public';
const CINEMAS: CinemaView[] = [{ id: 'c1', name: 'Mây Xanh Quận 1', address: null, openingHours: null }];
const MOVIE: MovieView = {
  id: 'm1',
  title: 'Hành Tinh Cuối Cùng',
  durationMinutes: 128,
  ageRating: 'T13',
  genres: [],
  language: null,
  description: 'Mô tả dài đẩy Lịch chiếu xuống dưới.',
  director: null,
  castNames: null,
  posterUrl: null,
  releaseDate: null,
  status: 'NOW_SHOWING',
  version: 0,
};

describe('appConfig', () => {
  afterEach(() => vi.useRealTimers());

  it('đo độ lệch giờ server từ phản hồi API', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    TestBed.inject(HttpClient).get('/api/v1/booking/holds/h1').subscribe();
    TestBed.inject(HttpTestingController).expectOne('/api/v1/booking/holds/h1').flush({}, { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    expect(TestBed.inject(ServerClock).offsetMs).toBe(-20 * 60_000);
  });

  describe('đổi ngày / cụm không cuộn về đầu trang', () => {
    let host: HTMLElement | undefined;
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-12T03:00:00Z'));
    });
    afterEach(() => host?.remove());

    /** Chạy cả app (router thật của appConfig, cuộn 'top') ở url, chờ cuộn của lần điều hướng đầu. */
    async function run(url: string) {
      TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting(), provideLocationMocks(), provideFakeTenant()] });
      const scroll = vi.spyOn(TestBed.inject(ViewportScroller), 'scrollToPosition').mockImplementation(() => undefined);
      const router = TestBed.inject(Router);
      const appRef = TestBed.inject(ApplicationRef);
      const ctrl = TestBed.inject(HttpTestingController);
      const navEnd = () => firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      // Cuộn chạy sau NavigationEnd một nhịp setTimeout.
      const settle = async () => {
        await new Promise((r) => setTimeout(r, 10));
        await appRef.whenStable();
      };
      TestBed.inject(Location).go(url);
      const first = navEnd();
      host = document.body.appendChild(document.createElement('app-root'));
      appRef.bootstrap(App, host);
      await first;
      await settle();
      expect(scroll).toHaveBeenCalledWith([0, 0]); // trình cuộn của router đang chạy
      scroll.mockClear();
      /** Bấm chip ngày thứ 2, chờ điều hướng đồng bộ query xong. */
      const pickSecondDay = async () => {
        const chips = host!.querySelectorAll<HTMLButtonElement>('cb-date-strip button.cb-date');
        expect(chips.length).toBeGreaterThan(1);
        const done = navEnd();
        chips[1].click();
        await done;
        await settle();
        return router.url;
      };
      return { scroll, ctrl, settle, pickSecondDay };
    }

    it('màn phim', async () => {
      const { scroll, ctrl, settle, pickSecondDay } = await run('/phim/m1?ngay=2026-12-12');
      ctrl.expectOne(`${CORE}/movies/m1`).flush(MOVIE);
      ctrl.expectOne(`${CORE}/cinemas`).flush(CINEMAS);
      await settle();
      expect(await pickSecondDay()).toBe('/phim/m1?ngay=2026-12-13');
      expect(scroll).not.toHaveBeenCalled();
    });

    it('trang chủ', async () => {
      const { scroll, ctrl, settle, pickSecondDay } = await run('/?cum=c1&ngay=2026-12-12');
      ctrl.expectOne(`${CORE}/cinemas`).flush(CINEMAS);
      ctrl.expectOne(`${CORE}/movies`).flush([MOVIE]);
      await settle();
      expect(await pickSecondDay()).toBe('/?cum=c1&ngay=2026-12-13');
      expect(scroll).not.toHaveBeenCalled();
    });
  });
});
