import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminCinemaView, RoomInput, RoomLayout, RoomSeat, RoomView } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { RapStore } from '../../core/rap.store';
import { AUTH, CINEMAS_URL, TENANT, TENANT_URL, tokens } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { FakeResizeObserver } from '../../shared/resize-observer.fixture';
import { UnsavedChanges } from '../../shared/unsaved-changes';
import { AdminShell } from '../../shell/admin-shell';
import { NO_REFUNDS } from '../orders/orders.fixture';
import { Q1, roomOf, TD } from '../rooms/rooms.fixture';
import { LAYOUTS } from './editor.fixture';
import { template, toLayout } from './editor.model';
import { EditorPage } from './editor.page';

@Component({ template: '<h1>Danh sách</h1>' })
class Blank {}

const roomUrl = (id: string) => `/api/v1/core/admin/rooms/${id}`;
const roomsUrl = (id = 'c1') => `${CINEMAS_URL}/${id}/rooms`;
const pricesUrl = (id = 'c1') => `${CINEMAS_URL}/${id}/prices`;

/** S thường, V VIP, D- ghế đôi, D một mình là ghế đôi thiếu ô, dấu chấm là ô trống; chữ thường là hỏng. */
function layout(...rows: string[]): RoomLayout {
  const seats: RoomSeat[] = rows.flatMap((text, row) =>
    [...text].flatMap((ch, col) => {
      if (ch === '.' || ch === '-') return [];
      const type = ({ S: 'NORMAL', V: 'VIP', D: 'COUPLE' } as const)[ch.toUpperCase() as 'S' | 'V' | 'D'];
      return [{ row, col, span: text[col + 1] === '-' ? 2 : 1, type, label: '', broken: ch !== ch.toUpperCase() }];
    }),
  );
  const rowLabels = [...'ABCDEFGHIJ'.slice(0, rows.length)];
  return { rows: rows.length, cols: rows[0].length, rowLabels, seats: seats.map((s) => ({ ...s, label: rowLabels[s.row] + (seats.filter((x) => x.row === s.row).indexOf(s) + 1) })) };
}
/** Vẽ lại sơ đồ đã gửi thành chữ như `layout`. */
function drawn(l: RoomLayout): string[] {
  const grid = Array.from({ length: l.rows }, () => Array<string>(l.cols).fill('.'));
  for (const s of l.seats) {
    const ch = { NORMAL: 'S', VIP: 'V', COUPLE: 'D' }[s.type];
    grid[s.row][s.col] = s.broken ? ch.toLowerCase() : ch;
    if (s.span === 2) grid[s.row][s.col + 1] = '-';
  }
  return grid.map((r) => r.join(''));
}

const R3 = roomOf('Phòng 3', layout('SSS', 'SV.'), { id: 'r3', version: 4 });
const R1 = roomOf('Phòng 1', layout('SS'), { id: 'r1' });
/** Phòng server trả về sau khi nhận `body`. */
const stored = (body: RoomInput, version: number, over: Partial<RoomView> = {}) => roomOf(body.name, structuredClone(body.layout), { id: 'r3', version, ...over });

const LOST = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
const UNKNOWN = 'Chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa';
const MOVED = 'Phòng này vừa được người khác sửa.';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[\s\u00a0]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code: string, message = 'x', details: object = {}) => r.flush({ code, message, details }, { status, statusText: 'x' });
const changed = (r: TestRequest) => refuse(r, 409, 'ROOM_CHANGED', 'Phòng này vừa được người khác sửa');
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

