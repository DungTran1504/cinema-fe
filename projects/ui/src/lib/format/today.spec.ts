import { TestBed } from '@angular/core/testing';
import { TodayService } from './today';

describe('TodayService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('qua nửa đêm VN thì đổi ngày', () => {
    vi.setSystemTime(new Date('2026-12-12T16:59:00Z'));
    const svc = TestBed.inject(TodayService);
    expect(svc.today().toISOString()).toBe('2026-12-11T17:00:00.000Z');
    vi.advanceTimersByTime(61_000);
    expect(svc.today().toISOString()).toBe('2026-12-12T17:00:00.000Z');
  });

  it('tab hiện lại thì tính lại', () => {
    vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
    const svc = TestBed.inject(TodayService);
    expect(svc.today().toISOString()).toBe('2026-12-11T17:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(svc.today().toISOString()).toBe('2026-12-13T17:00:00.000Z');
  });
});
