import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MovieStats, MovieView } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { CINEMAS, CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { movie, MOVIES, stat, STATS } from './movies.fixture';
import { MoviesPage } from './movies.page';

const LIST = '/api/v1/core/admin/movies';
const COUNTS = `${LIST}/stats`;
/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = '2026-12-12T12:12:00Z';
const EVERY = 60_000;

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const down = (r: TestRequest, status = 503) => r.flush({ code: `HTTP_${status}`, message: 'x', details: {} }, { status, statusText: 'x' });
const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

async function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: 'phim', component: MoviesPage }, { path: '**', component: Blank }]), provideHttpClient(), provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
  await login;
  const rap = TestBed.inject(RapStore).load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
  await rap;

  const root = harness.fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
    }
  };
  /** Lời gọi đang chờ của `url`, phải có đúng một. */
  const one = (url: string) => {
    const list = ctrl.match((r) => r.url === url);
    expect(list.map((r) => r.request.url)).toEqual([url]);
    return list[0];
  };
  const reply = async (movies: MovieView[] = MOVIES, stats: MovieStats[] = STATS) => {
    one(LIST).flush(movies);
    one(COUNTS).flush(stats);
    await settle();
  };
  const goto = async () => {
    await harness.navigateByUrl('/phim');
    await settle();
  };
  const boot = async (movies?: MovieView[], stats?: MovieStats[]) => {
    await goto();
    await reply(movies, stats);
  };
  const beat = async () => {
    vi.advanceTimersByTime(EVERY);
    await settle();
  };
  const tab = async (label: string) => {
    $$<HTMLButtonElement>('[role="tab"]').find((b) => text(b).startsWith(label))!.click();
    await settle();
  };
  const find = async (value: string) => {
    const input = $<HTMLInputElement>('input[aria-label="Tìm phim"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const rate = async (value: string) => {
    const select = $<HTMLSelectElement>('select[aria-label="Phân loại tuổi"]')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await settle();
  };
  const tabs = () => $$('[role="tab"]').map(text);
  const titles = () => $$('tbody b').map(text);
  const cells = (i: number) => [...$$('tbody tr')[i].querySelectorAll('td')];
  const week = () => $$('tbody tr').map((tr) => text(tr.querySelectorAll('td')[4]));
  const links = (label: string) => $$<HTMLAnchorElement>('a').filter((a) => text(a) === label);
  return { $, $$, settle, one, reply, goto, boot, beat, tab, find, rate, tabs, titles, cells, week, links };
}

