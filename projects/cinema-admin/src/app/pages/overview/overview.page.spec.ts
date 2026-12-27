import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ReportSummary, RoomView, ShowtimeView, StaffRole } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { CINEMAS, CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { DAY, plannedShow, reportShow, room, SHOWS, summary, TOMORROW, WEEK } from './overview.fixture';
import { OverviewPage } from './overview.page';

const REPORTS = '/api/v1/booking/admin/reports';
const SUMMARY = `${REPORTS}/summary`;
const REVENUE = `${REPORTS}/revenue-7d`;
const PLANNED = '/api/v1/core/admin/showtimes';
const ROOMS = (id = 'c1') => `/api/v1/core/admin/cinemas/${id}/rooms`;
/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = '2026-12-12T12:12:00Z';
const EVERY = 15_000;

@Component({ template: '' })
class Blank {}

/** Chỉ gộp dấu cách và xuống dòng để còn thấy khoảng trắng không ngắt trước ₫. */
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const down = (r: TestRequest, status = 503) => r.flush({ code: `HTTP_${status}`, message: 'x', details: {} }, { status, statusText: 'x' });
const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

async function setup(cinemas = CINEMAS, roles: StaffRole[] = ['TENANT_OWNER']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'tong-quan', component: OverviewPage }, { path: '**', component: Blank }]),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const rap = TestBed.inject(RapStore);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
    }
  };
  const one = (url: string) => {
    const list = ctrl.match((r) => r.url === url);
    expect(list.map((r) => r.request.url)).toEqual([url]);
    return list[0];
  };
  const report = async (s: ReportSummary = summary(), week = WEEK) => {
    one(SUMMARY).flush(s);
    one(REVENUE).flush(week);
    await settle();
  };
  const extras = async (planned: ShowtimeView[] = [], rooms: RoomView[] = [], cinemaId = 'c1') => {
    one(PLANNED).flush(planned);
    one(ROOMS(cinemaId)).flush(rooms);
    await settle();
  };
  const reportFails = async (fail: (r: TestRequest) => void = down) => {
    fail(one(SUMMARY));
    ctrl.match((r) => r.url === REVENUE).forEach((r) => !r.cancelled && fail(r));
    await settle();
  };
  const goto = async (url = '/tong-quan') => {
    await harness.navigateByUrl(url);
    await settle();
  };
  const boot = async (s?: ReportSummary) => {
    await goto();
    await report(s);
    await extras();
  };
  /** Tới nhịp hỏi kế tiếp. */
  const beat = async (ms = EVERY) => {
    vi.advanceTimersByTime(ms);
    await settle();
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label);
  const card = (i: number) => text($$('cb-stat-card')[i]);
  const rows = () => $$('tbody tr').map((tr) => [...tr.querySelectorAll('td')].map(text));
  const issues = () => $$('.ad-list > li').map((li) => [text(li.querySelector('b')), text(li.querySelector('.ad-cap'))]);
  return { harness, ctrl, rap, $, $$, settle, one, report, extras, reportFails, goto, boot, beat, button, card, rows, issues };
}