async function setup(cinemas: AdminCinemaView[] = [Q1, TD]) {
  // Route thật của app trong khung thật, chỉ thay phần tải lazy và guard đăng nhập.
  const pages = routes.flatMap((r) => r.children ?? []).filter((r) => r.path!.startsWith('cum-rap'));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{
          path: '',
          component: AdminShell,
          children: [...pages.map((r) => ({ ...r, loadComponent: undefined, canActivate: [], component: r.path === 'cum-rap' ? Blank : EditorPage })), { path: '**', component: Blank }],
        }],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_REFUNDS,
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const rap = TestBed.inject(RapStore);
  const unsaved = TestBed.inject(UnsavedChanges);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await load;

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
    expect(list.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  const reply = async (r: TestRequest, body: object) => {
    r.flush(body);
    await settle();
  };
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  const buttons = (label: string) => $$<HTMLButtonElement>('button, a').filter((b) => text(b) === label || b.getAttribute('aria-label') === label);
  /** Hộp thoại đứng sau trang trong DOM nên nút trùng tên thì lấy nút của hộp. */
  const button = (label: string) => buttons(label).at(-1)!;
  const click = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled ?? false]).toEqual([label, false]);
    b.focus();
    b.click();
    await settle();
  };
  const saveButton = () => button('Lưu sơ đồ');
  const save = () => click('Lưu sơ đồ');
  const at = (row: number, col: number) => $<HTMLButtonElement>(`[data-seat="${row}:${col}"]`) ?? $<HTMLButtonElement>(`[data-cell="${'ABCDEFGHIJ'[row]}:${col}"]`)!;
  /** Chọn công cụ rồi bấm một ô. */
  const paint = async (tool: string, row: number, col: number) => {
    await click(tool);
    at(row, col).click();
    await settle();
  };
  const press = async (key: string, over: KeyboardEventInit = {}, target: Element = document.activeElement ?? document.body) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...over });
    target.dispatchEvent(e);
    await settle();
    return e.defaultPrevented;
  };
  const nameBox = () => $$('.cb-field').find((f) => text(f.querySelector('label')).startsWith('Tên phòng'))!.querySelector('input')!;
  const nameError = () => {
    const f = nameBox().closest('.cb-field')!;
    return f.classList.contains('cb-field--error') ? text(f.querySelector('.cb-field__hint')) : '';
  };
  const typeName = async (value: string) => {
    nameBox().value = value;
    nameBox().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const stats = () => $$('section[aria-labelledby="ed-stat"] b.ad-num').map(text);
  const checks = () => $$('section[aria-labelledby="ed-check"] > :not(h2)').map(text);
  const banner = () => text($('.ad-banner--danger[role="alert"]'));
  const marked = () => $$('.cb-seat--sel, .cb-cell-empty--sel').map((x) => x.getAttribute('data-seat') ?? 'cell:' + x.getAttribute('data-cell'));
  const line = () => text($('.ed-line'));
  const spoken = () => text($('.cb-seatmap > .cb-sr'));
  const pressed = () => $$('.ad-seg [aria-pressed="true"]').map(text);
  const dialog = () => text($('.cb-dialog h2'));
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const go = async (url: string) => {
    void harness.navigateByUrl(url);
    await settle();
  };
  const edit = async (room = R3, others: RoomView[] = [R1]) => {
    await go(`/cum-rap/phong/${room.id}`);
    await reply(one('GET', roomUrl(room.id)), room);
    await reply(one('GET', roomsUrl(room.cinemaId)), [...others, room]);
  };
  /** Mở trang phòng mới, dừng ở hộp Bắt đầu sơ đồ. */
  const start = async (rooms: RoomView[] = [R1, R3], cinemaId = 'c1') => {
    await go(`/cum-rap/${cinemaId}/phong-moi`);
    await reply(one('GET', roomsUrl(cinemaId)), rooms);
  };
  /** Phòng mới 1 hàng × 3 ghế, tô ghế đầu thành VIP. */
  const add = async (rooms: RoomView[] = [R1, R3], cinemaId = 'c1') => {
    await start(rooms, cinemaId);
    const [rowsBox, colsBox] = $$<HTMLInputElement>('.cb-dialog input');
    for (const [box, value] of [[rowsBox, '1'], [colsBox, '3']] as const) {
      box.value = value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await settle();
    await click('Tạo sơ đồ');
    await paint('VIP', 0, 0);
  };
  return {
    ctrl, router, rap, unsaved, harness, $, $$, settle, one, reply, after, buttons, button, click, saveButton, save, at, paint, press, nameBox, nameError, typeName, stats, checks,
    banner, marked, line, spoken, pressed, dialog, toasts, go, edit, start, add,
  };
}

describe('EditorPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    FakeResizeObserver.install();
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    setOnLine(true);
  });

  describe('mở phòng cũ', () => {
    it('đủ chữ, số liệu như bản thiết kế; chưa đổi gì thì khóa lưu', async () => {
      const { edit, $, $$, stats, checks, pressed, line, nameBox, saveButton, button, ctrl, unsaved } = await setup();
      await edit(roomOf('Phòng 3', LAYOUTS.p3, { id: 'r3', onSaleShows: 14 }));
      expect([text($('nav[aria-label="Đường dẫn"]')), $('nav[aria-label="Đường dẫn"] a')!.getAttribute('href')]).toEqual(['Cụm rạp & Phòng chiếu/Mây Xanh Quận 1', '/cum-rap']);
      expect(text($('h1'))).toBe('Trình vẽ sơ đồ ghế · Phòng 3');
      expect(text($('.ad-banner[role="note"]'))).toBe('Phòng 3 đang có 14 suất mở bán. Thay đổi chỉ áp dụng cho các suất mở bán sau này; vé đã bán giữ nguyên ghế.');
      expect($$('[role="toolbar"] button').map((b) => [text(b), b.title])).toEqual([
        ['Chọn', 'Chọn ô để xem'], ['Thường', 'Vẽ ghế thường'], ['VIP', 'Vẽ ghế VIP'], ['Đôi', 'Vẽ ghế đôi, chiếm 2 ô liền'], ['Lối đi', 'Xóa ô thành lối đi'],
        ['Ghế hỏng', 'Đánh dấu ghế hỏng, không bán'],
      ]);
      expect([button('Hoàn tác').title, button('Làm lại').title]).toEqual(['Hoàn tác (Ctrl Z)', 'Làm lại (Ctrl Shift Z)']);
      expect([button('Hoàn tác').disabled, button('Làm lại').disabled, saveButton().disabled]).toEqual([true, true, true]);
      expect(pressed()).toEqual(['Chọn', 'Trái → phải']);
      expect([stats(), nameBox().value, nameBox().maxLength]).toEqual([['158', '40', '9 (18 chỗ)', '2', '205'], 'Phòng 3', 40]);
      expect($$('section[aria-labelledby="ed-stat"] li').map((li) => text(li.querySelector('span:nth-child(2)')))).toEqual(['Ghế thường', 'Ghế VIP', 'Ghế đôi', 'Ghế hỏng, không bán']);
      expect(checks()).toEqual(['Mọi hàng đều có tên (A–L)', 'Số ghế tự đánh lại sau mỗi lần sửa']);
      expect(line()).toBe('12 hàng × 20 cộtĐổi kích thước·Kéo chuột qua nhiều ô để tô cả vùng bằng công cụ đang chọn');
      expect($$('.cb-seat')).toHaveLength(207);
      expect(await unsaved.confirm()).toBe(true);
      ctrl.verify();
    });

    it('nhãn ghế cho trình đọc màn hình không có giá mẫu', async () => {
      const { edit, at } = await setup();
      await edit();
      expect(at(1, 1).getAttribute('aria-label')).toBe('Ghế B2, VIP, còn trống');
    });

    it('phòng chưa mở bán suất nào thì không có dải cảnh báo', async () => {
      const { edit, $$ } = await setup();
      await edit();
      expect($$('.ad-banner')).toEqual([]);
    });

    it('tô VIP một ô: thống kê đổi, lưu gửi version và sơ đồ đúng, về Cụm rạp, không hỏi', async () => {
      const { edit, paint, stats, save, one, reply, router, toasts, unsaved, ctrl, saveButton } = await setup();
      await edit();
      expect(stats()).toEqual(['4', '1', '0 (0 chỗ)', '0', '5']);
      await paint('VIP', 0, 1);
      expect([stats(), saveButton().disabled]).toEqual([['3', '2', '0 (0 chỗ)', '0', '5'], false]);
      await save();
      const r = one('PUT', roomUrl('r3'));
      expect(r.request.body).toEqual({ name: 'Phòng 3', layout: layout('SVS', 'SV.'), version: 4 });
      const asked = vi.spyOn(unsaved, 'confirm');
      await reply(r, stored(r.request.body, 5));
      expect([router.url, toasts(), unsaved.asking()]).toEqual(['/cum-rap', ['Đã lưu Phòng 3'], false]);
      expect(await asked.mock.results[0].value).toBe(true);
      ctrl.verify();
    });

    it('đủ năm công cụ', async () => {
      const { edit, paint, save, one } = await setup();
      await edit(roomOf('Phòng 3', layout('SSSSSS'), { id: 'r3' }));
      await paint('VIP', 0, 0);
      await paint('Đôi', 0, 1);
      await paint('Lối đi', 0, 3);
      await paint('Ghế hỏng', 0, 4);
      await paint('Thường', 0, 0);
      await save();
      expect(drawn(one('PUT', roomUrl('r3')).request.body.layout)).toEqual(['SD-.sS']);
    });

    it('hoàn tác về đầu thì khóa lưu lại, rời trang không hỏi; làm lại thì mở ra', async () => {
      const { edit, paint, click, saveButton, stats, unsaved, button } = await setup();
      await edit();
      await paint('VIP', 0, 1);
      await paint('VIP', 0, 0);
      await click('Hoàn tác');
      expect([stats()[1], saveButton().disabled]).toEqual(['2', false]);
      await click('Hoàn tác');
      expect([stats()[1], saveButton().disabled, button('Hoàn tác').disabled]).toEqual(['1', true, true]);
      expect(await unsaved.confirm()).toBe(true);
      // nút vừa bấm bị khóa thì focus sang nút còn dùng được
      expect(document.activeElement).toBe(button('Làm lại'));
      await click('Làm lại');
      await click('Làm lại');
      expect([stats()[1], saveButton().disabled]).toEqual(['3', false]);
      expect(document.activeElement).toBe(button('Hoàn tác'));
    });

    it('tô lại như cũ bằng tay cũng coi là không đổi', async () => {
      const { edit, paint, saveButton, unsaved } = await setup();
      await edit();
      await paint('VIP', 0, 1);
      await paint('Thường', 0, 1);
      expect([saveButton().disabled, await unsaved.confirm()]).toEqual([true, true]);
    });

    it('đổi chiều, đổi kích thước là một bước hoàn tác; bấm trượt thì không', async () => {
      const { edit, paint, click, button, at, line, $$, settle, stats } = await setup();
      await edit();
      await click('Trái → phải');
      await paint('Lối đi', 1, 2);
      await paint('Thường', 0, 0);
      expect(button('Hoàn tác').disabled).toBe(true);
      await click('Phải → trái');
      expect(text(at(0, 0))).toBe('3');
      await click('Đổi kích thước');
      const cols = $$<HTMLInputElement>('.cb-dialog input')[1];
      cols.value = '2';
      cols.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      await click('Vẫn đổi');
      expect([line().startsWith('2 hàng × 2 cột'), $$('.cb-dialog').length, stats()[0]]).toEqual([true, 0, '3']);
      await click('Hoàn tác');
      expect([line().startsWith('2 hàng × 3 cột'), text(at(0, 0))]).toEqual([true, '3']);
      await click('Hoàn tác');
      expect([text(at(0, 0)), button('Hoàn tác').disabled]).toEqual(['1', true]);
    });

    it('Ctrl Z, Ctrl Shift Z, ⌘ Z; trong ô tên thì để trình duyệt lo', async () => {
      const { edit, paint, press, stats, nameBox, click } = await setup();
      await edit();
      await paint('VIP', 0, 0);
      await paint('VIP', 0, 1);
      expect(stats()[1]).toBe('3');
      expect([await press('z', { ctrlKey: true }, nameBox()), stats()[1]]).toEqual([false, '3']);
      expect([await press('z', { ctrlKey: true }), stats()[1]]).toEqual([true, '2']);
      expect([await press('z', { metaKey: true }, document.body), stats()[1]]).toEqual([true, '1']);
      expect([await press('Z', { ctrlKey: true, shiftKey: true }), stats()[1]]).toEqual([true, '2']);
      expect([await press('z'), stats()[1]]).toEqual([false, '2']);
      // đang mở hộp thoại thì phím tắt không đổi bản vẽ phía sau
      await click('Đổi kích thước');
      await press('z', { ctrlKey: true });
      expect(stats()[1]).toBe('2');
    });

    it('mũi tên đổi công cụ, cả nhóm là một điểm dừng Tab', async () => {
      const { edit, press, pressed, button, $$ } = await setup();
      await edit();
      button('Chọn').focus();
      await press('ArrowRight');
      expect([pressed()[0], document.activeElement === button('Thường')]).toEqual(['Thường', true]);
      await press('ArrowLeft');
      await press('ArrowLeft');
      expect([pressed()[0], $$('[role="toolbar"] button').map((b) => b.tabIndex)]).toEqual(['Ghế hỏng', [-1, -1, -1, -1, -1, 0]]);
    });

    it('màn hẹp thì chữ Đánh số xuống dòng cùng hai nút, không nằm lại một mình', async () => {
      const { edit, $ } = await setup();
      await edit();
      expect(text($('.et-dir')!.parentElement)).toBe('Đánh sốTrái → phảiPhải → trái');
    });

    it('tên trống, trùng phòng khác trong cụm thì báo ở ô tên và khóa lưu', async () => {
      const { edit, typeName, nameError, saveButton, save, one, $ } = await setup();
      await edit();
      await typeName(' phòng  1');
      expect([nameError(), saveButton().disabled]).toEqual(['Cụm này đã có Phòng 1', true]);
      await typeName('  ');
      expect([nameError(), saveButton().disabled]).toEqual(['Bạn nhập tên phòng nhé', true]);
      await typeName('Phòng 3 ');
      expect([nameError(), saveButton().disabled]).toEqual(['', true]);
      await typeName(' Phòng  IMAX ');
      expect(text($('h1'))).toBe('Trình vẽ sơ đồ ghế · Phòng 3');
      await save();
      expect(one('PUT', roomUrl('r3')).request.body).toEqual({ name: 'Phòng IMAX', layout: R3.layout, version: 4 });
    });

    it('không tải được danh sách phòng thì vẫn vẽ và lưu được', async () => {
      const { go, reply, after, one, paint, saveButton, banner } = await setup();
      await go('/cum-rap/phong/r3');
      await reply(one('GET', roomUrl('r3')), R3);
      await after(lost, one('GET', roomsUrl()));
      await paint('VIP', 0, 0);
      expect([banner(), saveButton().disabled]).toEqual(['', false]);
    });

    it('đánh số riêng: có câu nhắc, chỉ mở ra xem thì không tính là đổi', async () => {
      const { edit, $, saveButton, unsaved, paint, save, one } = await setup();
      const own = layout('SS', 'SS');
      own.seats[0].label = 'VIP-1';
      await edit(roomOf('Phòng 3', own, { id: 'r3', version: 2 }));
      expect(text($('.ad-banner[role="note"]'))).toBe('Phòng này đang đánh số riêng. Lưu lại thì số ghế đánh theo chiều đã chọn.');
      expect([saveButton().disabled, await unsaved.confirm()]).toEqual([true, true]);
      await paint('VIP', 1, 1);
      await save();
      expect(one('PUT', roomUrl('r3')).request.body.layout).toEqual(layout('SS', 'SV'));
    });

    it('đổi cụm ở thanh trên không đổi phòng đang vẽ', async () => {
      const { edit, paint, $, settle, stats, rap, ctrl, save, one, reply, router } = await setup();
      await edit();
      await paint('VIP', 0, 0);
      const top = $<HTMLSelectElement>('.ad-top select')!;
      top.value = 'c2';
      top.dispatchEvent(new Event('change'));
      await settle();
      expect([rap.cinema()?.id, text($('h1')), text($('nav[aria-label="Đường dẫn"] span:last-child')), stats()[1]]).toEqual(['c2', 'Trình vẽ sơ đồ ghế · Phòng 3', 'Mây Xanh Quận 1', '2']);
      ctrl.verify();
      await save();
      const r = one('PUT', roomUrl('r3'));
      await reply(r, stored(r.request.body, 5));
      // về đúng cụm có phòng vừa lưu
      expect([router.url, rap.cinema()?.id]).toEqual(['/cum-rap', 'c1']);
    });

    it('bấm Lưu hai lần chỉ một lời gọi; đang lưu thì không vẽ, không hoàn tác được', async () => {
      const { edit, paint, saveButton, settle, one, at, stats, button, press, nameBox, ctrl, after } = await setup();
      await edit();
      await paint('VIP', 0, 0);
      const b = saveButton();
      b.focus();
      b.click();
      b.click();
      await settle();
      const r = one('PUT', roomUrl('r3'));
      at(0, 1).click();
      await press('z', { ctrlKey: true }, document.body);
      expect([stats()[1], button('VIP').disabled, button('Hoàn tác').disabled, nameBox().readOnly, saveButton().disabled]).toEqual(['2', true, true, true, true]);
      ctrl.verify();
      await after((x) => refuse(x, 403, 'FORBIDDEN', 'Bạn không có quyền'), r);
      expect([button('VIP').disabled, saveButton().disabled, document.activeElement === saveButton()]).toEqual([false, false, true]);
    });

    it('mất mạng thì khóa lưu và nói vì sao, có mạng lại thì mở', async () => {
      const { edit, paint, saveButton, banner, settle } = await setup();
      await edit();
      await paint('VIP', 0, 0);
      setOnLine(false);
      await settle();
      expect([saveButton().disabled, banner()]).toEqual([true, 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.']);
      setOnLine(true);
      await settle();
      expect([saveButton().disabled, banner()]).toEqual([false, '']);
    });

    it('sang phòng khác thì nạp lại và xóa lịch sử', async () => {
      const { edit, paint, click, go, one, reply, nameBox, button, saveButton, dialog, stats, ctrl, pressed } = await setup();
      await edit();
      await paint('VIP', 0, 0);
      await go('/cum-rap/phong/r1');
      expect(dialog()).toBe('Bạn có thay đổi chưa lưu');
      await click('Rời trang');
      await reply(one('GET', roomUrl('r1')), R1);
      await reply(one('GET', roomsUrl()), [R1, R3]);
      expect([nameBox().value, stats()[0], button('Hoàn tác').disabled, saveButton().disabled, pressed()[0]]).toEqual(['Phòng 1', '2', true, true, 'Chọn']);
      ctrl.verify();
    });

    it.each([[404, 'NOT_FOUND'], [400, 'VALIDATION_FAILED']])('%s thì báo không tìm thấy phòng', async (status, code) => {
      const { go, one, after, $, ctrl, buttons } = await setup();
      await go('/cum-rap/phong/la');
      await after((r) => refuse(r, status, code), one('GET', roomUrl('la')));
      expect([text($('.cb-state h2, .cb-state h3, .cb-state__title')), $('cb-seat-map'), buttons('Lưu sơ đồ')]).toEqual(['Không tìm thấy phòng', null, []]);
      expect(buttons('Về Cụm rạp & Phòng chiếu')[0].getAttribute('href')).toBe('/cum-rap');
      ctrl.verify();
    });

    it('403 thì báo không có quyền; lỗi máy chủ thì thử lại được', async () => {
      const { go, one, after, reply, $, click, nameBox } = await setup();
      await go('/cum-rap/phong/r3');
      await after((r) => refuse(r, 403, 'FORBIDDEN'), one('GET', roomUrl('r3')));
      expect(text($('.cb-state'))).toContain('chưa được cấp quyền');
      await go('/cum-rap/phong/r1');
      await after((r) => refuse(r, 503, 'HTTP_503'), one('GET', roomUrl('r1')));
      expect(text($('.cb-state'))).toContain('mã lỗi 503');
      await click('Thử lại');
      await reply(one('GET', roomUrl('r1')), R1);
      expect(nameBox().value).toBe('Phòng 1');
    });
  });

  describe('chọn và kiểm lỗi', () => {
    it('công cụ Chọn chỉ tô viền và ghi ghế đang chọn', async () => {
      const { edit, at, settle, marked, line, spoken, saveButton, button } = await setup();
      await edit(roomOf('Phòng 3', layout('SVs.D-'), { id: 'r3' }));
      const tap = async (col: number) => {
        at(0, col).click();
        await settle();
        expect(spoken()).toBe(line().split('·').slice(1).join('·'));
        return [marked(), line().split('·').slice(1).join('·')];
      };
      expect(await tap(1)).toEqual([['0:1'], 'Đang chọn A2 · VIP']);
      expect(await tap(2)).toEqual([['0:2'], 'Đang chọn A3 · Thường · hỏng']);
      expect(await tap(3)).toEqual([['cell:A:3'], 'Đang chọn 1 ô']);
      expect(await tap(4)).toEqual([['0:4'], 'Đang chọn A4 · Đôi']);
      expect([saveButton().disabled, button('Hoàn tác').disabled]).toEqual([true, true]);
    });

    it('tô, hoàn tác, đổi kích thước thì bỏ chọn; đổi chiều thì vẫn đúng ghế đó', async () => {
      const { edit, at, settle, marked, line, paint, click } = await setup();
      await edit();
      at(0, 0).click();
      await settle();
      await click('Phải → trái');
      expect([marked(), line()]).toEqual([['0:0'], expect.stringContaining('Đang chọn A3 · Thường')]);
      await paint('VIP', 0, 0);
      expect(marked()).toEqual([]);
      await click('Chọn');
      at(1, 2).click();
      await settle();
      expect(marked()).toEqual(['cell:B:2']);
      await click('Hoàn tác');
      expect([marked(), line()]).toEqual([[], expect.stringContaining('Kéo chuột qua nhiều ô')]);
    });

    it('ghế đôi thiếu ô: báo lỗi, khóa lưu, bấm lỗi thì chọn đúng ghế; sửa xong thì hết', async () => {
      const { edit, checks, marked, $, line, settle, paint, saveButton, stats, typeName, at } = await setup();
      await edit(roomOf('Phòng 3', layout('SSD.', 'SSSS'), { id: 'r3' }));
      const problem = 'Hàng A, ghế A3: ghế đôi chỉ có 1 ô. Vẽ thêm ô liền bên cạnh hoặc đổi thành ghế thường.';
      // chưa chọn gì thì ghế lỗi được tô viền sẵn như bản thiết kế
      expect([checks()[0], marked(), stats()]).toEqual([problem, ['0:2'], ['6', '0', '0 (0 chỗ)', '0', '6']]);
      await typeName('Phòng khác');
      expect(saveButton().disabled).toBe(true);
      at(1, 0).click();
      await settle();
      expect(marked()).toEqual(['1:0']);
      $<HTMLButtonElement>('section[aria-labelledby="ed-check"] button')!.click();
      await settle();
      expect([marked(), line()]).toEqual([['0:2'], expect.stringContaining('Đang chọn A3 · Đôi')]);
      await paint('Đôi', 0, 2);
      expect([checks()[0], saveButton().disabled]).toEqual(['Mọi hàng đều có tên (A–B)', false]);
    });

    it('xóa hết ghế thì báo phòng chưa có ghế nào và khóa lưu', async () => {
      const { edit, paint, checks, saveButton, $ } = await setup();
      await edit(R1);
      await paint('Lối đi', 0, 0);
      await paint('Lối đi', 0, 1);
      expect([checks()[0], saveButton().disabled, $('section[aria-labelledby="ed-check"] button')]).toEqual(['Phòng chưa có ghế nào.', true, null]);
    });

    it('tô xong thì đọc cho trình đọc màn hình, kể cả khi trùng câu trước', async () => {
      const { edit, paint, spoken, at, settle, $ } = await setup();
      await edit(roomOf('Phòng 3', layout('SSSS.'), { id: 'r3' }));
      await paint('VIP', 0, 0);
      expect(spoken()).toBe('Đã tô 1 ô: VIP');
      const raw = $('.cb-seatmap > .cb-sr')!.textContent;
      at(0, 1).click();
      await settle();
      expect([spoken(), $('.cb-seatmap > .cb-sr')!.textContent === raw]).toEqual(['Đã tô 1 ô: VIP', false]);
      await paint('Đôi', 0, 2);
      expect(spoken()).toBe('Đã tô 2 ô: Đôi');
      await paint('Ghế hỏng', 0, 2);
      expect(spoken()).toBe('Đã tô 2 ô: Ghế hỏng');
      await paint('Ghế hỏng', 0, 2);
      expect(spoken()).toBe('Đã bỏ dấu hỏng 2 ô');
    });
  });

  describe('xem như khách thấy', () => {
    const PRICES = { NORMAL: 75000, VIP: 95000, COUPLE: 0 };

    it('nền tối và màu rạp chỉ ở vùng xem; quay lại thì còn hoàn tác được', async () => {
      const { edit, paint, click, one, reply, $, $$, stats, button, press, saveButton } = await setup();
      await edit();
      await paint('Ghế hỏng', 0, 0);
      await click('Xem như khách thấy');
      await reply(one('GET', pricesUrl()), PRICES);
      const dark = $('[data-theme="dark"]')!;
      expect([$$('[data-theme]').length, dark.getAttribute('data-brand'), dark.contains($('cb-seat-map')), dark.contains($('.ad-head'))]).toEqual([1, '#2f80ed', true, false]);
      expect(dark.style.getPropertyValue('--brand-soft')).toBe('#132b4d');
      expect($('.ad')!.hasAttribute('data-theme')).toBe(false);
      expect([$('.cb-seatmap--customer') !== null, $$('.cb-seatmap .cb-seat--blocked').map((s) => s.getAttribute('data-seat')), $$('.cb-cell-empty')]).toEqual([true, ['0:0'], []]);
      expect($$('.cb-legend__group')[0].textContent!.replace(/\s+/g, ' ')).toContain('Thường · 75.000 ₫');
      expect([...$$('.cb-legend__group')[0].querySelectorAll('.cb-legend__item')].map(text)).toEqual(['Thường · 75.000 ₫', 'VIP · 95.000 ₫', 'Đôi']);
      expect([$$<HTMLButtonElement>('[role="toolbar"] button').every((b) => b.disabled), button('Hoàn tác').disabled, $('.ed-line'), saveButton().disabled]).toEqual([true, true, null, false]);
      await press('z', { ctrlKey: true }, document.body);
      expect(stats()[3]).toBe('1');
      await click('Quay lại trình vẽ');
      expect([$('[data-theme]'), $('.cb-seatmap--editor') !== null, stats()[3]]).toEqual([null, true, '1']);
      await click('Hoàn tác');
      expect(stats()[3]).toBe('0');
    });

    it('không tải được giá thì chú thích không có giá, không lộ giá mẫu', async () => {
      const { edit, click, one, after, $$, at } = await setup();
      await edit();
      await click('Xem như khách thấy');
      await after(lost, one('GET', pricesUrl()));
      expect([...$$('.cb-legend__group')[0].querySelectorAll('.cb-legend__item')].map(text)).toEqual(['Thường', 'VIP', 'Đôi']);
      expect(at(0, 0).getAttribute('aria-label')).toBe('Ghế A1, Thường, còn trống');
    });

    it('cụm chưa có trong danh sách đã tải thì vẫn vẽ và xem được, chỉ thiếu tên cụm', async () => {
      const { edit, click, one, reply, $, $$ } = await setup([TD]);
      await edit();
      expect(text($('nav[aria-label="Đường dẫn"]'))).toBe('Cụm rạp & Phòng chiếu');
      await click('Xem như khách thấy');
      await reply(one('GET', pricesUrl()), PRICES);
      expect($$('.cb-seatmap--customer')).toHaveLength(1);
    });

    it('bấm một lỗi thì về trình vẽ và chọn ghế lỗi', async () => {
      const { edit, click, one, reply, $, settle, marked } = await setup();
      await edit(roomOf('Phòng 3', layout('SSD.'), { id: 'r3' }));
      await click('Xem như khách thấy');
      await reply(one('GET', pricesUrl()), PRICES);
      $<HTMLButtonElement>('section[aria-labelledby="ed-check"] button')!.click();
      await settle();
      expect([$('.cb-seatmap--editor') !== null, marked()]).toEqual([true, ['0:2']]);
    });
  });

  describe('lưu khi mất phản hồi hoặc có người khác sửa', () => {
    /** Mở Phòng 3, tô ghế A1 thành VIP rồi bấm lưu. */
    const saving = async () => {
      const t = await setup();
      await t.edit();
      await t.paint('VIP', 0, 0);
      await t.save();
      return { ...t, put: () => t.one('PUT', roomUrl('r3')), get: () => t.one('GET', roomUrl('r3')) };
    };
    const THEIRS = roomOf('Phòng 3', layout('SSS', 'VVV'), { id: 'r3', version: 5 });

    it('sửa mất phản hồi mà server đã có đúng bản đó thì coi là đã lưu', async () => {
      const { put, get, after, reply, router, toasts, ctrl } = await saving();
      const r = put();
      await after(lost, r);
      await reply(get(), stored(r.request.body, 5));
      expect([router.url, toasts()]).toEqual(['/cum-rap', ['Đã lưu Phòng 3']]);
      ctrl.verify();
    });

    it('mất phản hồi mà server còn bản cũ thì báo chưa lưu, bấm lại thì xem trước rồi gửi', async () => {
      const { put, get, after, reply, banner, stats, save, router, unsaved } = await saving();
      await after(lost, put());
      await reply(get(), R3);
      expect([banner(), stats()[1]]).toEqual([LOST, '2']);
      void unsaved.confirm();
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(false);
      await save();
      await reply(get(), R3);
      const r = put();
      expect(r.request.body.version).toBe(4);
      await reply(r, stored(r.request.body, 5));
      expect(router.url).toBe('/cum-rap');
    });

    it('mất cả phản hồi lẫn lượt xem thì nói chưa rõ; bấm lại thấy đã lưu thì không gửi nữa', async () => {
      const { put, get, after, reply, banner, save, router, ctrl } = await saving();
      const r = put();
      await after((x) => refuse(x, 502, 'BAD_GATEWAY'), r);
      await after(lost, get());
      expect(banner()).toBe(`${UNKNOWN} nhé.`);
      await save();
      await after(lost, get());
      expect(banner()).toBe(`${UNKNOWN} nhé.`);
      ctrl.verify();
      await save();
      await reply(get(), stored(r.request.body, 5));
      expect(router.url).toBe('/cum-rap');
      ctrl.verify();
    });

    it('chưa rõ đã lưu mà hoàn tác về đầu thì vẫn lưu được và vẫn hỏi khi rời', async () => {
      const { put, get, after, reply, click, saveButton, unsaved, save, router } = await saving();
      const first = put();
      await after(lost, first);
      await after(lost, get());
      await click('Hoàn tác');
      expect(saveButton().disabled).toBe(false);
      void unsaved.confirm();
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(false);
      // Server đã ghi bản trước: lưu lại phải gửi đúng bản gốc, theo version mới.
      await save();
      await reply(get(), stored(first.request.body, 5));
      const r = put();
      expect([r.request.body.version, drawn(r.request.body.layout)]).toEqual([5, drawn(R3.layout)]);
      await reply(r, stored(r.request.body, 6));
      expect([router.url, unsaved.asking()]).toEqual(['/cum-rap', false]);
    });

    it('409 thì giữ bản vẽ, cho lấy bản mới hoặc lưu đè', async () => {
      const { put, get, after, reply, banner, stats, saveButton, button, click, dialog, nameBox, unsaved, paint, ctrl } = await saving();
      await after(changed, put());
      await reply(get(), THEIRS);
      expect([banner().startsWith(MOVED), stats()[1], saveButton().disabled]).toEqual([true, '2', true]);
      expect([button('Lấy bản mới').disabled, button('Lưu đè bản đó').disabled, document.activeElement === button('Lấy bản mới')]).toEqual([false, false, true]);
      // vẫn vẽ tiếp được trong lúc chọn
      await paint('VIP', 0, 1);
      expect(stats()[1]).toBe('3');
      await click('Lấy bản mới');
      expect(dialog()).toBe('Lấy bản mới?');
      await click('Để sau');
      expect([dialog(), stats()[1]]).toEqual(['', '3']);
      await click('Lấy bản mới');
      await click('Lấy bản mới');
      expect([dialog(), banner(), stats()[1], nameBox().value, button('Hoàn tác').disabled, saveButton().disabled]).toEqual(['', '', '3', 'Phòng 3', true, true]);
      expect([await unsaved.confirm(), document.activeElement === button('VIP')]).toEqual([true, true]);
      ctrl.verify();
    });

    it('lấy bản mới rồi vẽ tiếp thì gửi theo version mới', async () => {
      const { put, get, after, reply, click, paint, save } = await saving();
      await after(changed, put());
      await reply(get(), THEIRS);
      await click('Lấy bản mới');
      await click('Lấy bản mới');
      await paint('Lối đi', 0, 0);
      await save();
      expect(put().request.body).toEqual({ name: 'Phòng 3', layout: layout('.SS', 'VVV'), version: 5 });
    });

    it('lưu đè thì gửi lại với version vừa đọc; lại có người lưu tiếp thì lại báo', async () => {
      const { put, get, after, reply, click, banner, router, toasts, stats } = await saving();
      await after(changed, put());
      await reply(get(), THEIRS);
      await click('Lưu đè bản đó');
      const again = put();
      expect(again.request.body).toEqual({ name: 'Phòng 3', layout: layout('VSS', 'SV.'), version: 5 });
      await after(changed, again);
      await reply(get(), { ...THEIRS, name: 'Phòng 3B', version: 6 });
      expect([banner().startsWith(MOVED), stats()[1]]).toEqual([true, '2']);
      await click('Lưu đè bản đó');
      const last = put();
      expect(last.request.body.version).toBe(6);
      await reply(last, stored(last.request.body, 7));
      expect([router.url, toasts()]).toEqual(['/cum-rap', ['Đã lưu Phòng 3']]);
    });

    it('đang có lỗi thì chưa cho lưu đè', async () => {
      const { put, get, after, reply, typeName, button } = await saving();
      await after(changed, put());
      await reply(get(), THEIRS);
      await typeName('Phòng 1');
      expect([button('Lưu đè bản đó').disabled, button('Lấy bản mới').disabled]).toEqual([true, false]);
    });

    it('409 vì chính lần lưu trước của mình thì coi là đã lưu', async () => {
      const { put, get, after, reply, router, toasts, banner } = await saving();
      const r = put();
      await after(changed, r);
      await reply(get(), stored(r.request.body, 5));
      expect([router.url, toasts(), banner()]).toEqual(['/cum-rap', ['Đã lưu Phòng 3'], '']);
    });

    it('lần trước mất phản hồi rồi ghi xong muộn, vẽ tiếp và lưu lại: không báo người khác sửa', async () => {
      const { put, get, after, reply, paint, save, banner, router } = await saving();
      const first = put();
      await after(lost, first);
      await reply(get(), R3);
      await paint('VIP', 0, 1);
      await save();
      // lượt xem trước khi gửi vẫn thấy bản cũ, rồi bản đầu mới ghi xong
      await reply(get(), R3);
      await after(changed, put());
      await reply(get(), stored(first.request.body, 5));
      const second = put();
      expect([banner(), second.request.body]).toEqual(['', { name: 'Phòng 3', layout: layout('VVS', 'SV.'), version: 5 }]);
      await reply(second, stored(second.request.body, 6));
      expect(router.url).toBe('/cum-rap');
    });

    it('409 mà server chỉ khác version thì gửi tiếp đúng một lần', async () => {
      const { put, get, after, reply, banner, ctrl } = await saving();
      await after(changed, put());
      await reply(get(), { ...R3, version: 9 });
      const again = put();
      expect(again.request.body.version).toBe(9);
      await after(changed, again);
      await reply(get(), { ...R3, version: 10 });
      expect(banner()).toBe('Phòng này vừa được người khác sửa');
      ctrl.verify();
    });

    it('409 mà chưa tải được bản mới thì nói rõ, bấm lại thì xem bản mới trước', async () => {
      const { put, get, after, reply, banner, save, ctrl } = await saving();
      await after(changed, put());
      await after(lost, get());
      expect(banner()).toBe('Phòng này vừa được người khác sửa nhưng chưa tải được bản mới. Bạn bấm lưu lại nhé.');
      await save();
      await reply(get(), THEIRS);
      expect(banner().startsWith(MOVED)).toBe(true);
      ctrl.verify();
    });

    it('server từ chối thì hiện lý do của server', async () => {
      const { put, after, banner, unsaved } = await saving();
      await after((r) => refuse(r, 400, 'LAYOUT_INVALID', 'Sơ đồ phòng chưa hợp lệ', { errors: ['Nhãn ghế A1 bị trùng', 'Nhãn ghế A2 bị trùng'] }), put());
      expect(banner()).toBe('Sơ đồ phòng chưa hợp lệ: Nhãn ghế A1 bị trùng');
      void unsaved.confirm();
      expect(unsaved.asking()).toBe(true);
    });

    it('rời trang lúc đang lưu: không kéo về Cụm rạp, vẫn báo đã lưu', async () => {
      const { put, go, click, reply, router, toasts } = await saving();
      const r = put();
      await go('/tong-quan');
      await click('Rời trang');
      expect(router.url).toBe('/tong-quan');
      await reply(r, stored(r.request.body, 5));
      expect([router.url, toasts()]).toEqual(['/tong-quan', ['Đã lưu Phòng 3']]);
    });
  });

  describe('phòng mới', () => {
    it('tên là số kế tiếp, hỏi cách bắt đầu; Để sau thì về Cụm rạp, không hỏi gì thêm', async () => {
      const { start, $, dialog, nameBox, click, router, stats, checks, line, unsaved } = await setup();
      await start([R1, R3, roomOf('Phòng IMAX 2027', R1.layout), roomOf('phòng  12', R1.layout)]);
      expect([text($('h1')), dialog(), nameBox().value]).toEqual(['Trình vẽ sơ đồ ghế · Phòng 13', 'Bắt đầu sơ đồ Phòng 13', 'Phòng 13']);
      expect([text($('nav[aria-label="Đường dẫn"] span:last-child')), stats(), line().startsWith('10 hàng × 14 cột')]).toEqual(['Mây Xanh Quận 1', ['0', '0', '0 (0 chỗ)', '0', '0'], true]);
      expect(checks()).toEqual(['Mọi hàng đều có tên (A–J)', 'Số ghế tự đánh lại sau mỗi lần sửa']);
      expect(await unsaved.confirm()).toBe(true);
      await click('Để sau');
      expect([router.url, unsaved.asking()]).toEqual(['/cum-rap', false]);
    });

    it('cụm chưa có phòng thì tên là Phòng 1', async () => {
      const { start, nameBox } = await setup();
      await start([]);
      expect(nameBox().value).toBe('Phòng 1');
    });

    it('từ mẫu Vừa: lưu được ngay, POST vào cụm trên địa chỉ, về đúng cụm đó', async () => {
      const { start, click, save, one, reply, router, rap, toasts, button, ctrl, unsaved } = await setup();
      await start([], 'c2');
      await click('Tạo sơ đồ');
      expect([button('Hoàn tác').disabled, document.activeElement === button('Chọn')]).toEqual([true, true]);
      expect(rap.cinema()?.id).toBe('c1');
      await save();
      await reply(one('GET', roomsUrl('c2')), []);
      const r = one('POST', roomsUrl('c2'));
      expect(r.request.body).toEqual({ name: 'Phòng 1', layout: toLayout(template('medium'), 'ltr') });
      await reply(r, stored(r.request.body, 0, { id: 'n1', cinemaId: 'c2' }));
      expect([router.url, toasts(), rap.cinema()?.id, unsaved.asking()]).toEqual(['/cum-rap', ['Đã lưu Phòng 1'], 'c2', false]);
      ctrl.verify();
    });

    it('tự nhập cỡ thì ra toàn ghế thường; rời trang khi chưa lưu thì hỏi', async () => {
      const { add, stats, go, dialog, click, router } = await setup();
      await add();
      expect(stats()).toEqual(['2', '1', '0 (0 chỗ)', '0', '3']);
      await go('/cum-rap');
      expect([dialog(), router.url]).toEqual(['Bạn có thay đổi chưa lưu', '/cum-rap/c1/phong-moi']);
      await click('Ở lại');
      expect([dialog(), stats()[1]]).toEqual(['', '1']);
      await go('/cum-rap');
      await click('Rời trang');
      expect(router.url).toBe('/cum-rap');
    });

    it('người khác vừa thêm phòng trùng tên thì báo ở ô tên, chưa gửi', async () => {
      const { add, save, one, reply, nameError, nameBox, ctrl, typeName, saveButton } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3, roomOf('Phòng 4', R1.layout, { id: 'x' })]);
      expect([nameError(), document.activeElement === nameBox(), saveButton().disabled]).toEqual(['Cụm này đã có Phòng 4', true, true]);
      ctrl.verify();
      await typeName('Phòng 5');
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3, roomOf('Phòng 4', R1.layout, { id: 'x' })]);
      expect(one('POST', roomsUrl()).request.body.name).toBe('Phòng 5');
    });

    it('rời trang khi chưa gửi thì không tạo phòng', async () => {
      const { add, save, go, click, one, reply, router, toasts, ctrl } = await setup();
      await add();
      await save();
      const list = one('GET', roomsUrl());
      await go('/tong-quan');
      await click('Rời trang');
      await reply(list, [R1, R3]);
      ctrl.verify();
      expect([router.url, toasts()]).toEqual(['/tong-quan', []]);
    });

    it('rời trang rồi mới mất phản hồi thì không hỏi server nữa', async () => {
      const { add, save, go, click, one, reply, after, ctrl } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3]);
      const r = one('POST', roomsUrl());
      await go('/tong-quan');
      await click('Rời trang');
      await after(lost, r);
      ctrl.verify();
    });

    it('thêm phòng mất phản hồi: không tạo phòng thứ hai', async () => {
      const { add, save, one, reply, after, router, toasts, ctrl } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3]);
      const r = one('POST', roomsUrl());
      expect(r.request.body).toEqual({ name: 'Phòng 4', layout: layout('VSS') });
      await after(lost, r);
      await reply(one('GET', roomsUrl()), [R1, R3, stored(r.request.body, 0, { id: 'n1' })]);
      expect([router.url, toasts()]).toEqual(['/cum-rap', ['Đã lưu Phòng 4']]);
      ctrl.verify();
    });

    it('mất cả phản hồi lẫn lượt xem, vẽ tiếp rồi lưu lại: sửa đúng phòng vừa tạo', async () => {
      const { add, save, one, reply, after, banner, paint, typeName, router, ctrl, $ } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3]);
      const first = one('POST', roomsUrl());
      await after(lost, first);
      await after(lost, one('GET', roomsUrl()));
      expect(banner()).toBe(`${UNKNOWN}, không sợ tạo hai phòng.`);
      await paint('VIP', 0, 1);
      await typeName('Phòng 7');
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3, stored(first.request.body, 0, { id: 'n1' })]);
      const r = one('PUT', roomUrl('n1'));
      expect(r.request.body).toEqual({ name: 'Phòng 7', layout: layout('VVS'), version: 0 });
      await after((x) => refuse(x, 403, 'FORBIDDEN', 'Bạn không có quyền'), r);
      expect([banner(), text($('h1'))]).toEqual(['Bạn không có quyền', 'Trình vẽ sơ đồ ghế · Phòng 4']);
      await save();
      const again = one('PUT', roomUrl('n1'));
      await reply(again, stored(again.request.body, 1, { id: 'n1' }));
      expect(router.url).toBe('/cum-rap');
      ctrl.verify();
    });

    it('phòng trùng tên mà khác sơ đồ đã gửi thì không phải phòng vừa thêm', async () => {
      const { add, save, one, reply, after, banner, nameError } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3]);
      const r = one('POST', roomsUrl());
      await after(lost, r);
      await reply(one('GET', roomsUrl()), [R1, R3]);
      expect(banner()).toBe(LOST);
      await save();
      // sơ đồ khác bản đã gửi: không phải phòng của mình
      await reply(one('GET', roomsUrl()), [R1, R3, roomOf('Phòng 4', layout('SSS'), { id: 'x' })]);
      expect([nameError(), banner()]).toEqual(['Cụm này đã có Phòng 4', '']);
    });

    it('phòng có từ trước, người khác vừa sửa thành giống hệt bản mình gửi: không nhận nhầm là phòng vừa thêm', async () => {
      const { add, save, one, reply, after, nameError, toasts, ctrl } = await setup();
      await add();
      await save();
      await reply(one('GET', roomsUrl()), [R1, R3]);
      const r = one('POST', roomsUrl());
      await after(lost, r);
      await reply(one('GET', roomsUrl()), [R1, R3]);
      await save();
      await reply(one('GET', roomsUrl()), [R1, stored(r.request.body, 5, { id: 'r3' })]);
      expect([toasts(), nameError()]).toEqual([[], 'Cụm này đã có Phòng 4']);
      ctrl.verify();
    });

    it('cụm trên địa chỉ không có trong danh sách của người này thì ra màn lỗi, không gọi gì', async () => {
      const { go, $, ctrl, buttons } = await setup([Q1]);
      await go('/cum-rap/c2/phong-moi');
      expect([text($('.cb-state h2, .cb-state h3, .cb-state__title')), $('.cb-dialog'), buttons('Lưu sơ đồ')]).toEqual(['Không tìm thấy cụm rạp', null, []]);
      ctrl.verify();
    });

    it('không tải được danh sách phòng thì báo lỗi và thử lại được', async () => {
      const { go, one, after, reply, $, click, dialog } = await setup();
      await go('/cum-rap/c1/phong-moi');
      await after(lost, one('GET', roomsUrl()));
      expect([$('.cb-dialog'), $('.cb-state') !== null]).toEqual([null, true]);
      await click('Thử lại');
      await reply(one('GET', roomsUrl()), [R1]);
      expect(dialog()).toBe('Bắt đầu sơ đồ Phòng 2');
    });
  });
});
