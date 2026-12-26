import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DsPage } from './ds.page';

// jsdom không có ResizeObserver (SeatMap dùng để đo khung).
beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {
      return;
    }
    unobserve() {
      return;
    }
    disconnect() {
      return;
    }
  };
});

describe('DsPage', () => {
  const render = () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(DsPage);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };

  it('trang /_ds vẽ đủ nhóm', () => {
    const el = render();
    const need = ['svg.cb-icon', '.cb-btn', '.cb-field', '.cb-select', '.cb-switch', '.cb-tabs', '.cb-badge', '.cb-rating', '.cb-skel', '.cb-state', '.cb-dialog', '.cb-drawer', '.cb-sheet', '.cb-toast', '.cb-brand-scope'];
    expect(need.filter((s) => !el.querySelector(s))).toEqual([]);
  });

  it('có sơ đồ ghế và thanh tóm tắt', () => {
    const el = render();
    const need = ['.cb-seatmap', '.cb-summary', '.cb-timer', '.cb-legend', '.cb-live', '.cb-live-banner'];
    expect(need.filter((s) => !el.querySelector(s))).toEqual([]);
    const map = el.querySelector('app-ds-seats .cb-seatmap')!;
    expect(map.querySelector('.cb-seatmap__grid')!.getAttribute('aria-label')).toContain('Phòng 3');
    expect(el.querySelector('app-ds-seats .cb-summary .cb-summary__v')!.textContent).toBe('F7, F8');
  });

  it('trình vẽ: bấm ô trống thành ghế, bấm ghế thành ô trống', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(DsPage);
    f.detectChanges();
    const map = (f.nativeElement as HTMLElement).querySelector('app-ds-editor .cb-seatmap--editor')!;
    const click = (sel: string) => {
      map.querySelector<HTMLElement>(sel)!.click();
      f.detectChanges();
    };
    click('[data-cell="A:4"]');
    expect([map.querySelector('[data-cell="A:4"]'), !!map.querySelector('[data-seat="A:4"]')]).toEqual([null, true]);
    click('.cb-seat--couple');
    expect([!!map.querySelector('[data-cell="D:0"]'), !!map.querySelector('[data-cell="D:1"]')]).toEqual([true, true]);
  });

  it('mục vé điện tử', () => {
    const el = render();
    const sec = [...el.querySelectorAll('section')].find((s) => s.querySelector('.cbd-label')?.textContent?.trim() === 'Vé điện tử')!;
    expect(sec).toBeDefined();
    expect(sec.querySelectorAll('cb-ticket-card').length).toBe(2);
    expect(sec.querySelector('.cb-ticket__dots')!.getAttribute('aria-label')).toBe('Vé 1 trên 2');
  });

  it('nhóm duyệt phim', () => {
    const el = render();
    const need = ['.cb-date-strip', '.cb-showtime', '.cb-poster', '.cb-logo', '.cb-movie'];
    expect(need.filter((s) => !el.querySelector(s))).toEqual([]);
  });

  it('nhóm quản trị trên nền sáng', () => {
    const el = render();
    const sec = el.querySelector('app-ds-admin')!;
    const need = ['.cb-stat', '.cb-chart', '.cb-table tbody .cb-occ', '.cb-table .cb-skel', '.cb-table-scroll .cb-state'];
    expect(need.filter((s) => !sec?.querySelector(s))).toEqual([]);
    expect(sec.querySelector('.cb-stat')!.closest('[data-theme]')!.getAttribute('data-theme')).toBe('light');
    expect(el.querySelector('.ad')).toBeNull();
    expect([...sec.querySelectorAll('.cb-stat__label')].map((s) => s.textContent!.trim())).toEqual(['Doanh thu hôm nay', 'Vé đã bán', 'Tỉ lệ lấp đầy trung bình', 'Suất đang mở bán']);
  });

  it('lịch chiếu theo phòng: bấm suất nháp thì chọn, bấm chỗ trống thì báo giờ', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(DsPage);
    f.detectChanges();
    const tl = (f.nativeElement as HTMLElement).querySelector('app-ds-admin .cb-tl')!;
    const selected = () => tl.querySelectorAll('.cb-tl__show--selected').length;
    expect([tl.querySelectorAll('.cb-tl__room').length, tl.querySelectorAll('.cb-tl__show').length, selected()]).toEqual([5, 25, 3]);
    tl.querySelector<HTMLElement>('.cb-tl__show--selected')!.click();
    tl.querySelector<HTMLElement>('.cb-tl__show--on_sale')!.click();
    f.detectChanges();
    expect(selected()).toBe(2);
    tl.querySelector('.cb-tl__lane')!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 30 }));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('app-ds-admin output')!.textContent).toContain('Phòng 1 lúc 08:30');
  });
});
