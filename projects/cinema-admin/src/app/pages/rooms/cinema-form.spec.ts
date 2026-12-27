import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdminCinemaView, CinemaInput } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { CinemaFormComponent } from './cinema-form';
import { Q1, TD } from './rooms.fixture';

const LOST = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
const UNKNOWN = 'Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa, không sợ tạo hai cụm.';
const TAKEN = 'Rạp đã có cụm tên này';
const NEW: AdminCinemaView = { id: 'c9', name: 'Thử 6b', address: '1 đường Biển', openingHours: '08:00 – 24:00', roomCount: 0 };
const BODY: CinemaInput = { name: NEW.name, address: NEW.address, openingHours: NEW.openingHours };

@Component({
  imports: [CinemaFormComponent],
  template: `
    @if (shown()) {
      <app-cinema-form [edit]="edit()" [offline]="offline()" (saved)="saved.push($event); shown.set(false)" (dismiss)="closed = closed + 1; shown.set(false)" />
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly edit = signal<AdminCinemaView | undefined>(undefined);
  readonly offline = signal(false);
  readonly saved: AdminCinemaView[] = [];
  closed = 0;
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code = 'X', message = 'x') => r.flush({ code, message, details: {} }, { status, statusText: 'x' });

async function setup(edit?: AdminCinemaView) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const ctrl = TestBed.inject(HttpTestingController);
  const session = TestBed.inject(SessionStore);
  const rap = TestBed.inject(RapStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush([Q1, TD]);
  await load;

  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  host.edit.set(edit);
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  const field = (label: string) => $$('.cb-field').find((f) => text(f.querySelector('label')).replace('*', '') === label)!;
  const control = (label: string) => field(label).querySelector('input')!;
  const hint = (label: string) => text(field(label).querySelector('.cb-field__hint'));
  const type = async (label: string, value: string) => {
    const el = control(label);
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const fill = async (r: CinemaInput = BODY) => {
    await type('Tên cụm rạp', r.name);
    await type('Địa chỉ', r.address ?? '');
    await type('Giờ mở cửa', r.openingHours ?? '');
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label || b.getAttribute('aria-label') === label)!;
  const saveButton = () => button('Lưu cụm rạp');
  const save = async () => {
    expect(saveButton().disabled).toBe(false);
    saveButton().focus();
    saveButton().click();
    await settle();
  };
  const alert = () => text($('.cb-dialog__body [role="alert"]'));
  const calls = () => ctrl.match(() => true).map((r) => `${r.request.method} ${r.request.url}`);
  const one = (method: string, url: string) => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => `${method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  /** Trả lời lượt xem danh sách. */
  const list = (cinemas: AdminCinemaView[]) => after((r) => r.flush(cinemas), one('GET', CINEMAS_URL));
  const noList = () => after(lost, one('GET', CINEMAS_URL));
  const post = () => one('POST', CINEMAS_URL);
  const put = (id: string) => one('PUT', `${CINEMAS_URL}/${id}`);
  const names = () => rap.cinemas().map((c) => c.name);
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  await settle();
  return { fixture, host, session, rap, $, $$, settle, field, control, hint, type, fill, button, saveButton, save, alert, calls, after, list, noList, post, put, names, toasts };
}

describe('CinemaFormComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  describe('thêm', () => {
    it('hộp trống, đứng sẵn ở ô tên, có gợi ý giờ', async () => {
      const { $, control, hint, field, button } = await setup();
      expect([text($('.cb-dialog__title')), $('[role="dialog"]')?.getAttribute('aria-modal')]).toEqual(['Thêm cụm rạp', 'true']);
      expect(['Tên cụm rạp', 'Địa chỉ', 'Giờ mở cửa'].map((l) => control(l).value)).toEqual(['', '', '']);
      expect(document.activeElement).toBe(control('Tên cụm rạp'));
      expect([control('Tên cụm rạp').required, control('Tên cụm rạp').maxLength]).toEqual([true, 80]);
      expect(hint('Giờ mở cửa')).toBe('Ví dụ 08:00 – 24:00');
      expect(field('Tên cụm rạp').classList).not.toContain('cb-field--error');
      expect(button('Hủy')).toBeDefined();
    });

    it('xem danh sách rồi gửi; ô trống gửi null, cắt khoảng trắng; cụm mới có ngay trong danh sách', async () => {
      const { fill, save, list, post, host, names, toasts, after, calls } = await setup();
      await fill({ name: '  Thử  6b ', address: '  ', openingHours: '' });
      await save();
      await list([Q1, TD]);
      const r = post();
      expect(r.request.body).toEqual({ name: 'Thử 6b', address: null, openingHours: null });
      const view = { ...NEW, address: null, openingHours: null };
      await after((x) => x.flush(view), r);
      expect(host.saved).toEqual([view]);
      expect(names()).toEqual([Q1.name, TD.name, 'Thử 6b']);
      expect(toasts()).toEqual(['Đã lưu Thử 6b']);
      expect(calls()).toEqual([]);
    });

    it('bấm lưu hai lần, bấm Enter ⇒ một lần gửi; đang lưu thì khóa ô và không đóng được', async () => {
      const { fill, save, saveButton, $, $$, list, post, calls, host, control, button, settle } = await setup();
      await fill();
      await save();
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
      expect([saveButton().disabled, saveButton().getAttribute('aria-busy')]).toEqual([true, 'true']);
      expect($$('input').every((i) => (i as HTMLInputElement).readOnly)).toBe(true);
      expect([button('Đóng'), button('Hủy').disabled]).toEqual([undefined, true]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect([host.closed, control('Tên cụm rạp').value]).toEqual([0, 'Thử 6b']);
      await list([Q1, TD]);
      post();
      expect(calls()).toEqual([]);
    });

    it('bấm nền không đóng; Esc, Hủy thì đóng', async () => {
      const a = await setup();
      a.$('.cb-scrim')!.click();
      await a.settle();
      expect(a.host.closed).toBe(0);
      a.button('Hủy').click();
      expect(a.host.closed).toBe(1);
      a.host.shown.set(true);
      await a.settle();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(a.host.closed).toBe(2);
    });

    it('tên trống thì không gửi, nhắc và về ô tên; gõ vào là hết nhắc', async () => {
      const { type, save, hint, control, calls } = await setup();
      await type('Tên cụm rạp', '   ');
      expect(hint('Tên cụm rạp')).toBe('');
      await save();
      expect([hint('Tên cụm rạp'), document.activeElement]).toEqual(['Bạn nhập tên cụm rạp nhé', control('Tên cụm rạp')]);
      expect(calls()).toEqual([]);
      await type('Tên cụm rạp', 'T');
      expect(hint('Tên cụm rạp')).toBe('');
    });

    it('tên trùng thì khóa lưu, không phân biệt hoa thường và khoảng trắng', async () => {
      const { type, hint, saveButton } = await setup();
      await type('Tên cụm rạp', ' mây xanh  QUẬN 1 ');
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual([TAKEN, true]);
      await type('Tên cụm rạp', 'Mây Xanh Quận 10');
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual(['', false]);
    });

    it('người khác vừa thêm cụm cùng tên: không gửi, báo trùng', async () => {
      const { fill, save, list, hint, calls, saveButton, control } = await setup();
      await fill();
      await save();
      await list([Q1, TD, { ...NEW, id: 'cua-nguoi-khac' }]);
      expect([hint('Tên cụm rạp'), saveButton().disabled, calls()]).toEqual([TAKEN, true, []]);
      expect(document.activeElement).toBe(control('Tên cụm rạp'));
    });

    it('chưa xem được danh sách thì chưa gửi', async () => {
      const { fill, save, noList, alert, calls, saveButton, control } = await setup();
      await fill();
      await save();
      await noList();
      expect([alert(), calls(), saveButton().disabled, control('Tên cụm rạp').value]).toEqual([LOST, [], false, 'Thử 6b']);
      // nút vừa khóa làm rơi focus thì trả về
      expect(document.activeElement).toBe(saveButton());
    });
  });

  describe('thêm cụm mất phản hồi', () => {
    /** Bấm lưu, server nhận mà phản hồi mất. */
    async function dropped() {
      const t = await setup();
      await t.fill();
      await t.save();
      await t.list([Q1, TD]);
      await t.after(lost, t.post());
      return t;
    }

    it('server đã tạo: coi là đã lưu, một cụm', async () => {
      const { list, host, names, calls, toasts } = await dropped();
      await list([Q1, TD, NEW]);
      expect([host.saved, names(), toasts(), calls()]).toEqual([[NEW], [Q1.name, TD.name, NEW.name], ['Đã lưu Thử 6b'], []]);
    });

    it('server chưa tạo: báo, bấm lại thì xem danh sách trước rồi mới gửi', async () => {
      const { list, host, alert, save, post, after } = await dropped();
      await list([Q1, TD]);
      expect([alert(), host.saved]).toEqual([LOST, []]);
      await save();
      await list([Q1, TD]);
      await after((r) => r.flush(NEW), post());
      expect(host.saved).toEqual([NEW]);
    });

    it('tải lại cũng lỗi: báo chưa rõ; bấm lại mà vẫn lỗi thì không gửi; xem được thì nhận cụm đã có', async () => {
      const { noList, list, host, alert, save, calls } = await dropped();
      await noList();
      expect([alert(), host.saved]).toEqual([UNKNOWN, []]);
      await save();
      await noList();
      expect([alert(), calls()]).toEqual([UNKNOWN, []]);
      await save();
      await list([Q1, TD, NEW]);
      expect([host.saved, calls()]).toEqual([[NEW], []]);
    });

    it('danh sách tự làm mới đã có cụm đó: không báo trùng tên với chính nó', async () => {
      const { noList, list, rap, hint, saveButton, save, host, settle } = await dropped();
      await noList();
      void rap.refreshCinemas();
      await list([Q1, TD, NEW]);
      await settle();
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual(['', false]);
      await save();
      await list([Q1, TD, NEW]);
      expect(host.saved).toEqual([NEW]);
    });

    it('sửa tiếp rồi lưu lại: sửa đúng cụm đã tạo, không thêm cụm thứ hai', async () => {
      const { noList, list, type, save, put, after, host, calls } = await dropped();
      await noList();
      await type('Tên cụm rạp', 'Thử 6b mới');
      await type('Địa chỉ', '2 đường Biển');
      await save();
      await list([Q1, TD, NEW]);
      const r = put('c9');
      expect(r.request.body).toEqual({ name: 'Thử 6b mới', address: '2 đường Biển', openingHours: NEW.openingHours });
      const view = { ...NEW, name: 'Thử 6b mới', address: '2 đường Biển' };
      await after((x) => x.flush(view), r);
      expect([host.saved, calls()]).toEqual([[view], []]);
    });

    it('cụm đã có từ trước vừa được đổi sang đúng tên đó: không nhận nhầm là cụm vừa tạo', async () => {
      const { list, host, hint, saveButton } = await dropped();
      await list([Q1, { ...TD, name: NEW.name }]);
      expect([host.saved, hint('Tên cụm rạp'), saveButton().disabled]).toEqual([[], TAKEN, true]);
    });

    it('server lỗi 5xx cũng xem lại danh sách', async () => {
      const { fill, save, list, post, after, alert } = await setup();
      await fill();
      await save();
      await list([Q1, TD]);
      await after((r) => refuse(r, 503), post());
      await list([Q1, TD]);
      expect(alert()).toBe('Máy chủ đang lỗi nên chưa lưu được. Bạn bấm lưu lại nhé.');
    });
  });

  describe('sửa', () => {
    it('điền sẵn, gửi đủ ba ô; danh sách đổi ngay', async () => {
      const { $, control, type, save, put, after, host, names, calls } = await setup(TD);
      expect(text($('.cb-dialog__title'))).toBe('Sửa thông tin cụm');
      expect(['Tên cụm rạp', 'Địa chỉ', 'Giờ mở cửa'].map((l) => control(l).value)).toEqual([TD.name, TD.address, TD.openingHours]);
      await type('Tên cụm rạp', 'Mây Xanh Bình Thạnh');
      await type('Giờ mở cửa', '');
      await save();
      const r = put('c2');
      expect(r.request.body).toEqual({ name: 'Mây Xanh Bình Thạnh', address: TD.address, openingHours: null });
      const view = { ...TD, name: 'Mây Xanh Bình Thạnh', openingHours: null };
      await after((x) => x.flush(view), r);
      expect([host.saved, names(), calls()]).toEqual([[view], [Q1.name, 'Mây Xanh Bình Thạnh'], []]);
    });

    it('tên của chính nó không phải trùng, đổi hoa thường cũng được; tên cụm khác thì trùng', async () => {
      const { type, hint, saveButton } = await setup(TD);
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual(['', false]);
      await type('Tên cụm rạp', 'MÂY XANH Thủ Đức');
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual(['', false]);
      await type('Tên cụm rạp', Q1.name);
      expect([hint('Tên cụm rạp'), saveButton().disabled]).toEqual([TAKEN, true]);
    });

    it('không đổi gì thì đóng, không gửi', async () => {
      const { save, host, calls } = await setup(TD);
      await save();
      expect([host.closed, host.saved, calls()]).toEqual([1, [], []]);
    });

    it('mất phản hồi mà server đã đổi thì coi là đã lưu', async () => {
      const { type, save, put, after, list, host } = await setup(TD);
      await type('Địa chỉ', 'Số 5');
      await save();
      await after(lost, put('c2'));
      const view = { ...TD, address: 'Số 5' };
      await list([Q1, view]);
      expect(host.saved).toEqual([view]);
    });

    it('mất phản hồi, chưa rõ: bấm lại thì gửi lại đúng cụm đó', async () => {
      const { type, save, put, after, list, noList, alert, host } = await setup(TD);
      await type('Địa chỉ', 'Số 5');
      await save();
      await after(lost, put('c2'));
      await noList();
      expect(alert()).toBe('Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa nhé.');
      await save();
      await after(lost, put('c2'));
      await list([Q1, TD]);
      expect(alert()).toBe(LOST);
      await save();
      const view = { ...TD, address: 'Số 5' };
      await after((x) => x.flush(view), put('c2'));
      expect(host.saved).toEqual([view]);
    });

    it('server từ chối thì hiện lý do; hết phiên thì im lặng vì đã có hộp riêng', async () => {
      const { type, save, put, after, alert, host, calls } = await setup(TD);
      await type('Địa chỉ', 'Số 5');
      await save();
      await after((r) => refuse(r, 403, 'FORBIDDEN', 'Không có quyền ở cụm rạp này'), put('c2'));
      expect([alert(), calls()]).toEqual(['Không có quyền ở cụm rạp này', []]);
      await save();
      await after((r) => refuse(r, 401), put('c2'));
      expect([alert(), host.saved, calls()]).toEqual(['', [], []]);
    });
  });

  it('mất mạng thì khóa lưu, có mạng lại thì mở', async () => {
    const { fill, host, settle, saveButton, alert } = await setup();
    await fill();
    host.offline.set(true);
    await settle();
    expect([saveButton().disabled, alert()]).toEqual([true, 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.']);
    host.offline.set(false);
    await settle();
    expect([saveButton().disabled, alert()]).toEqual([false, '']);
  });

  it('rời trang khi chưa gửi thì không thêm cụm; mất phản hồi sau khi rời thì không hỏi server nữa', async () => {
    const a = await setup();
    await a.fill();
    await a.save();
    const list = TestBed.inject(HttpTestingController).match(CINEMAS_URL);
    expect(list.map((r) => r.request.method)).toEqual(['GET']);
    a.host.shown.set(false);
    await a.settle();
    await a.after((x) => x.flush([Q1, TD]), list[0]);
    expect(a.calls()).toEqual([]);
    TestBed.resetTestingModule();
    const b = await setup();
    await b.fill();
    await b.save();
    await b.list([Q1, TD]);
    const r = b.post();
    b.host.shown.set(false);
    await b.settle();
    await b.after(lost, r);
    expect(b.calls()).toEqual([]);
  });

  it('rời trang lúc đang lưu: danh sách vẫn có cụm mới; đã đăng xuất thì thôi', async () => {
    const a = await setup();
    await a.fill();
    await a.save();
    await a.list([Q1, TD]);
    const r = a.post();
    a.host.shown.set(false);
    await a.settle();
    await a.after((x) => x.flush(NEW), r);
    expect([a.names(), a.host.saved]).toEqual([[Q1.name, TD.name, NEW.name], []]);
    TestBed.resetTestingModule();
    const b = await setup();
    await b.fill();
    await b.save();
    await b.list([Q1, TD]);
    const late = b.post();
    b.host.shown.set(false);
    void b.session.logout();
    await b.settle();
    await b.after((x) => x.flush(NEW), late);
    expect([b.names(), b.toasts()]).toEqual([[Q1.name, TD.name], []]);
  });
});
