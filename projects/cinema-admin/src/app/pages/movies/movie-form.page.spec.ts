import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MovieInput, MovieStats, MovieView, StaffRole } from '@cinema/api-client';
import { IMAGE_SIZE, ImageSize, SessionStore, UnsavedChanges } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { MovieFormPage } from './movie-form.page';
import { movie } from './movies.fixture';

const LIST = '/api/v1/core/admin/movies';
const STATS = `${LIST}/stats`;
const MEDIA = '/api/v1/core/admin/media';
const media = (id: string) => `/api/v1/core/public/media/${id}`;

@Component({ template: '<h1>Danh sách</h1>' })
class Blank {}

/** Phim của d4-MovieForm. */
const RACE = movie('m5', 'Cuộc Đua Cuối Năm', {
  durationMinutes: 115, ageRating: 'T16', genres: ['Hành động'], language: 'Tiếng Anh · Phụ đề', director: 'Phan Quốc Bảo', castNames: 'Trịnh Gia Huy, Lê Ngọc Mai',
  description: 'Đêm 31/12, năm tay đua nhận cùng một lời mời.', posterUrl: media('cu'), releaseDate: '2026-12-19', status: 'COMING_SOON', version: 2,
});
const OTHER = movie('m2', 'Mùa Hè Ở Phố Cũ', { status: 'NOW_SHOWING', genres: ['Tâm lý, gia đình'], language: 'Tiếng Anh · phụ đề / lồng tiếng Việt' });
const stats = (movieId: string, upcomingShows: number, onSaleShows: number): MovieStats => ({ movieId, weekShows: 0, upcomingShows, onSaleShows });
/** Phim server trả về sau khi nhận `body`. */
const stored = (id: string, body: MovieInput, version = 0): MovieView => ({ ...structuredClone(body), genres: [...body.genres], id, version });
const LOST = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
const MOVED = 'Phim này vừa được người khác sửa.';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code: string, details: object = {}, message = 'x') => r.flush({ code, message, details }, { status, statusText: 'x' });
const changed = (r: TestRequest) => refuse(r, 409, 'MOVIE_CHANGED', {}, 'Phim này vừa được người khác sửa');
const image = (name: string, type = 'image/png') => new File(['x'], name, { type });