describe('MoviesPage', () => {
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
    setOnLine(true);
  });

  it('đủ cột, nhãn, link như bản thiết kế', async () => {
    const { boot, $, $$, tabs, titles, cells, week, links } = await setup();
    await boot();
    expect([text($('h1')), text($('.ad-sub'))]).toEqual(['Phim', 'Danh sách phim dùng chung cho mọi cụm của Rạp Mây Xanh.']);
    expect(links('Thêm phim').map((a) => a.getAttribute('href'))).toEqual(['/phim/moi']);
    expect($('[role="tablist"]')!.getAttribute('aria-label')).toBe('Lọc theo trạng thái');
    expect(tabs()).toEqual(['Tất cả 6', 'Đang chiếu 4', 'Sắp chiếu 1', 'Ngừng chiếu 1']);
    expect($<HTMLInputElement>('input[aria-label="Tìm phim"]')!.placeholder).toBe('Tìm theo tên phim');
    expect($$('select[aria-label="Phân loại tuổi"] option').map(text)).toEqual(['Mọi phân loại', 'P', 'K', 'T13', 'T16', 'T18']);
    expect(text($('caption'))).toBe('Danh sách phim');
    expect($$('th').map(text)).toEqual(['Phim', 'Phân loại', 'Thời lượng', 'Khởi chiếu', 'Suất tuần này', 'Trạng thái', 'Thao tác']);
    expect($('th .cb-sr')).not.toBeNull();
    expect(titles()).toEqual(['Hành Tinh Cuối Cùng', 'Mùa Hè Ở Phố Cũ', 'Bóng Đêm Thứ Bảy', 'Biệt Đội Mèo Mây', 'Cuộc Đua Cuối Năm', 'Gió Qua Đồi Cát']);
    const [title, rating, ...rest] = cells(0);
    expect(text(title.querySelector('.ad-cap'))).toBe('Khoa học viễn tưởng · Tiếng Anh · Phụ đề');
    expect(title.querySelector('.cb-poster')!.getAttribute('aria-label')).toBe('Poster Hành Tinh Cuối Cùng');
    expect(rating.querySelector('.cb-rating')!.getAttribute('aria-label')).toBe('Phân loại T13');
    expect(rest.map(text)).toEqual(['2 giờ 8 phút', '28/11/2026', '46', 'Đang chiếu', 'Sửa']);
    const edit = rest.at(-1)!.querySelector('a')!;
    expect([edit.getAttribute('href'), edit.getAttribute('aria-label')]).toEqual(['/phim/m1', 'Sửa Hành Tinh Cuối Cùng']);
    // m5 có dòng 0/0/0, m6 không có dòng
    expect(week()).toEqual(['46', '22', '18', '24', '—', '—']);
    expect($$('tbody .cb-badge').map(text).slice(-2)).toEqual(['Sắp chiếu', 'Ngừng chiếu']);
  });

  it('đang tải thì có khung xương, chưa có số', async () => {
    const { goto, $, $$, links } = await setup();
    await goto();
    expect([text($('h1')), links('Thêm phim').length]).toEqual(['Phim', 1]);
    expect($('[aria-busy="true"]')).not.toBeNull();
    expect($$('.cb-skel').length).toBeGreaterThan(10);
    expect($$('[role="tab"], .cb-state')).toEqual([]);
  });

  it('lọc theo tab, bằng chuột và mũi tên; tab trống', async () => {
    const { boot, tab, tabs, titles, settle, $ } = await setup();
    await boot(MOVIES.filter((m) => m.status !== 'STOPPED'));
    await tab('Đang chiếu');
    expect(titles()).toHaveLength(4);
    $('[role="tab"][aria-selected="true"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect([titles(), text(document.activeElement)]).toEqual([['Cuộc Đua Cuối Năm'], 'Sắp chiếu 1']);
    await tab('Ngừng chiếu');
    expect([titles(), text($('.cb-table-wrap .cb-state__title'))]).toEqual([[], 'Không có phim nào ở mục này']);
    expect(tabs()).toEqual(['Tất cả 5', 'Đang chiếu 4', 'Sắp chiếu 1', 'Ngừng chiếu 0']);
  });

  it('tìm không dấu, lọc phân loại, cả ba cùng lúc; số đếm trên tab giữ nguyên', async () => {
    const { boot, tab, tabs, find, rate, titles, $ } = await setup();
    await boot();
    const counts = tabs();
    await find('mua he');
    expect(titles()).toEqual(['Mùa Hè Ở Phố Cũ']);
    await find('');
    await rate('T16');
    expect(titles()).toEqual(['Cuộc Đua Cuối Năm', 'Gió Qua Đồi Cát']);
    await find('cuoi');
    await tab('Sắp chiếu');
    expect(titles()).toEqual(['Cuộc Đua Cuối Năm']);
    await tab('Đang chiếu');
    expect([titles(), text($('.cb-state__title'))]).toEqual([[], 'Không có phim nào ở mục này']);
    await rate('all');
    expect(titles()).toEqual(['Hành Tinh Cuối Cùng']);
    expect(tabs()).toEqual(counts);
  });

  it('số suất chưa về hoặc lỗi thì hiện —, danh sách vẫn dùng được; nhịp sau có số', async () => {
    const { goto, one, settle, find, titles, week, beat, reply, $ } = await setup();
    await goto();
    one(LIST).flush(MOVIES);
    await settle();
    expect([titles().length, week()[0]]).toEqual([6, '—']);
    down(one(COUNTS));
    await settle();
    expect(week()).toEqual(['—', '—', '—', '—', '—', '—']);
    expect($('.cb-live, .cb-state, app-stale-banner')).toBeNull();
    await find('meo');
    expect(titles()).toEqual(['Biệt Đội Mèo Mây']);
    await beat();
    await reply();
    expect(week()).toEqual(['24']);
  });

  it('riêng số suất lỗi thì bỏ số cũ; cả trang mất kết nối thì giữ, vì đã báo là bản cũ', async () => {
    const { boot, beat, one, settle, week, $ } = await setup();
    await boot();
    await beat();
    one(LIST).flush(MOVIES);
    down(one(COUNTS));
    await settle();
    expect(week()[0]).toBe('—');
    await beat();
    one(LIST).flush(MOVIES);
    one(COUNTS).flush([stat('m1', 47)]);
    await settle();
    expect(week()[0]).toBe('47');
    await beat();
    down(one(LIST));
    down(one(COUNTS));
    await settle();
    expect([week()[0], text($('.ad-head .cb-live'))]).toEqual(['47', 'Đang kết nối lại…']);
  });

  it('phim thiếu ngày, thể loại, ngôn ngữ, poster', async () => {
    const { boot, cells, $ } = await setup();
    await boot([movie('x', 'Phim Trống', { genres: [], language: null, releaseDate: null })], []);
    const [title, , ...rest] = cells(0);
    expect([text(title), title.querySelector('.ad-cap')]).toEqual(['Phim Trống', null]);
    expect(title.querySelector('.cb-poster svg')).not.toBeNull();
    expect(rest.map(text)).toEqual(['1 giờ 40 phút', '—', '—', 'Đang chiếu', 'Sửa']);
    expect(text($('table'))).not.toMatch(/null|undefined/);
  });

  it('có poster thì hiện ảnh', async () => {
    const { boot, $ } = await setup();
    await boot([movie('x', 'X', { posterUrl: '/api/v1/core/public/media/a' })]);
    expect($<HTMLImageElement>('.cb-poster img')!.getAttribute('src')).toBe('/api/v1/core/public/media/a');
  });

  it('60 giây hỏi lại một lần: có phim mới, bộ lọc giữ nguyên, không nháy khung xương', async () => {
    const { boot, beat, tab, find, rate, reply, tabs, titles, $, $$ } = await setup();
    await boot();
    await tab('Đang chiếu');
    await rate('P');
    await find('m');
    expect(titles()).toEqual(['Mùa Hè Ở Phố Cũ', 'Biệt Đội Mèo Mây']);
    const row = $$('tbody tr')[0];
    await beat();
    expect([$('.cb-skel'), titles().length]).toEqual([null, 2]);
    await reply([movie('m7', 'Mưa Đầu Mùa'), ...MOVIES]);
    expect(titles()).toEqual(['Mưa Đầu Mùa', 'Mùa Hè Ở Phố Cũ', 'Biệt Đội Mèo Mây']);
    expect($$('tbody tr')[1]).toBe(row);
    expect(tabs()[1]).toBe('Đang chiếu 5');
    expect($('[aria-selected="true"]')!.textContent).toContain('Đang chiếu');
    expect([$<HTMLInputElement>('input[aria-label="Tìm phim"]')!.value, $<HTMLSelectElement>('select[aria-label="Phân loại tuổi"]')!.value]).toEqual(['m', 'P']);
  });

  it('rạp chưa có phim', async () => {
    const { boot, $, $$, links } = await setup();
    await boot([], []);
    expect(text($('.cb-state__title'))).toBe('Rạp chưa có phim nào');
    expect(links('Thêm phim').map((a) => [a.getAttribute('href'), !!a.closest('.cb-state')])).toEqual([['/phim/moi', false], ['/phim/moi', true]]);
    expect($$('table, [role="tab"]')).toEqual([]);
  });

  it('lần đầu lỗi thì có Thử lại', async () => {
    const { goto, one, settle, reply, titles, $, $$ } = await setup();
    await goto();
    down(one(LIST));
    down(one(COUNTS));
    await settle();
    expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải danh sách phim (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
    $$('button').find((b) => text(b) === 'Thử lại')!.click();
    await settle();
    await reply();
    expect([titles().length, $('.cb-state')]).toEqual([6, null]);
  });

  it('mất mạng thì hiện dải giờ của bản cũ, làm mờ, vẫn lọc được', async () => {
    const { boot, one, settle, find, titles, reply, week, $, $$ } = await setup();
    await boot();
    setOnLine(false);
    await settle();
    offline(one(LIST));
    offline(one(COUNTS));
    await settle();
    expect(text($('app-stale-banner'))).toContain('Số liệu bên dưới là bản lúc 19:12 và chưa tự cập nhật.');
    expect($('app-movies-page')!.firstElementChild).toBe($('app-stale-banner'));
    await find('hanh tinh');
    expect([titles(), week(), $('.is-old') !== null]).toEqual([['Hành Tinh Cuối Cùng'], ['46'], true]);
    $$('button').find((b) => text(b) === 'Thử lại')!.click();
    await settle();
    await reply();
    expect([$('app-stale-banner'), $('.is-old'), week()]).toEqual([null, null, ['46']]);
  });
});
