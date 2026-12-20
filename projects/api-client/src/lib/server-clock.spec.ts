import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ServerClock, serverTimeInterceptor } from './server-clock';

const MIN = 60_000;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([serverTimeInterceptor])), provideHttpClientTesting()] });
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), clock: TestBed.inject(ServerClock) };
}

describe('ServerClock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z')); // máy nhanh 20 phút
  });
  afterEach(() => vi.useRealTimers());

  it('mặc định không lệch', () => {
    const { clock } = setup();
    expect(clock.offsetMs).toBe(0);
    expect(clock.toClientMs('2026-12-12T12:40:00Z')).toBe(Date.parse('2026-12-12T12:40:00Z'));
  });

  it('đo độ lệch từ header Date của phản hồi /api/', () => {
    const { http, ctrl, clock } = setup();
    http.get('/api/v1/booking/holds/h1').subscribe();
    ctrl.expectOne('/api/v1/booking/holds/h1').flush({}, { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    expect(clock.offsetMs).toBe(-20 * MIN);
    expect(clock.toClientMs('2026-12-12T12:40:00Z')).toBe(Date.now() + 10 * MIN);
  });

  it('header Date thiếu hoặc hỏng thì giữ độ lệch cũ', () => {
    const { http, ctrl, clock } = setup();
    http.get('/api/v1/core/public/cinemas').subscribe();
    ctrl.expectOne('/api/v1/core/public/cinemas').flush([], { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    for (const headers of [{ Date: 'không phải ngày' }, {}] as Record<string, string>[]) {
      http.get('/api/v1/core/public/cinemas').subscribe();
      ctrl.expectOne('/api/v1/core/public/cinemas').flush([], { headers });
      expect(clock.offsetMs).toBe(-20 * MIN);
    }
  });

  it('lệch dưới 2 giây coi là nhiễu (Date chỉ tới giây) ⇒ không chỉnh', () => {
    const { http, ctrl, clock } = setup();
    vi.setSystemTime(new Date('2026-12-12T12:30:00.900Z'));
    http.get('/api/v1/booking/holds/h1').subscribe();
    ctrl.expectOne('/api/v1/booking/holds/h1').flush({}, { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    expect(clock.offsetMs).toBe(0);
  });

  it('bỏ qua phản hồi ngoài /api/', () => {
    const { http, ctrl, clock } = setup();
    http.get('/assets/x.json').subscribe();
    ctrl.expectOne('/assets/x.json').flush({}, { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    expect(clock.offsetMs).toBe(0);
  });
});