describe('OverviewPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    setOnLine(true);
  });

  it('hỏi đúng cụm, đúng ngày', async () => {
    const { goto, one } = await setup();
    await goto();
    expect(one(REVENUE).request.params.toString()).toBe('cinemaId=c1');
    expect(one(SUMMARY).request.params.toString()).toBe(`cinemaId=c1&date=${DAY}`);
    expect(one(PLANNED).request.params.toString()).toBe(`cinemaId=c1&date=${TOMORROW}`);
    one(ROOMS());
  });

  it('đang tải thì có khung xương, chưa có số', async () => {
    const { goto, $, $$, button } = await setup();
    await goto();
    expect(text($('h1'))).toBe('Tổng quan');
    expect(text($('.ad-sub'))).toBe('Đang tải số liệu hôm nay…');
    expect($('[aria-busy="true"]')).not.toBeNull();
    expect($$('.cb-skel').length).toBeGreaterThan(10);
    expect($$('cb-stat-card, cb-bar-chart')).toEqual([]);
    expect(button('Xuất báo cáo')).toBeUndefined();
  });

  it('đủ 4 thẻ, biểu đồ, bảng', async () => {
    const { boot, $, $$, card, rows, button } = await setup();
    await boot();
    expect(text($('.ad-sub'))).toBe('Mây Xanh Quận 1 · Thứ Bảy, 12/12/2026 · cập nhật lúc 19:12');
    expect($$('cb-stat-card')).toHaveLength(4);
    expect(card(0)).toBe('Doanh thu hôm nay48.650.000\u00a0₫12%so với T7 tuần trước');
    expect(card(1)).toBe('Vé đã bán612Online 418Tại quầy 194');
    expect(card(2)).toContain('Tỉ lệ lấp đầy trung bình73%');
    expect(card(3)).toBe('Suất đang mở bán186 hôm nay · 12 ngày mai');
    expect(text($('cb-bar-chart h3'))).toBe('Doanh thu 7 ngày');
    expect($$('.cb-chart__xlabel').map(text).at(-1)).toBe('T7 12/12');
    expect($$('th').map(text)).toEqual(['Giờ', 'Phim', 'Phòng', 'Định dạng', 'Lấp đầy', 'Trạng thái', 'Doanh thu']);
    expect(rows()).toEqual([
      ['09:30', 'Biệt Đội Mèo MâyP', 'Phòng 4', '2D Lồng tiếng', '68% · 82/120', 'Đã đóng', '6.150.000\u00a0₫'],
      ['16:30', 'Hành Tinh Cuối CùngT13', 'Phòng 3', '2D Phụ đề', '100% · 207/207', 'Hết vé', '16.935.000\u00a0₫'],
      ['19:30', 'Hành Tinh Cuối CùngT13', 'Phòng 3', '2D Phụ đề', '48% · 99/2078 đang giữ', 'Đang bán', '8.120.000\u00a0₫'],
    ]);
    expect(text($('.cb-live'))).toBe('Trực tiếp');
    const link = $$<HTMLAnchorElement>('a').find((a) => text(a) === 'Mở lịch chiếu')!;
    expect(link.getAttribute('href')).toBe('/lich-chieu');
    expect(button('Xuất báo cáo')).toBeDefined();
    expect($('.cb-skel, [aria-busy="true"], app-stale-banner')).toBeNull();
  });

  it('suất cũ không có định dạng, phân loại tuổi', async () => {
    const { boot, rows, $ } = await setup();
    await boot(summary({ showtimes: [reportShow('19:30', 'Mùa Hè Ở Phố Cũ', 1, 1, 0, 90, { format: null, language: null, ageRating: null })] }));
    expect(rows()[0].slice(1, 4)).toEqual(['Mùa Hè Ở Phố Cũ', 'Phòng 1', '—']);
    expect(text($('table'))).not.toContain('null');
  });

  it('suất cùng giờ xếp theo phòng; hôm nay chưa có suất', async () => {
    const { boot, rows, beat, report, $ } = await setup();
    await boot(summary({ showtimes: [reportShow('19:30', 'A', 10, 0, 0, 9), reportShow('19:30', 'B', 2, 0, 0, 9)] }));
    expect(rows().map((r) => r[2])).toEqual(['Phòng 2', 'Phòng 10']);
    await beat();
    await report(summary({ showtimes: [] }));
    expect(rows()).toEqual([]);
    expect([text($('.cb-table-wrap .cb-state__title')), text($('.cb-table-wrap .cb-state__desc'))]).toEqual(['Hôm nay chưa có suất nào mở bán', 'Suất phải có giá vé mới mở bán được.']);
    expect([text($('.cb-table-wrap .cb-state a')), $('.cb-table-wrap .cb-state a')?.getAttribute('href')]).toEqual(['Xem bảng giá', '/bang-gia']);
  });

  it('sau 15 giây số đổi mà bảng không nháy khung xương', async () => {
    const { boot, beat, report, card, rows, $, $$, ctrl } = await setup();
    await boot();
    const row = $$('tbody tr')[2];
    await beat();
    expect([$('.cb-skel'), rows().length]).toEqual([null, 3]);
    await report(summary({ revenue: 48_810_000, ticketsCounter: 196, showtimes: [...SHOWS.slice(0, 2), { ...SHOWS[2], sold: 101 }] }));
    expect(card(0)).toContain('48.810.000\u00a0₫');
    expect(card(1)).toContain('Tại quầy 196');
    expect(rows()[2][4]).toContain('101/207');
    expect($$('tbody tr')[2]).toBe(row);
    expect(text($('.ad-sub'))).toContain('cập nhật lúc 19:12');
    // suất ngày mai và phòng không hỏi theo nhịp 15 giây
    ctrl.verify();
  });

  it('hỏi lỗi thì báo đang kết nối lại, dữ liệu còn; hỏi được thì hết', async () => {
    const { boot, beat, report, reportFails, card, rows, $, $$ } = await setup();
    await boot();
    await beat();
    await reportFails();
    expect(text($('.ad-head .cb-live'))).toBe('Đang kết nối lại…');
    expect(text($('.cb-live-banner'))).toBe('Đang kết nối lại… thanh lấp đầy có thể chưa mới nhất');
    expect($$('.cb-live').map(text)).not.toContain('Trực tiếp');
    expect([card(0).includes('48.650.000'), rows().length, $('app-stale-banner')]).toEqual([true, 3, null]);
    await beat();
    await report();
    expect([$('.cb-live-banner'), $$('.cb-live').map(text)]).toEqual([null, ['Trực tiếp']]);
  });

  it('mất mạng thì hiện dải giờ của bản cũ, làm mờ; Thử lại hỏi ngay', async () => {
    const { boot, beat, report, reportFails, settle, button, rows, $, $$ } = await setup();
    await boot();
    vi.setSystemTime(new Date('2026-12-12T12:12:40Z'));
    setOnLine(false);
    await settle();
    await reportFails(offline);
    expect(text($('app-stale-banner'))).toContain('Mất kết nối mạng. Số liệu bên dưới là bản lúc 19:12 và chưa tự cập nhật.');
    // dải là phần tử đầu tiên của trang
    expect($('app-overview-page')!.firstElementChild).toBe($('app-stale-banner'));
    expect([rows().length, $$('.cb-live, .cb-live-banner'), $('.is-old') !== null]).toEqual([3, [], true]);
    button('Thử lại')!.click();
    await settle();
    await report();
    expect([$('app-stale-banner'), $('.is-old')]).toEqual([null, null]);
    await beat();
    await report();
  });

  it('lần đầu server lỗi, lỗi ba lần liền vẫn không gọi là mất mạng', async () => {
    const { goto, beat, report, reportFails, extras, settle, button, card, $ } = await setup();
    await goto();
    await extras();
    await reportFails();
    expect(text($('.cb-state__title'))).toBe('Không tải được dữ liệu');
    expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải số liệu (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
    expect(text($('.ad-sub'))).toBe('Mây Xanh Quận 1 · hôm nay');
    for (let i = 0; i < 2; i++) {
      await beat();
      expect($('.cb-skel')).toBeNull();
      await reportFails();
    }
    expect(text($('.cb-state__title'))).toBe('Không tải được dữ liệu');
    button('Thử lại')!.click();
    await settle();
    await report();
    expect(card(0)).toContain('48.650.000');
  });

  it('lần đầu mất mạng; bị thu quyền ở cụm', async () => {
    const { goto, beat, reportFails, $ } = await setup();
    await goto();
    await reportFails(offline);
    expect(text($('.cb-state__title'))).toBe('Mất kết nối mạng');
    await beat();
    await reportFails((r) => down(r, 403));
    expect(text($('.cb-state__title'))).toBe('Bạn không có quyền xem trang này');
  });

  it('rạp chưa có cụm', async () => {
    const { goto, ctrl, $ } = await setup([]);
    await goto();
    expect(text($('.cb-state__title'))).toBe('Rạp chưa có cụm nào');
    expect(text($('.cb-state__desc'))).toBe('Thêm cụm rạp và phòng chiếu trước khi xếp lịch.');
    expect($('.cb-skel')).toBeNull();
    expect(text($('.cb-state a[href="/cum-rap"]'))).toBe('Thêm cụm rạp');
    ctrl.verify();
  });

  it('rạp chưa có cụm: quản lý cụm không có nút thêm', async () => {
    const { goto, $ } = await setup([], ['CINEMA_MANAGER']);
    await goto();
    expect([text($('.cb-state__title')), $('.cb-state a')]).toEqual(['Rạp chưa có cụm nào', null]);
  });

  it('đổi cụm thì gọi lại theo cụm mới, bỏ số và việc của cụm cũ dù về muộn', async () => {
    const { goto, report, extras, rap, settle, one, issues, card, $ } = await setup();
    await goto();
    await report();
    const late = [one(PLANNED), one(ROOMS())];
    rap.selectCinema('c2');
    await settle();
    expect($('cb-stat-card')).toBeNull();
    late[0].flush([plannedShow('a', 'DRAFT')]);
    late[1].flush([room('Phòng 3', 'F1')]);
    await settle();
    const s = one(SUMMARY);
    expect(s.request.params.get('cinemaId')).toBe('c2');
    s.flush(summary({ revenue: 1_000_000 }));
    one(REVENUE).flush(WEEK);
    await settle();
    expect(card(0)).toContain('1.000.000');
    expect(text($('.ad-sub'))).toContain('Mây Xanh Thủ Đức · ');
    expect(issues()).toEqual([]);
    await extras([plannedShow('b', 'DRAFT'), plannedShow('c', 'DRAFT')], [], 'c2');
    expect(issues().map((i) => i[0])).toEqual(['2 suất ngày mai còn ở Nháp']);
  });

  it('Cần chú ý: đủ ba loại việc, việc nào cũng có link', async () => {
    const { goto, report, extras, issues, $, $$ } = await setup();
    await goto();
    await report(summary({ noSeat: { orders: 1, pending: 0, amount: 190_000, pendingAmount: 0, latestCode: '8F2KQ' } }));
    await extras([plannedShow('a', 'DRAFT')], [{ ...room('Phòng 3', 'F1', 'H18'), id: 'r3' }]);
    expect(issues()).toEqual([
      ['1 đơn không giữ được ghế', 'Đã hoàn tự động 190.000\u00a0₫ cho khách · 8F2KQ'],
      ['1 suất ngày mai còn ở Nháp', 'Khách chưa thấy các suất này trên trang bán vé'],
      ['Phòng 3 có 2 ghế hỏng', 'F1 và H18 đang khóa, không bán'],
    ]);
    expect(text($('section[aria-labelledby="attn"] .cb-badge'))).toBe('3 việc');
    expect($$('.ad-list a').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Xem', '/don-hang?tim=8F2KQ'], ['Mở bán', `/lich-chieu?ngay=${TOMORROW}`], ['Sửa', '/cum-rap/phong/r3']]);
  });

  it('không có việc nào', async () => {
    const { boot, $ } = await setup();
    await boot();
    const s = $('section[aria-labelledby="attn"]')!;
    expect(text(s)).toBe('Cần chú ý Không có việc nào cần xử lý');
  });

  it('một phần lỗi thì chỉ ẩn mục đó, không báo "không có việc"; nhịp sau hỏi lại', async () => {
    const { goto, report, one, settle, beat, issues, $ } = await setup();
    await goto();
    await report();
    one(PLANNED).flush([]);
    down(one(ROOMS()));
    await settle();
    expect(issues()).toEqual([]);
    expect(text($('section[aria-labelledby="attn"]'))).not.toContain('Không có việc nào');
    expect($('.cb-live-banner, .cb-error')).toBeNull();
    await beat();
    await report();
    one(ROOMS()).flush([room('Phòng 3', 'F1')]);
    await settle();
    expect(issues().map((i) => i[0])).toEqual(['Phòng 3 có 1 ghế hỏng']);
  });

  it('qua 0 giờ thì tự sang ngày mới', async () => {
    vi.setSystemTime(new Date('2026-12-12T16:59:50Z'));
    const { boot, beat, one, settle, $ } = await setup();
    await boot();
    await beat();
    const s = one(SUMMARY);
    expect(s.request.params.get('date')).toBe(TOMORROW);
    expect(one(PLANNED).request.params.get('date')).toBe('2026-12-14');
    s.flush(summary({ showtimes: [] }));
    one(REVENUE).flush([...WEEK.slice(1), { date: TOMORROW, revenue: 0, online: 0, counter: 0 }]);
    await settle();
    expect(text($('.ad-sub'))).toContain('Chủ Nhật, 13/12/2026');
  });

  it('hỏi đúng lúc 0 giờ: số trong ngày và 7 ngày vẫn cùng một ngày', async () => {
    const { goto, extras, one, settle, card, $, issues } = await setup();
    await goto();
    await extras([plannedShow('a', 'DRAFT')]);
    one(SUMMARY).flush(summary());
    one(REVENUE).flush([...WEEK.slice(1), { date: TOMORROW, revenue: 75_000, online: 0, counter: 75_000 }]);
    await settle();
    const again = one(SUMMARY);
    expect(again.request.params.get('date')).toBe(TOMORROW);
    again.flush(summary({ revenue: 75_000 }));
    await settle();
    expect(card(0)).toContain('75.000\u00a0₫');
    expect(text($('.ad-sub'))).toContain('Chủ Nhật, 13/12/2026');
    // danh sách nháp đang có là của 13/12, không phải "ngày mai" của 13/12
    expect(issues()).toEqual([]);
  });

  it('Xuất báo cáo tải CSV của số đang hiện', async () => {
    const { boot, button } = await setup();
    await boot();
    let blob: Blob | undefined;
    const names: string[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => ((blob = b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(`${this.getAttribute('href')} ${this.download}`);
    });
    button('Xuất báo cáo')!.click();
    expect(names).toEqual(['blob:x Báo cáo Mây Xanh Quận 1 2026-12-12.csv']);
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blob!.text()).toContain('Doanh thu,48650000');
  });

  it('rời trang thì thôi hỏi', async () => {
    const { boot, goto, beat, ctrl } = await setup();
    await boot();
    await goto('/khac');
    expect(vi.getTimerCount()).toBe(0);
    await beat();
    ctrl.verify();
  });
});