async function setup(size: ImageSize = async () => ({ w: 800, h: 1200 }), roles: StaffRole[] = ['TENANT_OWNER']) {
  // Route thật của app, chỉ thay phần tải lazy và guard đăng nhập.
  const pages = routes.flatMap((r) => r.children ?? []).filter((r) => r.path!.startsWith('phim'));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        pages.map((r) => ({ ...r, loadComponent: undefined, canActivate: [], component: r.path === 'phim' ? Blank : MovieFormPage })),
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: IMAGE_SIZE, useValue: size },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const unsaved = TestBed.inject(UnsavedChanges);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
  await login;

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r));
      harness.fixture.detectChanges();
    }
  };
  const one = (method: string, url: string) => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => `${method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  const reply = async (r: TestRequest, body: object) => {
    r.flush(body);
    await settle();
  };
  /** Mất phản hồi, từ chối… rồi chờ vẽ lại. */
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  const button = (label: string) => $$<HTMLButtonElement>('button, a').find((b) => text(b) === label)!;
  const click = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled ?? false]).toEqual([label, false]);
    b.focus();
    b.click();
    await settle();
  };
  const field = (label: string) => $$('.cb-field').find((f) => text(f.querySelector('label')).replace('*', '') === label)!;
  const control = (label: string) => field(label).querySelector<HTMLInputElement & HTMLSelectElement>('input, select, textarea')!;
  const hint = (label: string) => text(field(label).querySelector('.cb-field__hint'));
  const type = async (label: string, value: string, done = true) => {
    const el = control(label);
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (done) el.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  const radio = (code: string) => $$<HTMLButtonElement>('[role="radio"]').find((r) => text(r).startsWith(code))!;
  const checked = () => $$('[role="radio"][aria-checked="true"]').map((r) => text(r).split(' ')[0]);
  const pick = async (file: File) => {
    const input = $<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const poster = () => $<HTMLImageElement>('.cb-poster img')?.getAttribute('src') ?? null;
  const banner = () => text($('.ad-banner--danger'));
  const errors = () => $$('.cb-field--error').map((f) => [text(f.querySelector('label')).replace('*', ''), text(f.querySelector('.cb-field__hint'))]);
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const save = () => click('Lưu thay đổi');
  const go = async (url: string) => {
    void harness.navigateByUrl(url);
    await settle();
  };
  const edit = async (list = [OTHER, RACE], counts: MovieStats[] = [], id = 'm5') => {
    await go(`/phim/${id}`);
    one('GET', LIST).flush(list);
    await reply(one('GET', STATS), counts);
  };
  /** Form thêm phim đã điền đủ để lưu. */
  const add = async (list = [OTHER]) => {
    await go('/phim/moi');
    await type('Tên phim', 'Thử 6b');
    await type('Thời lượng', '90');
    await save();
    await reply(one('GET', LIST), list);
  };
  return {
    ctrl, router, unsaved, harness, $, $$, settle, one, reply, after, button, click, field, control, hint, type, radio, checked, pick, poster, banner, errors, toasts, save, go, edit, add,
  };
}

describe('MovieFormPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  describe('thêm phim', () => {
    it('form trống: Sắp chiếu, P, đủ nhãn như bản thiết kế', async () => {
      const { go, $, $$, ctrl, control, hint, checked, button, unsaved } = await setup();
      await go('/phim/moi');
      ctrl.verify();
      expect([text($('h1')), $('.ad-head .cb-badge')]).toEqual(['Thêm phim', null]);
      expect([button('Phim'), button('Hủy')].map((a) => a.getAttribute('href'))).toEqual(['/phim', '/phim']);
      expect($$('.cb-field__label').map(text)).toEqual(['Tên phim*', 'Trạng thái', 'Thời lượng', 'Ngày khởi chiếu', 'Ngôn ngữ', 'Thể loại', 'Đạo diễn', 'Diễn viên', 'Mô tả']);
      expect([text(control('Trạng thái').selectedOptions[0]), text(control('Ngôn ngữ').selectedOptions[0]), checked()]).toEqual(['Sắp chiếu', 'Chưa chọn', ['P']]);
      expect([...control('Trạng thái').options].map(text)).toEqual(['Đang chiếu', 'Sắp chiếu', 'Ngừng chiếu']);
      expect([hint('Thể loại'), hint('Mô tả'), control('Tên phim').maxLength]).toEqual(['Cách nhau bằng dấu phẩy', 'Hiện trên trang chi tiết phim, nên dưới 400 ký tự', 120]);
      expect(text($('section[aria-label="Poster"]'))).toContain('JPG, PNG hoặc WebP, tỉ lệ 2:3, tối thiểu 600 × 900 px, tối đa 2 MB.');
      expect($$('.cb-field--error, .ad-banner--danger')).toEqual([]);
      expect(await unsaved.confirm()).toBe(true);
    });

    it('đủ ô thì gửi đúng thân, về danh sách, báo đã lưu', async () => {
      const { go, type, radio, settle, save, one, reply, hint, pick, router, toasts, unsaved, ctrl } = await setup();
      await go('/phim/moi');
      await type('Tên phim', '  Thử 6b ');
      await type('Trạng thái', 'NOW_SHOWING');
      await type('Thời lượng', '115');
      expect(hint('Thời lượng')).toBe('1 giờ 55 phút');
      await type('Ngày khởi chiếu', '1/2/2027');
      await type('Ngôn ngữ', 'Lồng tiếng Việt');
      radio('T18').click();
      await type('Thể loại', 'Hành động, , hành động ,Tâm lý');
      await type('Đạo diễn', 'An');
      await type('Diễn viên', 'Bình, Chi');
      await type('Mô tả', 'Dòng một\nDòng hai');
      await pick(image('a.png'));
      await reply(one('POST', MEDIA), { id: 'moi', url: media('moi') });
      await save();
      await reply(one('GET', LIST), [OTHER]);
      const r = one('POST', LIST);
      expect(r.request.body).toEqual({
        title: 'Thử 6b', status: 'NOW_SHOWING', durationMinutes: 115, releaseDate: '2027-02-01', language: 'Lồng tiếng Việt', ageRating: 'T18',
        genres: ['Hành động', 'Tâm lý'], director: 'An', castNames: 'Bình, Chi', description: 'Dòng một\nDòng hai', posterUrl: media('moi'),
      });
      const asked = vi.spyOn(unsaved, 'confirm');
      await reply(r, stored('n1', r.request.body));
      await settle();
      expect([router.url, toasts(), unsaved.asking()]).toEqual(['/phim', ['Đã lưu Thử 6b'], false]);
      expect(await asked.mock.results[0].value).toBe(true);
      ctrl.verify();
    });

    it('tên trống thì không gửi, focus vào ô lỗi đầu tiên', async () => {
      const { go, type, save, ctrl, control, errors } = await setup();
      await go('/phim/moi');
      await type('Ngày khởi chiếu', '31/02/2026');
      expect(errors()).toEqual([['Ngày khởi chiếu', 'Bạn nhập ngày dạng 19/12/2026 nhé']]);
      await save();
      ctrl.verify();
      expect(errors()).toEqual([['Tên phim', 'Bạn nhập tên phim nhé'], ['Thời lượng', 'Thời lượng từ 1 đến 400 phút'], ['Ngày khởi chiếu', 'Bạn nhập ngày dạng 19/12/2026 nhé']]);
      expect(document.activeElement).toBe(control('Tên phim'));
      await type('Tên phim', 'A', false);
      await save();
      expect([errors()[0][0], document.activeElement === control('Thời lượng')]).toEqual(['Thời lượng', true]);
    });

    it('ngày gõ tắt thì viết đủ khi rời ô', async () => {
      const { go, type, control } = await setup();
      await go('/phim/moi');
      await type('Ngày khởi chiếu', '1/2/2027', false);
      expect(control('Ngày khởi chiếu').value).toBe('1/2/2027');
      await type('Ngày khởi chiếu', '1/2/2027');
      expect(control('Ngày khởi chiếu').value).toBe('01/02/2027');
    });

    it('bấm Lưu hai lần, bấm Enter lúc đang lưu: chỉ một POST, các ô khóa lại', async () => {
      const { go, type, button, settle, one, reply, $, control, ctrl } = await setup();
      await go('/phim/moi');
      await type('Tên phim', 'A');
      await type('Thời lượng', '90');
      button('Lưu thay đổi').click();
      button('Lưu thay đổi').click();
      await settle();
      expect([control('Tên phim').readOnly, control('Trạng thái').disabled, button('Lưu thay đổi').disabled]).toEqual([true, true, true]);
      await reply(one('GET', LIST), []);
      $<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
      const r = one('POST', LIST);
      await reply(r, stored('n1', r.request.body));
      ctrl.verify();
    });

    it('thêm phim mất phản hồi mà đã có thì coi là đã lưu', async () => {
      const { add, one, after, reply, router, toasts, ctrl } = await setup();
      await add();
      const r = one('POST', LIST);
      await after(lost, r);
      await reply(one('GET', LIST), [stored('n1', r.request.body), OTHER]);
      expect([router.url, toasts()]).toEqual(['/phim', ['Đã lưu Thử 6b']]);
      ctrl.verify();
    });

    it('phim cũ giống hệt không bị nhận nhầm là phim vừa thêm', async () => {
      const { go, type, save, one, reply, after, banner, router } = await setup();
      const twin = movie('cu', 'Thử 6b', { durationMinutes: 90, genres: [], language: null, releaseDate: null, status: 'COMING_SOON' });
      await go('/phim/moi');
      await type('Tên phim', 'Thử 6b');
      await type('Thời lượng', '90');
      await save();
      await reply(one('GET', LIST), [twin]);
      await after(lost, one('POST', LIST));
      await reply(one('GET', LIST), [twin]);
      expect([banner(), router.url]).toEqual([LOST, '/phim/moi']);
      await save();
      await reply(one('GET', LIST), [twin]);
      one('POST', LIST);
    });

    it('mất phản hồi, server ghi xong muộn, sửa ô khác rồi lưu lại: sửa đúng phim vừa tạo, không ra phim thứ hai', async () => {
      const { add, one, after, reply, type, save, banner, toasts, ctrl, $ } = await setup();
      await add();
      const post = one('POST', LIST);
      const first = post.request.body as MovieInput;
      await after(lost, post);
      await reply(one('GET', LIST), [OTHER]);
      expect(banner()).toBe(LOST);
      await type('Đạo diễn', 'An');
      await save();
      expect(banner()).toBe('');
      await reply(one('GET', LIST), [stored('n1', first), OTHER]);
      const r = one('PUT', `${LIST}/n1`);
      expect(r.request.body).toEqual({ ...first, director: 'An', version: 0 });
      // lần sửa này cũng không lưu được: màn đã là sửa phim đó
      await after((x) => refuse(x, 403, 'FORBIDDEN', {}, 'Bạn không có quyền'), r);
      expect([banner(), text($('h1'))]).toEqual(['Bạn không có quyền', 'Thử 6b']);
      await save();
      const again = one('PUT', `${LIST}/n1`);
      await reply(again, stored('n1', again.request.body, 1));
      expect(toasts()).toEqual(['Đã lưu Thử 6b']);
      ctrl.verify();
    });

    it('chưa tải được danh sách thì chưa gửi; mất cả phản hồi lẫn danh sách thì nói chưa rõ', async () => {
      const { go, type, save, one, after, reply, banner, ctrl } = await setup();
      await go('/phim/moi');
      await type('Tên phim', 'A');
      await type('Thời lượng', '90');
      await save();
      await after(lost, one('GET', LIST));
      expect(banner()).toBe(LOST);
      ctrl.verify();
      await save();
      await reply(one('GET', LIST), []);
      await after((r) => refuse(r, 502, 'BAD_GATEWAY'), one('POST', LIST));
      await after(lost, one('GET', LIST));
      const unknown = 'chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa, không sợ tạo hai phim.';
      expect(banner()).toBe(`Máy chủ đang lỗi, ${unknown}`);
      await save();
      await after(lost, one('GET', LIST));
      expect(banner()).toBe(`Mất kết nối mạng, ${unknown}`);
    });
  });

  describe('sửa phim', () => {
    it('điền đủ ô, tiêu đề là tên trên server, huy hiệu theo bản đã lưu', async () => {
      const { edit, $, $$, control, checked, type, radio, settle, poster, hint } = await setup();
      await edit();
      const values = ['Tên phim', 'Trạng thái', 'Thời lượng', 'Ngày khởi chiếu', 'Ngôn ngữ', 'Thể loại', 'Đạo diễn', 'Diễn viên', 'Mô tả'].map((l) => control(l).value);
      expect(values).toEqual([
        'Cuộc Đua Cuối Năm', 'COMING_SOON', '115', '19/12/2026', 'Tiếng Anh · Phụ đề', 'Hành động', 'Phan Quốc Bảo', 'Trịnh Gia Huy, Lê Ngọc Mai', 'Đêm 31/12, năm tay đua nhận cùng một lời mời.',
      ]);
      expect([checked(), poster(), hint('Thời lượng')]).toEqual([['T16'], media('cu'), '1 giờ 55 phút']);
      expect(text($('.cb-poster__rating'))).toBe('T16');
      await type('Tên phim', 'Tên khác');
      await type('Trạng thái', 'NOW_SHOWING');
      radio('T18').click();
      await settle();
      expect([text($('h1')), $$('.ad-head .cb-badge').map(text), text($('.cb-poster__rating'))]).toEqual(['Cuộc Đua Cuối Năm', ['Sắp chiếu · 19/12'], 'T18']);
    });

    it('chỉ sửa một ô: các ô khác giữ nguyên giá trị server, kể cả ngôn ngữ và thể loại lạ', async () => {
      const { edit, control, type, save, one, reply, router, $$ } = await setup();
      await edit([OTHER, RACE], [], 'm2');
      expect(text(control('Ngôn ngữ').selectedOptions[0])).toBe('Tiếng Anh · phụ đề / lồng tiếng Việt');
      expect($$('.ad-head .cb-badge').map(text)).toEqual(['Đang chiếu']);
      await type('Đạo diễn', 'An');
      await save();
      const r = one('PUT', `${LIST}/m2`);
      expect({ id: 'm2', ...r.request.body }).toEqual({ ...OTHER, director: 'An' });
      await reply(r, stored('m2', r.request.body, 1));
      expect(router.url).toBe('/phim');
    });

    it('không có phim đó thì báo, có đường về danh sách', async () => {
      const { edit, $, $$, button } = await setup();
      await edit([OTHER], [], 'khong-co');
      expect([text($('.cb-state__title')), $$('form').length]).toEqual(['Không tìm thấy phim', 0]);
      expect([button('Về danh sách phim').getAttribute('href'), $$('button').map(text)]).toEqual(['/phim', []]);
    });

    it('tải lỗi thì có Thử lại; đang tải thì có khung xương', async () => {
      const { go, $, $$, one, after, reply, click, control } = await setup();
      await go('/phim/m5');
      expect([$('[aria-busy="true"]') !== null, $$('form, .cb-state').length]).toEqual([true, 0]);
      one('GET', STATS).flush([]);
      await after((r) => refuse(r, 503, 'HTTP_503'), one('GET', LIST));
      expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải thông tin phim (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
      await click('Thử lại');
      one('GET', STATS).flush([]);
      await reply(one('GET', LIST), [RACE]);
      expect(control('Tên phim').value).toBe('Cuộc Đua Cuối Năm');
    });

    it('đổi thời lượng khi còn suất đã xếp thì nhắc; số suất lỗi thì thôi', async () => {
      const { edit, type, field, go, one, reply, after } = await setup();
      const cell = () => text(field('Thời lượng').parentElement);
      const note = '3 suất đã xếp giữ nguyên giờ kết thúc cũ.';
      await edit(undefined, [stats('m2', 9, 9), stats('m5', 3, 0)]);
      expect(cell()).not.toContain('suất đã xếp');
      await type('Thời lượng', '120', false);
      expect(cell()).toContain(note);
      await type('Thời lượng', 'x', false);
      expect(cell()).not.toContain('suất đã xếp');
      await type('Thời lượng', '115');
      expect(cell()).not.toContain('suất đã xếp');
      await go('/phim/m2');
      await after(lost, one('GET', STATS));
      await reply(one('GET', LIST), [OTHER]);
      await type('Thời lượng', '7');
      expect(cell()).not.toContain('suất đã xếp');
    });

    it('phân loại tuổi: đi bằng mũi tên, một điểm dừng Tab', async () => {
      const { edit, $, $$, checked, radio, settle } = await setup();
      await edit();
      const group = $('[role="radiogroup"]')!;
      const stops = () => [...group.querySelectorAll<HTMLElement>('*')].filter((e) => e.tabIndex >= 0).map((e) => text(e).split(' ')[0]);
      expect([group.getAttribute('aria-label'), $$('[role="radio"]').map(text)]).toEqual([
        'Phân loại tuổi',
        ['P Mọi lứa tuổi', 'K Dưới 13 tuổi, có người giám hộ', 'T13 Từ đủ 13 tuổi', 'T16 Từ đủ 16 tuổi', 'T18 Từ đủ 18 tuổi'],
      ]);
      expect(stops()).toEqual(['T16']);
      const press = async (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await settle();
        return [checked(), stops(), text(document.activeElement).split(' ')[0]];
      };
      radio('T16').focus();
      expect(await press('ArrowRight')).toEqual([['T18'], ['T18'], 'T18']);
      expect(await press('ArrowDown')).toEqual([['P'], ['P'], 'P']);
      expect(await press('ArrowLeft')).toEqual([['T18'], ['T18'], 'T18']);
      expect(await press('ArrowUp')).toEqual([['T16'], ['T16'], 'T16']);
      expect(await press('a')).toEqual([['T16'], ['T16'], 'T16']);
    });

    it('server chê ô nào thì báo ở ô đó, đổi ô đó thì hết', async () => {
      const { edit, type, save, one, after, errors, control, banner, $, radio, settle } = await setup();
      await edit();
      await save();
      await after((r) => refuse(r, 400, 'VALIDATION_FAILED', { fields: { durationMinutes: 'từ 1 đến 300 phút', status: 'không hợp lệ' } }), one('PUT', `${LIST}/m5`));
      expect([errors(), banner()]).toEqual([[['Trạng thái', 'Không hợp lệ'], ['Thời lượng', 'Từ 1 đến 300 phút']], '']);
      expect(document.activeElement).toBe(control('Trạng thái'));
      await type('Thời lượng', '116');
      expect(errors()).toEqual([['Trạng thái', 'Không hợp lệ']]);
      await save();
      await after((r) => refuse(r, 400, 'VALIDATION_FAILED', { fields: { ageRating: 'P, K, T13, T16 hoặc T18' } }), one('PUT', `${LIST}/m5`));
      expect([errors(), $('[role="radiogroup"]')!.getAttribute('aria-invalid'), document.activeElement === radio('T16')]).toEqual([[], 'true', true]);
      expect(text($('[role="radiogroup"]')!.parentElement)).toContain('P, K, T13, T16 hoặc T18');
      await save();
      await after((r) => refuse(r, 400, 'VALIDATION_FAILED', { fields: { la: 'x' } }, 'Thông tin phim chưa hợp lệ'), one('PUT', `${LIST}/m5`));
      await settle();
      expect(banner()).toBe('Thông tin phim chưa hợp lệ');
    });
  });

  describe('poster', () => {
    it('chọn ảnh là tải lên ngay; đang tải thì khóa lưu; xong thì gửi url vừa nhận', async () => {
      const { edit, pick, button, poster, one, reply, save, $, unsaved } = await setup(async () => ({ w: 1000, h: 1000 }));
      await edit();
      await pick(image('a.png'));
      const up = one('POST', MEDIA);
      expect((up.request.body.get('file') as File).name).toBe('a.png');
      expect([button('Lưu thay đổi').disabled, button('Tải ảnh khác').disabled, poster()]).toEqual([true, false, media('cu')]);
      expect(text($('section[aria-label="Poster"] [role="status"]'))).toContain('Đang tải ảnh lên…');
      void unsaved.confirm();
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(false);
      await reply(up, { id: 'moi', url: media('moi') });
      expect([button('Lưu thay đổi').disabled, poster()]).toEqual([false, media('moi')]);
      expect(text($('section[aria-label="Poster"] [role="status"]'))).toBe('Ảnh lệch tỉ lệ 2:3 nên sẽ bị cắt mép.');
      await save();
      expect(one('PUT', `${LIST}/m5`).request.body.posterUrl).toBe(media('moi'));
    });

    it('Xóa thì posterUrl là null; xóa lúc đang tải thì bỏ ảnh đang tải', async () => {
      const { edit, click, pick, one, reply, poster, save, button, $ } = await setup();
      await edit();
      await click('Xóa');
      expect([poster(), button('Xóa').disabled, document.activeElement === button('Tải ảnh khác')]).toEqual([null, true, true]);
      await pick(image('a.png'));
      const up = one('POST', MEDIA);
      await click('Xóa');
      expect($('section[aria-label="Poster"] [role="status"]')?.textContent?.trim() ?? '').toBe('');
      if (!up.cancelled) await reply(up, { id: 'moi', url: media('moi') });
      expect(poster()).toBeNull();
      await save();
      expect(one('PUT', `${LIST}/m5`).request.body.posterUrl).toBeNull();
    });

    it('đổi ảnh khi ảnh trước còn đang tải: chỉ nhận ảnh cuối', async () => {
      const { edit, pick, one, reply, poster, button } = await setup();
      await edit();
      await pick(image('a.png'));
      const a = one('POST', MEDIA);
      await pick(image('b.png'));
      const b = one('POST', MEDIA);
      if (!a.cancelled) await reply(a, { id: 'a', url: media('a') });
      expect([poster(), button('Lưu thay đổi').disabled]).toEqual([media('cu'), true]);
      await reply(b, { id: 'b', url: media('b') });
      expect([poster(), button('Lưu thay đổi').disabled]).toEqual([media('b'), false]);
    });

    it('ảnh trước đo xong sau ảnh sau thì không được tải lên', async () => {
      const waits: ((s: { w: number; h: number }) => void)[] = [];
      const { edit, pick, settle, one, ctrl } = await setup(() => new Promise((r) => waits.push(r)));
      await edit();
      await pick(image('a.png'));
      await pick(image('b.png'));
      waits[1]({ w: 600, h: 900 });
      await settle();
      const up = one('POST', MEDIA);
      waits[0]({ w: 600, h: 900 });
      await settle();
      expect((up.request.body.get('file') as File).name).toBe('b.png');
      ctrl.verify();
    });

    it('ảnh không hợp lệ hoặc tải lỗi thì báo, giữ poster cũ; chọn lại đúng file đó vẫn chạy', async () => {
      const { edit, pick, one, after, reply, poster, button, $, ctrl, unsaved } = await setup();
      await edit();
      const input = $<HTMLInputElement>('input[type="file"]')!;
      const cleared = vi.fn();
      Object.defineProperty(input, 'value', { configurable: true, get: () => 'x', set: cleared });
      const error = () => text($('section[aria-label="Poster"] [role="alert"]'));
      await pick(image('a.gif', 'image/gif'));
      ctrl.verify();
      expect([error(), poster(), button('Lưu thay đổi').disabled, cleared.mock.calls]).toEqual(['Chỉ nhận ảnh JPG, PNG hoặc WebP.', media('cu'), false, [['']]]);
      expect(await unsaved.confirm()).toBe(true);
      const same = image('a.png');
      await pick(same);
      expect(error()).toBe('');
      await after(lost, one('POST', MEDIA));
      expect([error(), poster(), button('Lưu thay đổi').disabled]).toEqual(['Mất kết nối mạng nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.', media('cu'), false]);
      await pick(same);
      await after((r) => refuse(r, 400, 'VALIDATION_FAILED', { fields: { file: 'Ảnh tối đa 2 MB' } }), one('POST', MEDIA));
      expect(error()).toBe('Ảnh tối đa 2 MB');
      await pick(same);
      await after((r) => refuse(r, 500, 'HTTP_500'), one('POST', MEDIA));
      expect(error()).toBe('Máy chủ đang lỗi nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.');
      await pick(same);
      await after((r) => r.flush({ code: 'TENANT_LOCKED', message: 'Rạp đang bị khóa', details: {} }, { status: 409, statusText: 'x' }), one('POST', MEDIA));
      expect(error()).toBe('Rạp đang bị khóa');
      await pick(same);
      await reply(one('POST', MEDIA), { id: 'moi', url: media('moi') });
      expect([error(), poster()]).toEqual(['', media('moi')]);
    });
  });

  describe('ngừng chiếu', () => {
    const PUT = `${LIST}/m5`;
    const ask = (n: number) =>
      `Phim còn ${n} suất đang bán. Ngừng chiếu thì khách không thấy phim và không mua online được nữa; quầy vẫn bán được, vé đã bán vẫn dùng bình thường.`;
    const dialog = ($: (sel: string) => HTMLElement | null) => text($('.cb-dialog__desc'));

    /** Mở form khi còn `known` suất đang bán, đổi sang Ngừng chiếu rồi bấm lưu; chưa trả lời lần hỏi lại số suất. */
    async function stopping(known: number, movies = [OTHER, RACE]) {
      const t = await setup();
      await t.edit(movies, [stats('m5', 9, known)]);
      await t.type('Trạng thái', 'STOPPED');
      await t.save();
      return t;
    }

    it('còn suất đang bán thì hỏi: Để sau không gửi, Vẫn ngừng chiếu thì gửi', async () => {
      const { save, click, one, reply, ctrl, $, button } = await stopping(14);
      await reply(one('GET', STATS), [stats('m5', 9, 14)]);
      ctrl.verify();
      expect([dialog($), text(document.activeElement)]).toEqual([ask(14), 'Để sau']);
      await click('Để sau');
      ctrl.verify();
      expect([$('.cb-dialog'), document.activeElement === button('Lưu thay đổi')]).toEqual([null, true]);
      await save();
      await reply(one('GET', STATS), [stats('m5', 9, 14)]);
      await click('Vẫn ngừng chiếu');
      expect([one('PUT', PUT).request.body.status, $('.cb-dialog')]).toEqual(['STOPPED', null]);
    });

    it('người khác vừa mở bán sau khi mở form: hỏi theo số mới', async () => {
      const { one, reply, ctrl, $ } = await stopping(0);
      await reply(one('GET', STATS), [stats('m2', 7, 7), stats('m5', 10, 1)]);
      expect(dialog($)).toBe(ask(1));
      ctrl.verify();
    });

    it.each([
      ['số mới là 0', [stats('m5', 9, 0)]],
      ['phim không còn dòng nào', []],
    ])('%s thì lưu luôn, không hỏi theo số cũ', async (_, fresh) => {
      const { one, reply, $ } = await stopping(14);
      await reply(one('GET', STATS), fresh);
      expect([one('PUT', PUT).request.body.status, $('.cb-dialog')]).toEqual(['STOPPED', null]);
    });

    it('đang hỏi lại số suất: nút Lưu báo đang gửi, bấm hay Enter nữa cũng không gửi thêm', async () => {
      const { one, reply, ctrl, $, button, control, settle } = await stopping(14);
      const r = one('GET', STATS);
      expect([button('Lưu thay đổi').disabled, button('Lưu thay đổi').getAttribute('aria-busy'), control('Tên phim').readOnly, $('.cb-dialog')]).toEqual([true, 'true', true, null]);
      button('Lưu thay đổi').click();
      $('#pf-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
      ctrl.verify();
      await reply(r, [stats('m5', 9, 14)]);
      expect([dialog($), button('Lưu thay đổi').disabled]).toEqual([ask(14), false]);
    });

    it('trình duyệt bỏ focus khỏi nút Lưu lúc bị khóa: đóng hộp thì focus về nút Lưu', async () => {
      const { one, reply, click, button, control } = await stopping(14);
      // jsdom giữ focus ở nút bị khóa và không cho blur() nút đó.
      control('Tên phim').focus();
      control('Tên phim').blur();
      expect(document.activeElement).toBe(document.body);
      await reply(one('GET', STATS), [stats('m5', 9, 14)]);
      await click('Để sau');
      expect(document.activeElement).toBe(button('Lưu thay đổi'));
    });

    it('hỏi lại bị lỗi: theo số lúc mở form', async () => {
      const { one, after, $ } = await stopping(14);
      await after(lost, one('GET', STATS));
      expect(dialog($)).toBe(ask(14));
    });

    it('hỏi lại quá 4 giây thì thôi chờ, theo số lúc mở form; phản hồi muộn không đổi gì', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
      try {
        const { one, settle, $ } = await stopping(14);
        const r = one('GET', STATS);
        await vi.advanceTimersByTimeAsync(3500);
        await settle();
        expect($('.cb-dialog')).toBeNull();
        await vi.advanceTimersByTimeAsync(600);
        await settle();
        expect([dialog($), r.cancelled]).toEqual([ask(14), true]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('chưa từng biết số suất mà hỏi lại cũng lỗi thì vẫn lưu được', async () => {
      const { go, one, reply, after, type, save, $ } = await setup();
      await go('/phim/m5');
      await after(lost, one('GET', STATS));
      await reply(one('GET', LIST), [RACE]);
      await type('Trạng thái', 'STOPPED');
      await save();
      await after(lost, one('GET', STATS));
      expect([one('PUT', PUT).request.body.status, $('.cb-dialog')]).toEqual(['STOPPED', null]);
    });

    it('số suất lúc mở form về muộn hơn lần hỏi lại thì bỏ', async () => {
      const { go, one, reply, type, save, $ } = await setup();
      await go('/phim/m5');
      const first = one('GET', STATS);
      await reply(one('GET', LIST), [RACE]);
      await type('Trạng thái', 'STOPPED');
      await save();
      await reply(one('GET', STATS), [stats('m5', 9, 2)]);
      if (!first.cancelled) await reply(first, []);
      expect(dialog($)).toBe(ask(2));
    });

    it('rời trang lúc đang hỏi lại thì không lưu, không hiện hộp', async () => {
      const { one, reply, go, unsaved, settle, router, ctrl, $, toasts } = await stopping(14);
      const r = one('GET', STATS);
      await go('/phim');
      unsaved.answer(true);
      await settle();
      if (!r.cancelled) await reply(r, []);
      ctrl.verify();
      expect([router.url, $('.cb-dialog'), toasts()]).toEqual(['/phim', null, []]);
    });

    it.each([[0], [14]])('đang chọn rời hay ở lại thì số suất (%i) về: không lưu, không chồng hộp; ở lại thì bấm lưu lại', async (n) => {
      const { one, reply, click, unsaved, settle, ctrl, $, button, save, control } = await stopping(14);
      const r = one('GET', STATS);
      await click('Hủy');
      expect(unsaved.asking()).toBe(true);
      await reply(r, [stats('m5', 9, n)]);
      ctrl.verify();
      expect($('.cb-dialog')).toBeNull();
      unsaved.answer(false);
      await settle();
      expect([button('Lưu thay đổi').disabled, control('Trạng thái').value]).toEqual([false, 'STOPPED']);
      await save();
      one('GET', STATS);
    });

    it.each([
      ['không đổi trạng thái', RACE, 'COMING_SOON'],
      ['đổi sang Đang chiếu', RACE, 'NOW_SHOWING'],
      ['phim đã ngừng chiếu từ trước', { ...RACE, status: 'STOPPED' as const }, 'STOPPED'],
      ['phim ngừng chiếu mở lại', { ...RACE, status: 'STOPPED' as const }, 'NOW_SHOWING'],
    ])('%s thì lưu luôn, không hỏi thêm số suất', async (_, m, to) => {
      const { edit, type, save, one, ctrl, $ } = await setup();
      await edit([m], [stats('m5', 3, 14)]);
      await type('Đạo diễn', 'An');
      await type('Trạng thái', to);
      await save();
      expect([one('PUT', PUT).request.body.status, $('.cb-dialog')]).toEqual([to, null]);
      ctrl.verify();
    });

    it('thêm phim ở trạng thái Ngừng chiếu thì không hỏi số suất', async () => {
      const { go, type, save, one, reply, ctrl } = await setup();
      await go('/phim/moi');
      await type('Tên phim', 'Thử 6b');
      await type('Thời lượng', '90');
      await type('Trạng thái', 'STOPPED');
      await save();
      await reply(one('GET', LIST), [OTHER]);
      expect(one('POST', LIST).request.body.status).toBe('STOPPED');
      ctrl.verify();
    });
  });

  describe('chỉ chủ rạp cho ngừng chiếu, chiếu lại', () => {
    const PUT = `${LIST}/m5`;
    const NOTE = 'Chỉ chủ rạp được cho phim ngừng chiếu hoặc chiếu lại.';
    const STOPPED = { ...RACE, status: 'STOPPED' as const };
    const as = (...roles: StaffRole[]) => setup(undefined, roles);
    const refused = (r: TestRequest) => refuse(r, 403, 'OWNER_ONLY', {}, 'Chỉ chủ rạp được cho phim ngừng chiếu hoặc chiếu lại');
    /** Ô Trạng thái: các lựa chọn, giá trị, có khóa không, dòng nhắc. */
    const status = ({ control, field }: Awaited<ReturnType<typeof setup>>) => {
      const el = control('Trạng thái');
      return [[...el.options].map(text), el.value, el.disabled, text(field('Trạng thái').querySelector('.cb-field__hint'))];
    };

    it('quản lý, phim chưa ngừng chiếu: không có lựa chọn Ngừng chiếu, vẫn đổi được trạng thái khác', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.edit();
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu'], 'COMING_SOON', false, NOTE]);
      await t.type('Trạng thái', 'NOW_SHOWING');
      await t.save();
      expect(t.one('PUT', PUT).request.body.status).toBe('NOW_SHOWING');
      t.ctrl.verify();
    });

    it('quản lý thêm phim: cũng không có lựa chọn Ngừng chiếu', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.go('/phim/moi');
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu'], 'COMING_SOON', false, NOTE]);
    });

    it('quản lý, phim đang ngừng chiếu: khóa ô Trạng thái, sửa tên thì thân gửi vẫn STOPPED', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.edit([STOPPED]);
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu', 'Ngừng chiếu'], 'STOPPED', true, NOTE]);
      expect(t.field('Trạng thái').classList).toContain('cb-field--disabled');
      await t.type('Tên phim', 'Tên mới');
      await t.save();
      const r = t.one('PUT', PUT);
      expect(r.request.body).toMatchObject({ title: 'Tên mới', status: 'STOPPED', version: 2 });
      await t.after((x) => refuse(x, 502, 'SYNC_FAILED'), r);
      expect(status(t)[2]).toBe(true);
      await t.save();
      const again = t.one('PUT', PUT);
      await t.reply(again, stored('m5', again.request.body, 3));
      expect(t.toasts()).toEqual(['Đã lưu Tên mới']);
      t.ctrl.verify();
    });

    it.each([[['TENANT_OWNER']], [['CINEMA_MANAGER', 'TENANT_OWNER']]] as StaffRole[][][])('%s: đủ ba lựa chọn, không khóa, không có dòng nhắc', async (roles) => {
      const t = await as(...roles);
      await t.edit([STOPPED]);
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu', 'Ngừng chiếu'], 'STOPPED', false, '']);
    });

    it('bị từ chối vì chủ rạp vừa đổi trạng thái: tải lại phim, giữ ô đã sửa, trạng thái theo bản mới, lưu lại được', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.edit([STOPPED]);
      await t.type('Đạo diễn', 'An');
      await t.save();
      await t.after(refused, t.one('PUT', PUT));
      await t.reply(t.one('GET', LIST), [OTHER, { ...RACE, title: 'Tên họ sửa', status: 'NOW_SHOWING', version: 3 }]);
      expect([t.banner(), t.control('Đạo diễn').value, t.control('Tên phim').value, text(t.$('h1'))]).toEqual([NOTE, 'An', 'Tên họ sửa', 'Tên họ sửa']);
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu'], 'NOW_SHOWING', false, NOTE]);
      expect([t.button('Lưu thay đổi').disabled, document.activeElement === t.button('Lưu thay đổi'), t.toasts(), t.router.url]).toEqual([false, true, [], '/phim/m5']);
      await t.save();
      const r = t.one('PUT', PUT);
      expect([t.banner(), r.request.body]).toEqual(['', expect.objectContaining({ director: 'An', title: 'Tên họ sửa', status: 'NOW_SHOWING', version: 3 })]);
      await t.reply(r, stored('m5', r.request.body, 4));
      expect(t.router.url).toBe('/phim');
      t.ctrl.verify();
    });

    it('vừa mất quyền chủ rạp mà bấm ngừng chiếu: trạng thái về như server, ô khác còn; chỉ đổi trạng thái thì hết thay đổi', async () => {
      const t = await as('TENANT_OWNER');
      await t.edit();
      const stop = async () => {
        await t.type('Trạng thái', 'STOPPED');
        await t.save();
        await t.reply(t.one('GET', STATS), []);
        await t.after(refused, t.one('PUT', PUT));
        await t.reply(t.one('GET', LIST), [RACE]);
      };
      await stop();
      expect([t.banner(), t.control('Trạng thái').value, await t.unsaved.confirm()]).toEqual([NOTE, 'COMING_SOON', true]);
      await t.type('Đạo diễn', 'An');
      await stop();
      expect([t.banner(), t.control('Trạng thái').value, t.control('Đạo diễn').value]).toEqual([NOTE, 'COMING_SOON', 'An']);
      await t.save();
      expect(t.one('PUT', PUT).request.body).toMatchObject({ director: 'An', status: 'COMING_SOON', version: 2 });
    });

    it('bị từ chối mà chưa tải lại được phim: vẫn báo, trạng thái về bản đang có', async () => {
      const t = await as('TENANT_OWNER');
      await t.edit();
      await t.type('Đạo diễn', 'An');
      await t.type('Trạng thái', 'STOPPED');
      await t.save();
      await t.reply(t.one('GET', STATS), []);
      await t.after(refused, t.one('PUT', PUT));
      await t.after(lost, t.one('GET', LIST));
      expect([t.banner(), t.control('Trạng thái').value, t.control('Đạo diễn').value, t.button('Lưu thay đổi').disabled]).toEqual([NOTE, 'COMING_SOON', 'An', false]);
    });

    it('lần gửi trước mất phản hồi, lần sau bị từ chối: bản trước ghi xong muộn vẫn nhận ra là của mình', async () => {
      const t = await as('TENANT_OWNER');
      await t.edit();
      await t.type('Đạo diễn', 'An');
      await t.save();
      const first = t.one('PUT', PUT);
      await t.after(lost, first);
      await t.reply(t.one('GET', LIST), [RACE]);
      await t.type('Trạng thái', 'STOPPED');
      await t.save();
      await t.reply(t.one('GET', STATS), []);
      await t.after(refused, t.one('PUT', PUT));
      await t.reply(t.one('GET', LIST), [RACE]);
      await t.type('Diễn viên', 'Bình');
      await t.save();
      await t.after(changed, t.one('PUT', PUT));
      await t.reply(t.one('GET', LIST), [stored('m5', first.request.body, 3)]);
      expect([t.one('PUT', PUT).request.body, t.banner()]).toEqual([expect.objectContaining({ director: 'An', castNames: 'Bình', version: 3 }), '']);
    });

    it('quản lý đang đổi trạng thái thì chủ rạp ngừng chiếu: lấy bản mới thì theo bản mới, lưu được', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.edit();
      await t.type('Trạng thái', 'NOW_SHOWING');
      await t.type('Đạo diễn', 'An');
      await t.save();
      await t.after(changed, t.one('PUT', PUT));
      await t.reply(t.one('GET', LIST), [{ ...STOPPED, version: 3 }]);
      await t.click('Lấy bản mới');
      expect(status(t)).toEqual([['Đang chiếu', 'Sắp chiếu', 'Ngừng chiếu'], 'STOPPED', true, NOTE]);
      await t.save();
      expect(t.one('PUT', PUT).request.body).toMatchObject({ status: 'STOPPED', director: 'An', version: 3 });
    });

    it('sang phim khác lúc đang tải lại vì bị từ chối: không đụng tới phim kia', async () => {
      const t = await as('CINEMA_MANAGER');
      await t.edit([STOPPED]);
      await t.type('Đạo diễn', 'An');
      await t.save();
      await t.after(refused, t.one('PUT', PUT));
      const late = t.one('GET', LIST);
      await t.go('/phim/m2');
      t.unsaved.answer(true);
      await t.settle();
      t.one('GET', STATS).flush([]);
      await t.reply(t.one('GET', LIST), [OTHER, STOPPED]);
      await t.reply(late, [OTHER, STOPPED]);
      expect([t.banner(), t.control('Tên phim').value, t.control('Trạng thái').value]).toEqual(['', 'Mùa Hè Ở Phố Cũ', 'NOW_SHOWING']);
    });
  });

  describe('dịch vụ bán vé không nhận (502 SYNC_FAILED)', () => {
    const PUT = `${LIST}/m5`;
    const sync = (r: TestRequest) => refuse(r, 502, 'SYNC_FAILED', {}, 'Không đồng bộ được với dịch vụ khác');
    const NOT_SAVED = 'Chưa lưu được, phim vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.';

    it('chắc chắn chưa lưu: báo rõ, giữ phần đã nhập, không phải đối chiếu, bấm lại là gửi lại', async () => {
      const { edit, type, save, one, after, reply, banner, button, control, ctrl, router, toasts } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after(sync, one('PUT', PUT));
      ctrl.verify();
      expect([banner(), control('Đạo diễn').value, button('Lưu thay đổi').disabled, document.activeElement === button('Lưu thay đổi')]).toEqual([NOT_SAVED, 'An', false, true]);
      expect([router.url, toasts()]).toEqual(['/phim/m5', []]);
      await save();
      const r = one('PUT', PUT);
      expect([banner(), r.request.body]).toEqual(['', expect.objectContaining({ director: 'An', version: 2 })]);
      await reply(r, stored('m5', r.request.body, 3));
      expect([router.url, toasts()]).toEqual(['/phim', ['Đã lưu Cuộc Đua Cuối Năm']]);
    });

    it('khi ngừng chiếu: bấm lưu lại thì hỏi lại số suất rồi mới gửi', async () => {
      const { edit, type, save, click, one, after, reply, banner, control, $ } = await setup();
      await edit(undefined, [stats('m5', 9, 14)]);
      await type('Trạng thái', 'STOPPED');
      await save();
      await reply(one('GET', STATS), [stats('m5', 9, 14)]);
      await click('Vẫn ngừng chiếu');
      await after(sync, one('PUT', PUT));
      expect([banner(), control('Trạng thái').value, $('.cb-dialog')]).toEqual([NOT_SAVED, 'STOPPED', null]);
      await save();
      await reply(one('GET', STATS), [stats('m5', 9, 13)]);
      expect(text($('.cb-dialog__desc'))).toContain('Phim còn 13 suất đang bán.');
    });
  });

  describe('mất phản hồi, người khác sửa', () => {
    const PUT = `${LIST}/m5`;
    const theirs = (over: Partial<MovieView>, version = 3): MovieView => ({ ...RACE, ...over, version });

    it('mất phản hồi mà server đã ghi thì coi là đã lưu', async () => {
      const { edit, type, save, one, after, reply, toasts, router } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      const r = one('PUT', PUT);
      await after(lost, r);
      await reply(one('GET', LIST), [OTHER, stored('m5', r.request.body, 3)]);
      expect([router.url, toasts()]).toEqual(['/phim', ['Đã lưu Cuộc Đua Cuối Năm']]);
    });

    it('mất phản hồi khi sửa rồi bấm lại: 409 mà server đã mang đúng bản của mình thì coi là đã lưu', async () => {
      const { edit, type, save, one, after, reply, toasts, router, banner, ctrl, button } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after(lost, one('PUT', PUT));
      await reply(one('GET', LIST), [OTHER, RACE]);
      expect([banner(), document.activeElement === button('Lưu thay đổi')]).toEqual([LOST, true]);
      await save();
      const r = one('PUT', PUT);
      expect(r.request.body.version).toBe(2);
      await after(changed, r);
      await reply(one('GET', LIST), [stored('m5', r.request.body, 3)]);
      expect([router.url, toasts()]).toEqual(['/phim', ['Đã lưu Cuộc Đua Cuối Năm']]);
      ctrl.verify();
    });

    it('lần 1 mất phản hồi, ghi xong muộn, sửa tiếp rồi lưu: 409 vì chính bản lần 1 thì gửi tiếp bản lần 2 đúng một lần', async () => {
      const { edit, type, save, one, after, reply, toasts, router, banner, ctrl } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      const first = one('PUT', PUT);
      const sent = first.request.body as MovieInput;
      await after(lost, first);
      await after(lost, one('GET', LIST));
      expect(banner()).toBe('Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa nhé.');
      await type('Diễn viên', 'Bình');
      await save();
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [stored('m5', sent, 3)]);
      const again = one('PUT', PUT);
      expect([again.request.body, banner()]).toEqual([{ ...sent, castNames: 'Bình', version: 3 }, '']);
      await reply(again, stored('m5', again.request.body, 4));
      expect([router.url, toasts()]).toEqual(['/phim', ['Đã lưu Cuộc Đua Cuối Năm']]);
      ctrl.verify();
    });

    it('bản đã gửi trước đó cũng nhận ra được sau nhiều lần mất phản hồi', async () => {
      const { edit, type, save, one, after, reply, ctrl } = await setup();
      await edit();
      const bodies: MovieInput[] = [];
      for (const name of ['An', 'Bình']) {
        await type('Đạo diễn', name);
        await save();
        const r = one('PUT', PUT);
        bodies.push(r.request.body);
        await after(lost, r);
        await reply(one('GET', LIST), [RACE]);
      }
      await type('Đạo diễn', 'Chi');
      await save();
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [stored('m5', bodies[0], 3)]);
      expect(one('PUT', PUT).request.body).toMatchObject({ director: 'Chi', version: 3 });
      ctrl.verify();
    });

    it('đã nhận bản mới làm gốc thì bản gửi trước đó không còn là của mình', async () => {
      const { edit, type, save, one, after, reply, banner, ctrl } = await setup();
      await edit();
      const bodies: MovieInput[] = [];
      for (const name of ['An', 'Bình']) {
        await type('Đạo diễn', name);
        await save();
        const r = one('PUT', PUT);
        bodies.push(r.request.body);
        await after(lost, r);
        await reply(one('GET', LIST), [RACE]);
      }
      await type('Đạo diễn', 'Chi');
      await save();
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [stored('m5', bodies[1], 3)]);
      // người khác vừa đặt lại đúng tên của lần gửi đầu
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [stored('m5', bodies[0], 4)]);
      expect(banner()).toContain(MOVED);
      ctrl.verify();
    });

    it('409 mà nội dung không đổi (người khác bấm lưu không sửa gì) thì gửi lại với version mới', async () => {
      const { edit, type, save, one, after, reply, banner } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [theirs({})]);
      expect([one('PUT', PUT).request.body, banner()]).toEqual([expect.objectContaining({ director: 'An', version: 3 }), '']);
    });

    it('gửi tiếp mà vẫn 409 thì dừng, không gửi mãi', async () => {
      const { edit, type, save, one, after, reply, banner, ctrl } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      for (const version of [3, 4]) {
        await after(changed, one('PUT', PUT));
        await reply(one('GET', LIST), [theirs({}, version)]);
      }
      ctrl.verify();
      expect(banner()).toBe('Phim này vừa được người khác sửa');
      await save();
      expect(one('PUT', PUT).request.body.version).toBe(4);
    });

    it('hết phiên thì đã có hộp thoại, form không báo thêm và mở khóa lại', async () => {
      const { edit, type, save, one, after, banner, button } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after((r) => refuse(r, 401, 'UNAUTHORIZED'), one('PUT', PUT));
      expect([banner(), button('Lưu thay đổi').disabled]).toEqual(['', false]);
    });

    it('người khác sửa: lấy bản mới, giữ ô mình đã đổi', async () => {
      const { edit, type, save, one, after, reply, banner, button, click, control, checked, poster, $, router } = await setup();
      await edit();
      await type('Tên phim', 'Tên mình sửa');
      await save();
      await after(changed, one('PUT', PUT));
      await reply(one('GET', LIST), [theirs({ title: 'Tên họ sửa', director: 'Họ', ageRating: 'T18', language: 'Tiếng Nga', posterUrl: media('ho') })]);
      expect(banner()).toContain(MOVED);
      expect([button('Lưu thay đổi').disabled, document.activeElement === button('Lấy bản mới'), control('Tên phim').value, control('Đạo diễn').value]).toEqual([true, true, 'Tên mình sửa', 'Phan Quốc Bảo']);
      await click('Lấy bản mới');
      expect([banner(), control('Tên phim').value, control('Đạo diễn').value, checked(), control('Ngôn ngữ').value, poster()]).toEqual(['', 'Tên mình sửa', 'Họ', ['T18'], 'Tiếng Nga', media('ho')]);
      expect([text($('h1')), document.activeElement === control('Tên phim')]).toEqual(['Tên họ sửa', true]);
      await save();
      const r = one('PUT', PUT);
      expect(r.request.body).toMatchObject({ title: 'Tên mình sửa', director: 'Họ', ageRating: 'T18', language: 'Tiếng Nga', version: 3 });
      await reply(r, stored('m5', r.request.body, 4));
      expect(router.url).toBe('/phim');
    });

    it('mất phản hồi mà bản trên server là của người khác thì báo luôn', async () => {
      const { edit, type, save, one, after, reply, banner } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after(lost, one('PUT', PUT));
      await reply(one('GET', LIST), [theirs({ title: 'Tên họ sửa' })]);
      expect(banner()).toContain(MOVED);
    });

    it('409 mà chưa tải được bản mới thì cho bấm lưu lại', async () => {
      const { edit, type, save, one, after, banner, button } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      await after(changed, one('PUT', PUT));
      await after(lost, one('GET', LIST));
      expect([banner(), button('Lưu thay đổi').disabled]).toEqual(['Phim này vừa được người khác sửa nhưng chưa tải được bản mới. Bạn bấm lưu lại nhé.', false]);
    });
  });

  describe('rời trang', () => {
    it('chưa lưu mà bấm Hủy thì hỏi; Ở lại thì còn nguyên', async () => {
      const { edit, type, click, unsaved, settle, router, control } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await click('Hủy');
      expect([unsaved.asking(), router.url]).toEqual([true, '/phim/m5']);
      unsaved.answer(false);
      await settle();
      expect([router.url, control('Đạo diễn').value]).toEqual(['/phim/m5', 'An']);
      await click('Hủy');
      unsaved.answer(true);
      await settle();
      expect(router.url).toBe('/phim');
    });

    it('gõ rồi xóa về như cũ thì không hỏi', async () => {
      const { edit, type, click, unsaved, router } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await type('Đạo diễn', 'Phan Quốc Bảo');
      await click('Hủy');
      expect([unsaved.asking(), router.url]).toEqual([false, '/phim']);
    });

    it('sang phim khác trên cùng trang: nạp lại, hết thay đổi cũ', async () => {
      const { edit, type, go, unsaved, settle, one, reply, control, router, $, errors, pick } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await type('Thời lượng', '0');
      await pick(image('a.png'));
      const up = one('POST', MEDIA);
      await go('/phim/m2');
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(true);
      await settle();
      expect([router.url, $('[aria-busy="true"]') !== null, await unsaved.confirm()]).toEqual(['/phim/m2', true, true]);
      one('GET', STATS).flush([]);
      await reply(one('GET', LIST), [OTHER, RACE]);
      if (!up.cancelled) await reply(up, { id: 'a', url: media('a') });
      expect([text($('h1')), control('Tên phim').value, control('Thời lượng').value, errors(), $('.cb-poster img')]).toEqual(['Mùa Hè Ở Phố Cũ', 'Mùa Hè Ở Phố Cũ', '100', [], null]);
      expect(await unsaved.confirm()).toBe(true);
    });

    it('danh sách của phim trước về muộn thì bỏ', async () => {
      const { go, one, reply, $, control } = await setup();
      await go('/phim/m5');
      const [late, count] = [one('GET', LIST), one('GET', STATS)];
      await go('/phim/m2');
      one('GET', STATS).flush([]);
      await reply(one('GET', LIST), [OTHER, RACE]);
      if (!late.cancelled) await reply(late, [RACE]);
      if (!count.cancelled) await reply(count, []);
      expect([text($('h1')), control('Tên phim').value]).toEqual(['Mùa Hè Ở Phố Cũ', 'Mùa Hè Ở Phố Cũ']);
    });

    it('rời trang khi chưa gửi thì không thêm phim', async () => {
      const { go, type, save, one, reply, unsaved, settle, router, ctrl, toasts } = await setup();
      await go('/phim/moi');
      await type('Tên phim', 'Thử 6b');
      await type('Thời lượng', '90');
      await save();
      const list = one('GET', LIST);
      await go('/phim');
      unsaved.answer(true);
      await settle();
      await reply(list, [OTHER]);
      ctrl.verify();
      expect([router.url, toasts()]).toEqual(['/phim', []]);
    });

    it('chưa rõ đã lưu mà sửa về như cũ thì vẫn hỏi khi rời', async () => {
      const { edit, type, save, one, after, unsaved, reply, router } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      const first = one('PUT', `${LIST}/m5`);
      await after(lost, first);
      await after(lost, one('GET', LIST));
      await type('Đạo diễn', 'Phan Quốc Bảo');
      void unsaved.confirm();
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(false);
      // Server đã ghi bản trước: gửi lại bản gốc theo version mới.
      await save();
      await after(changed, one('PUT', `${LIST}/m5`));
      await reply(one('GET', LIST), [OTHER, stored('m5', first.request.body, 3)]);
      const r = one('PUT', `${LIST}/m5`);
      expect([r.request.body.version, r.request.body.director]).toEqual([3, 'Phan Quốc Bảo']);
      await reply(r, stored('m5', r.request.body, 4));
      expect([router.url, unsaved.asking()]).toEqual(['/phim', false]);
    });

    it('rời trang lúc đang lưu: không gửi thêm, không kéo về danh sách', async () => {
      const { edit, type, save, go, unsaved, settle, one, after, reply, router, ctrl, control, banner } = await setup();
      await edit();
      await type('Đạo diễn', 'An');
      await save();
      const r = one('PUT', `${LIST}/m5`);
      await go('/phim/m2');
      unsaved.answer(true);
      await settle();
      one('GET', STATS).flush([]);
      await reply(one('GET', LIST), [OTHER, RACE]);
      await after(changed, r);
      ctrl.verify();
      expect([router.url, control('Tên phim').value, control('Tên phim').readOnly, banner()]).toEqual(['/phim/m2', 'Mùa Hè Ở Phố Cũ', false, '']);
    });
  });
});
