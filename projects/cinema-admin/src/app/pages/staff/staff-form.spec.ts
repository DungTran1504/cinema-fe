import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdminCinemaView, IssuedStaff, StaffMember } from '@cinema/api-client';
import { CINEMAS_URL } from '../../core/session.fixture';
import { Q1, TD } from '../rooms/rooms.fixture';
import { StaffFormComponent } from './staff-form';
import { ANH, DUYEN, issued, member, OWNER, STAFF_URL, VIET } from './staff.fixture';

const EMAIL = 'duyen.le@example.com';
const NEW: StaffMember = { ...DUYEN, cinemaIds: ['c2'] };
const BODY = { email: EMAIL, name: 'Lê Duyên', roles: ['TICKET_CHECKER'], cinemaIds: ['c2'] };
const NOT_CREATED = 'Mất kết nối mạng nên chưa tạo được. Bạn bấm tạo lại nhé.';
const UNKNOWN = 'Mất kết nối mạng, chưa rõ đã tạo chưa. Có mạng lại thì bạn bấm tạo lần nữa, không sợ tạo hai tài khoản.';
const NO_CLUSTER = 'Bạn chọn ít nhất một cụm nhé';

@Component({
  imports: [StaffFormComponent],
  template: `
    @if (shown()) {
      <app-staff-form [edit]="edit()" [cinemas]="cinemas()" [offline]="offline()" (saved)="saved.push($event); shown.set(false)"
        (lost)="lost.push($event); shown.set(false)" (known)="known.push($event); shown.set(false)" (reissue)="reissue.push($event); shown.set(false)" (dismiss)="closed = closed + 1; shown.set(false)" />
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly edit = signal<StaffMember | undefined>(undefined);
  readonly cinemas = signal<AdminCinemaView[]>([Q1, TD]);
  readonly offline = signal(false);
  readonly saved: (IssuedStaff | StaffMember)[] = [];
  readonly lost: StaffMember[] = [];
  readonly known: StaffMember[] = [];
  readonly reissue: StaffMember[] = [];
  closed = 0;
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = 'X', message = 'x', fields?: Record<string, string>) => (r: TestRequest) =>
  r.flush({ code, message, details: fields ? { fields } : {} }, { status, statusText: 'x' });
const invalid = (fields: Record<string, string>) => refuse(400, 'VALIDATION_FAILED', 'Thông tin nhân viên chưa hợp lệ', fields);

async function setup(edit?: StaffMember, cinemas = [Q1, TD]) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const ctrl = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  host.edit.set(edit);
  host.cinemas.set(cinemas);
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
  const field = (label: string) => $$('.cb-field').find((f) => text(f.querySelector('label')) === label)!;
  const control = (label: string) => field(label).querySelector('input')!;
  const hint = (label: string) => text(field(label).querySelector('.cb-field__hint'));
  const type = async (label: string, value: string) => {
    const el = control(label);
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const radios = () => $$<HTMLButtonElement>('[role="radio"]');
  const boxes = () => $$<HTMLButtonElement>('[role="checkbox"]');
  const checked = (list: HTMLElement[]) => list.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => text(b.querySelector('b') ?? b));
  const role = () => checked(radios());
  const clusters = () => checked(boxes());
  const pick = async (...labels: string[]) => {
    for (const label of labels) {
      [...radios(), ...boxes()].find((b) => text(b.querySelector('b') ?? b) === label)!.click();
      await settle();
    }
  };
  /** Lời nhắc gắn với một nhóm chọn. */
  const about = (sel: string) =>
    ($(sel)!.getAttribute('aria-describedby') ?? '').split(' ').map((id) => text(document.getElementById(id))).filter(Boolean).join(' ');
  const roleHint = () => about('[role="radiogroup"]');
  const clusterHint = () => about('[role="group"]');
  /** Hộp trên cùng. */
  const top = () => $$('.cb-dialog').at(-1)!;
  const button = (label: string, inside: HTMLElement = top()) =>
    [...inside.querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const submit = () => $<HTMLButtonElement>('button[type="submit"]')!;
  const press = async (b: HTMLButtonElement | undefined = submit()) => {
    expect([!!b, b?.disabled]).toEqual([true, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const alert = () => text($('form [role="alert"]'));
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
  /** Trả lời lượt xem danh sách nhân viên. */
  const list = (all: StaffMember[]) => after((r) => r.flush(all), one('GET', STAFF_URL));
  const noList = () => after(lose, one('GET', STAFF_URL));
  const post = () => one('POST', STAFF_URL);
  const patch = (id: string) => one('PATCH', `${STAFF_URL}/${id}`);
  const fill = async () => {
    await type('Họ tên', 'Lê Duyên');
    await type('Email', EMAIL);
    await pick('Soát vé', 'Mây Xanh Thủ Đức');
  };
  const key = async (el: HTMLElement, name: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(e);
    await settle();
    return e.defaultPrevented;
  };
  await settle();
  return {
    fixture, host, $, $$, settle, field, control, hint, type, radios, boxes, role, clusters, pick, roleHint, clusterHint, top, button, submit, press, alert, calls, after,
    list, noList, post, patch, one, fill, key,
  };
}

describe('StaffFormComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  describe('mời', () => {
    it('đủ chữ, đứng sẵn ở Họ tên, chưa chọn gì hộ', async () => {
      const { $, $$, control, radios, boxes, role, clusters, submit, button } = await setup();
      expect([text($('.cb-dialog__title')), text($('.cb-dialog__desc'))]).toEqual([
        'Mời nhân viên',
        'Hệ thống tạo mật khẩu tạm, hiệu lực 48 giờ. Bạn gửi cho nhân viên, họ tự đặt mật khẩu ở lần đăng nhập đầu tiên.',
      ]);
      expect($$('.cb-field label').map(text)).toEqual(['Họ tên', 'Email']);
      expect(document.activeElement).toBe(control('Họ tên'));
      expect([control('Họ tên').maxLength, control('Email').type, control('Email').disabled]).toEqual([80, 'email', false]);
      expect(radios().map(text)).toEqual(['Quản lý cụmVận hành cụm được giao', 'Thu ngânBán tại quầy', 'Soát véQuét vé ở cửa phòng']);
      expect(boxes().map(text)).toEqual(['Mọi cụm', 'Mây Xanh Quận 1', 'Mây Xanh Thủ Đức']);
      expect([role(), clusters()]).toEqual([[], []]);
      expect([text(submit()), button('Khóa tài khoản'), button('Cấp lại mật khẩu tạm')]).toEqual(['Tạo tài khoản', undefined, undefined]);
      expect(text($('form'))).not.toMatch(/15 phút|email có đường dẫn/);
    });

    it('nhóm vai trò, nhóm cụm có tên đọc được', async () => {
      const { $ } = await setup();
      const label = (sel: string) => text(document.getElementById($(sel)!.getAttribute('aria-labelledby')!));
      expect([label('[role="radiogroup"]'), label('[role="group"]')]).toEqual(['Vai trò', 'Cụm rạp']);
    });

    it('rạp một cụm thì chọn sẵn cụm đó', async () => {
      const { clusters, boxes } = await setup(undefined, [Q1]);
      expect([boxes().map(text), clusters()]).toEqual([['Mọi cụm', 'Mây Xanh Quận 1'], ['Mây Xanh Quận 1']]);
    });

    it('xem danh sách rồi gửi, cắt khoảng trắng; xong thì trả mật khẩu tạm cho trang', async () => {
      const { fill, type, press, list, post, after, host, calls } = await setup();
      await fill();
      await type('Họ tên', '  Lê   Duyên ');
      await press();
      await list([OWNER]);
      const r = post();
      expect(r.request.body).toEqual(BODY);
      await after((x) => x.flush(issued(NEW)), r);
      expect([host.saved, host.lost, calls()]).toEqual([[issued(NEW)], [], []]);
    });

    it('chưa chọn cụm nào thì không gửi', async () => {
      const { type, pick, press, clusterHint, boxes, calls } = await setup();
      await type('Họ tên', 'Lê Duyên');
      await type('Email', EMAIL);
      await pick('Soát vé');
      expect(clusterHint()).toBe('');
      await press();
      expect([clusterHint(), calls(), document.activeElement === boxes()[0]]).toEqual([NO_CLUSTER, [], true]);
      await pick('Mây Xanh Quận 1');
      expect(clusterHint()).toBe('');
      // chọn rồi bỏ cũng là chưa chọn
      await pick('Mây Xanh Quận 1');
      await press();
      expect([clusterHint(), calls()]).toEqual([NO_CLUSTER, []]);
      await pick('Mọi cụm', 'Mọi cụm');
      await press();
      expect([clusterHint(), calls()]).toEqual([NO_CLUSTER, []]);
    });

    it('Mọi cụm loại trừ cụm lẻ, gửi danh sách trống', async () => {
      const { fill, pick, clusters, press, list, post } = await setup();
      await fill();
      await pick('Mây Xanh Quận 1');
      expect(clusters()).toEqual(['Mây Xanh Quận 1', 'Mây Xanh Thủ Đức']);
      await pick('Mọi cụm');
      expect(clusters()).toEqual(['Mọi cụm']);
      await pick('Mây Xanh Quận 1');
      expect(clusters()).toEqual(['Mây Xanh Quận 1']);
      await pick('Mọi cụm');
      await press();
      await list([OWNER]);
      expect(post().request.body).toEqual({ ...BODY, cinemaIds: [] });
    });

    it('thiếu tên, email, vai trò: nhắc từng chỗ, về ô đầu tiên, gõ vào là hết nhắc', async () => {
      const { press, hint, roleHint, control, calls, type, pick, radios } = await setup();
      await type('Họ tên', '   ');
      await press();
      expect([hint('Họ tên'), hint('Email'), roleHint(), calls()]).toEqual(['Bạn nhập họ tên nhé', 'Bạn nhập email nhé', 'Bạn chọn vai trò nhé', []]);
      expect(document.activeElement).toBe(control('Họ tên'));
      await type('Họ tên', 'Lê Duyên');
      expect([hint('Họ tên'), hint('Email')]).toEqual(['', 'Bạn nhập email nhé']);
      await type('Email', EMAIL);
      await press();
      expect(document.activeElement).toBe(radios()[0]);
      await pick('Thu ngân');
      expect(roleHint()).toBe('');
    });

    it.each(['duyen.le', 'duyen@', '@example.com', 'duyen le@example.com', 'duyen@example', 'a@b@example.com'])('email sai dạng "%s" thì không gửi', async (bad) => {
      const { fill, type, press, hint, control, calls } = await setup();
      await fill();
      await type('Email', bad);
      await press();
      expect([hint('Email'), calls()]).toEqual(['Email chưa đúng dạng, ví dụ ten@email.com', []]);
      expect(document.activeElement).toBe(control('Email'));
      expect(control('Email').getAttribute('aria-invalid')).toBe('true');
    });

    it('email đã có trong danh sách, khác hoa thường: không gửi, báo ở ô email', async () => {
      const { fill, type, press, list, hint, calls, control } = await setup();
      await fill();
      await type('Email', 'NgocAnh@example.com');
      await press();
      await list([OWNER, ANH]);
      expect([hint('Email'), calls(), document.activeElement === control('Email')]).toEqual(['Email này đã có trong danh sách nhân viên', [], true]);
    });

    it('email đã mời mà chưa ai đăng nhập: nhờ trang mời cấp lại, không sửa tài khoản đó', async () => {
      const { fill, pick, press, list, host, calls } = await setup();
      await fill();
      await pick('Thu ngân');
      await press();
      await list([OWNER, DUYEN]);
      expect([host.known, host.lost, calls()]).toEqual([[DUYEN], [], []]);
    });

    it('đã khóa, hoặc đã đăng nhập bằng mật khẩu tạm: vẫn báo trùng ở ô email', async () => {
      for (const over of [{ active: false }, { lastSeenAt: '2026-12-12T10:00:00Z' }]) {
        const { fill, press, list, host, hint } = await setup();
        await fill();
        await press();
        await list([OWNER, { ...DUYEN, ...over }]);
        expect([host.known, hint('Email')]).toEqual([[], 'Email này đã có trong danh sách nhân viên']);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
      }
    });

    it('lỗi fields.email, fields.name của server gắn đúng ô, giữ phần đã nhập', async () => {
      const { fill, press, list, post, after, hint, control, role, clusters, alert, host, submit } = await setup();
      await fill();
      await press();
      await list([OWNER]);
      await after(invalid({ email: 'đã tồn tại' }), post());
      expect([hint('Email'), hint('Họ tên'), alert()]).toEqual(['Email đã tồn tại', '', '']);
      expect(document.activeElement).toBe(control('Email'));
      expect([control('Họ tên').value, role(), clusters(), host.lost, submit().disabled]).toEqual(['Lê Duyên', ['Soát vé'], ['Mây Xanh Thủ Đức'], [], false]);
      await press();
      await list([OWNER]);
      await after(invalid({ name: 'tối đa 80 ký tự' }), post());
      expect([hint('Email'), hint('Họ tên'), document.activeElement === control('Họ tên')]).toEqual(['', 'Họ tên tối đa 80 ký tự', true]);
    });

    it('lỗi fields.cinemaIds: hỏi lại danh sách cụm, bỏ cụm đã mất, nhắc ở nhóm cụm', async () => {
      const { fill, pick, press, list, post, after, one, host, clusterHint, clusters, boxes, submit } = await setup();
      await fill();
      await pick('Mây Xanh Quận 1');
      await press();
      await list([OWNER]);
      await after(invalid({ cinemaIds: 'có cụm rạp không thuộc rạp này' }), post());
      host.cinemas.set([Q1]);
      await after((r) => r.flush([Q1]), one('GET', CINEMAS_URL));
      expect(clusterHint()).toBe('Có cụm không còn thuộc rạp. Bạn xem lại rồi bấm lần nữa nhé.');
      expect([boxes().map(text), clusters(), document.activeElement === boxes()[0], submit().disabled]).toEqual([['Mọi cụm', Q1.name], [Q1.name], true, false]);
      await press();
      await list([OWNER]);
      expect(post().request.body).toEqual({ ...BODY, cinemaIds: ['c1'] });
    });

    it('bấm hai lần, bấm Enter ⇒ một POST; đang gửi thì khóa ô và không đóng được', async () => {
      const { fill, press, submit, $, $$, settle, list, post, calls, host, button } = await setup();
      await fill();
      await press();
      submit().click();
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
      expect([submit().disabled, submit().getAttribute('aria-busy')]).toEqual([true, 'true']);
      expect($$<HTMLInputElement>('input').every((i) => i.readOnly)).toBe(true);
      expect($$<HTMLButtonElement>('.ad-pick').every((b) => b.disabled)).toBe(true);
      expect([button('Đóng'), button('Hủy')!.disabled]).toEqual([undefined, true]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect(host.closed).toBe(0);
      await list([OWNER]);
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
      post();
      expect(calls()).toEqual([]);
    });

    it('bấm nền không đóng; Esc, Hủy thì đóng', async () => {
      const { $, settle, host, button } = await setup();
      $('.cb-scrim')!.click();
      await settle();
      expect(host.closed).toBe(0);
      button('Hủy')!.click();
      host.shown.set(true);
      await settle();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(host.closed).toBe(2);
    });

    it('phím mũi tên đi vòng trong ba vai trò; chỉ một ô nhận Tab', async () => {
      const { radios, role, key, pick } = await setup();
      const stops = () => radios().map((r) => r.tabIndex);
      expect(stops()).toEqual([0, -1, -1]);
      radios()[0].focus();
      expect(await key(radios()[0], 'ArrowRight')).toBe(true);
      expect([role(), stops(), document.activeElement === radios()[1]]).toEqual([['Thu ngân'], [-1, 0, -1], true]);
      await key(radios()[1], 'ArrowDown');
      await key(radios()[2], 'ArrowDown');
      expect([role(), document.activeElement === radios()[0]]).toEqual([['Quản lý cụm'], true]);
      await key(radios()[0], 'ArrowUp');
      expect([role(), document.activeElement === radios()[2]]).toEqual([['Soát vé'], true]);
      await key(radios()[2], 'ArrowLeft');
      expect([role(), stops()]).toEqual([['Thu ngân'], [-1, 0, -1]]);
      // Alt + mũi tên là lùi trang của trình duyệt
      expect([await key(radios()[1], 'ArrowLeft', { altKey: true }), await key(radios()[1], 'a'), role()]).toEqual([false, false, ['Thu ngân']]);
      await pick('Quản lý cụm');
      expect([role(), stops()]).toEqual([['Quản lý cụm'], [0, -1, -1]]);
    });

    it('danh sách cụm tự làm mới lúc đang điền: giữ nguyên lựa chọn', async () => {
      const { fill, host, settle, clusters, role, control, boxes } = await setup();
      await fill();
      host.cinemas.set([{ ...Q1 }, { ...TD, name: 'Thủ Đức mới' }, { ...Q1, id: 'c3', name: 'Cụm thứ ba' }]);
      await settle();
      expect([boxes().length, clusters(), role(), control('Email').value]).toEqual([4, ['Thủ Đức mới'], ['Soát vé'], EMAIL]);
    });

    it('mất mạng thì khóa nút, có mạng thì mở', async () => {
      const { fill, host, settle, submit, alert } = await setup();
      await fill();
      host.offline.set(true);
      await settle();
      expect([submit().disabled, alert()]).toEqual([true, 'Mất kết nối mạng. Nút tạo mở lại khi có mạng.']);
      host.offline.set(false);
      await settle();
      expect([submit().disabled, alert()]).toEqual([false, '']);
    });

    it('không còn quyền: nói rõ, giữ phần đã nhập; hết phiên thì để hộp hết phiên lo', async () => {
      const { fill, press, list, post, after, alert, control, one, submit } = await setup();
      await fill();
      await press();
      await list([OWNER]);
      await after(refuse(403, 'FORBIDDEN', 'Không có quyền'), post());
      expect([alert(), control('Họ tên').value, document.activeElement === submit()]).toEqual(['Tài khoản của bạn không có quyền làm việc này.', 'Lê Duyên', true]);
      await press();
      await after(refuse(401, 'UNAUTHORIZED', 'Hết hạn'), one('GET', STAFF_URL));
      expect([alert(), submit().disabled]).toEqual(['', false]);
    });
  });

  describe('tạo mất phản hồi', () => {
    async function dropped(act = lose) {
      const t = await setup();
      await t.fill();
      await t.press();
      await t.list([OWNER]);
      await t.after(act, t.post());
      return t;
    }

    it('danh sách đã có email vừa gửi: báo cho trang, không báo trùng email', async () => {
      const { list, host, calls } = await dropped();
      await list([OWNER, NEW]);
      expect([host.lost, host.saved, calls()]).toEqual([[NEW], [], []]);
    });

    it('gõ email chữ hoa, server lưu chữ thường: vẫn nhận ra', async () => {
      const t = await setup();
      await t.fill();
      await t.type('Email', 'Duyen.Le@Example.com');
      await t.press();
      await t.list([OWNER]);
      await t.after(lose, t.post());
      await t.list([OWNER, NEW]);
      expect(t.host.lost).toEqual([NEW]);
    });

    it('máy chủ lỗi 5xx cũng đối chiếu', async () => {
      const { list, host } = await dropped(refuse(502));
      await list([OWNER, NEW]);
      expect(host.lost).toEqual([NEW]);
    });

    it('danh sách chưa có: báo chưa tạo được, giữ phần đã nhập, không tự gửi lại', async () => {
      const { list, host, alert, calls, control, role, clusters, press, post, after, submit } = await dropped();
      await list([OWNER]);
      expect([alert(), host.lost, calls()]).toEqual([NOT_CREATED, [], []]);
      expect([control('Họ tên').value, control('Email').value, role(), clusters()]).toEqual(['Lê Duyên', EMAIL, ['Soát vé'], ['Mây Xanh Thủ Đức']]);
      expect(document.activeElement).toBe(submit());
      await press();
      await list([OWNER]);
      await after((r) => r.flush(issued(NEW)), post());
      expect(host.saved).toEqual([issued(NEW)]);
    });

    it('không đọc được danh sách: báo chưa rõ; bấm lại thì đối chiếu trước, có rồi thì không gửi nữa', async () => {
      const { noList, list, host, alert, calls, control, press } = await dropped();
      await noList();
      expect([alert(), host.lost, control('Email').value]).toEqual([UNKNOWN, [], EMAIL]);
      await press();
      await noList();
      expect([alert(), calls()]).toEqual([UNKNOWN, []]);
      await press();
      await list([OWNER, NEW]);
      expect([host.lost, calls()]).toEqual([[NEW], []]);
    });

    it('lần gửi trước tới muộn nên lần sau bị báo trùng: vẫn nhận ra là của mình', async () => {
      const { list, press, post, after, host, hint } = await dropped();
      await list([OWNER]);
      await press();
      await list([OWNER]);
      await after(invalid({ email: 'đã tồn tại' }), post());
      // đang đối chiếu, chưa báo trùng
      expect(hint('Email')).toBe('');
      await list([OWNER, NEW]);
      expect(host.lost).toEqual([NEW]);
    });

    it('báo trùng mà danh sách không có: email của rạp khác, báo ở ô email', async () => {
      const { list, press, post, after, host, hint } = await dropped();
      await list([OWNER]);
      await press();
      await list([OWNER]);
      await after(invalid({ email: 'đã tồn tại' }), post());
      await list([OWNER]);
      expect([host.lost, hint('Email')]).toEqual([[], 'Email đã tồn tại']);
    });

    it('đổi vai trò rồi bấm lại mà tài khoản đã có: sửa nốt rồi mới báo cho trang', async () => {
      const { noList, pick, press, list, patch, after, host } = await dropped();
      await noList();
      await pick('Thu ngân');
      await press();
      await list([OWNER, NEW]);
      const r = patch('s6');
      expect(r.request.body).toEqual({ roles: ['CASHIER'] });
      await after((x) => x.flush({ ...NEW, roles: ['CASHIER'] }), r);
      expect(host.lost).toEqual([{ ...NEW, roles: ['CASHIER'] }]);
    });

    it('đổi sang email khác: gửi email mới, không nhận nhầm tài khoản cũ', async () => {
      const { noList, type, press, list, post, host } = await dropped();
      await noList();
      await type('Email', 'duyen2@example.com');
      await press();
      await list([OWNER, NEW]);
      expect([post().request.body.email, host.lost]).toEqual(['duyen2@example.com', []]);
    });

    it('chưa gửi mà không xem được danh sách: chưa tạo gì cả', async () => {
      const { fill, press, noList, alert, calls } = await setup();
      await fill();
      await press();
      await noList();
      expect([alert(), calls()]).toEqual([NOT_CREATED, []]);
    });
  });

  describe('sửa', () => {
    it('điền sẵn, khóa ô email, dặn 15 phút dưới vai trò', async () => {
      const { $, control, role, clusters, roleHint, submit } = await setup(ANH);
      expect([text($('.cb-dialog__title')), $('.cb-dialog__desc')]).toEqual(['Sửa nhân viên', null]);
      expect([control('Họ tên').value, control('Email').value, control('Email').disabled]).toEqual(['Ngọc Anh', ANH.email, true]);
      expect([role(), clusters()]).toEqual([['Thu ngân'], ['Mây Xanh Quận 1']]);
      expect([roleHint(), text(submit())]).toEqual(['Thay đổi có hiệu lực trong vòng 15 phút.', 'Lưu thay đổi']);
    });

    it('chỉ đổi cụm thì PATCH chỉ có cinemaIds', async () => {
      const { pick, press, patch, after, host, calls } = await setup(ANH);
      await pick('Mây Xanh Thủ Đức');
      await press();
      const r = patch('s1');
      expect(r.request.body).toEqual({ cinemaIds: ['c1', 'c2'] });
      const view = { ...ANH, cinemaIds: ['c1', 'c2'] };
      await after((x) => x.flush(view), r);
      expect([host.saved, calls()]).toEqual([[view], []]);
    });

    it('chỉ đổi tên, chỉ đổi vai trò', async () => {
      const a = await setup(ANH);
      await a.type('Họ tên', ' Ngọc  Ánh ');
      await a.press();
      expect(a.patch('s1').request.body).toEqual({ name: 'Ngọc Ánh' });
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      const b = await setup(ANH);
      await b.pick('Quản lý cụm');
      await b.press();
      expect(b.patch('s1').request.body).toEqual({ roles: ['CINEMA_MANAGER'] });
    });

    it('không đổi gì, hoặc đổi rồi trả lại: đóng, không gửi', async () => {
      const { pick, type, press, host, calls } = await setup(member({ name: 'Ngọc  Anh', cinemaIds: ['c2', 'c1'] }));
      await pick('Mọi cụm', 'Mây Xanh Quận 1', 'Mây Xanh Thủ Đức', 'Soát vé', 'Thu ngân');
      await type('Họ tên', 'x');
      await type('Họ tên', 'Ngọc  Anh');
      await press();
      expect([host.closed, host.saved, calls()]).toEqual([1, [], []]);
    });

    it('nhiều vai trò: không chọn sẵn, đổi tên thì không ghi đè vai trò', async () => {
      const both = member({ roles: ['CASHIER', 'TICKET_CHECKER'] });
      const a = await setup(both);
      expect([a.role(), a.radios().map((r) => r.tabIndex)]).toEqual([[], [0, -1, -1]]);
      expect(a.roleHint()).toBe('Đang có 2 vai trò: Thu ngân, Soát vé. Chọn lại thì chỉ còn vai trò đó. Thay đổi có hiệu lực trong vòng 15 phút.');
      await a.type('Họ tên', 'Anh');
      await a.press();
      expect(a.patch('s1').request.body).toEqual({ name: 'Anh' });
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      const b = await setup(both);
      await b.pick('Thu ngân');
      await b.press();
      expect(b.patch('s1').request.body).toEqual({ roles: ['CASHIER'] });
    });

    it('người có quyền mọi cụm: sửa tên không đụng tới cụm; bỏ Mọi cụm thì phải chọn cụm', async () => {
      const { clusters, type, press, patch, after, pick, clusterHint, calls } = await setup(member({ cinemaIds: [] }));
      expect(clusters()).toEqual(['Mọi cụm']);
      await type('Họ tên', 'Anh');
      await press();
      const r = patch('s1');
      expect(r.request.body).toEqual({ name: 'Anh' });
      await after(refuse(429, 'X', 'Chờ chút'), r);
      await pick('Mọi cụm');
      await press();
      expect([clusterHint(), calls()]).toEqual([NO_CLUSTER, []]);
    });

    it('cụm không còn trong danh sách: sửa tên không đụng tới, chọn thêm cụm thì vẫn giữ', async () => {
      const { clusters, clusterHint, type, press, patch, after, pick } = await setup(member({ cinemaIds: ['cu', 'c1'] }));
      expect([clusters(), clusterHint()]).toEqual([['Mây Xanh Quận 1'], 'Còn quyền ở 1 cụm không có trong danh sách này, lưu vẫn giữ nguyên.']);
      await type('Họ tên', 'Anh');
      await press();
      const r = patch('s1');
      expect(r.request.body).toEqual({ name: 'Anh' });
      await after(refuse(429, 'X', 'Chờ chút'), r);
      await type('Họ tên', 'Ngọc Anh');
      await pick('Mây Xanh Thủ Đức');
      await press();
      expect(patch('s1').request.body).toEqual({ cinemaIds: ['c1', 'c2', 'cu'] });
    });

    it('chỉ còn quyền ở cụm đã mất: sửa tên vẫn lưu được', async () => {
      const { clusters, type, press, patch } = await setup(member({ cinemaIds: ['cu'] }));
      expect(clusters()).toEqual([]);
      await type('Họ tên', 'Anh');
      await press();
      expect(patch('s1').request.body).toEqual({ name: 'Anh' });
    });

    it('mất phản hồi: danh sách đã có thay đổi thì coi là xong', async () => {
      const { type, press, patch, after, list, host } = await setup(ANH);
      await type('Họ tên', 'Anh');
      await press();
      await after(lose, patch('s1'));
      await list([OWNER, { ...ANH, name: 'Anh' }]);
      expect(host.saved).toEqual([{ ...ANH, name: 'Anh' }]);
    });

    it('mất phản hồi: chưa có thì báo chưa lưu, không xem được thì báo chưa rõ', async () => {
      const { type, press, patch, after, list, noList, host, alert, control, submit } = await setup(ANH);
      await type('Họ tên', 'Anh');
      await press();
      await after(lose, patch('s1'));
      await list([OWNER, ANH]);
      expect([alert(), control('Họ tên').value, document.activeElement === submit()]).toEqual(['Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.', 'Anh', true]);
      await press();
      await after(refuse(503), patch('s1'));
      await noList();
      expect([alert(), host.saved]).toEqual(['Máy chủ đang lỗi, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa nhé.', []]);
    });

    it('người vừa bị xóa, không còn quyền: nói rõ', async () => {
      const { type, press, patch, after, alert } = await setup(ANH);
      await type('Họ tên', 'Anh');
      await press();
      await after(refuse(404, 'NOT_FOUND', 'Không tìm thấy'), patch('s1'));
      expect(alert()).toBe('Không tìm thấy nhân viên này nữa.');
      await press();
      await after(refuse(403, 'FORBIDDEN', 'Không có quyền'), patch('s1'));
      expect(alert()).toBe('Tài khoản của bạn không có quyền làm việc này.');
    });
  });

  describe('khóa, mở khóa, cấp lại', () => {
    const ASK = 'Khóa tài khoản của Ngọc Anh? Người này bị đăng xuất trong vòng 15 phút và không đăng nhập được nữa.';
    const said = (d: HTMLElement) => `${text(d.querySelector('.cb-dialog__title'))} ${text(d.querySelector('.cb-dialog__desc'))}`;

    it('khóa thì hỏi lại; Hủy, Esc thì thôi và về đúng nút', async () => {
      const { button, press, top, $$, calls, settle, host } = await setup(ANH);
      const lock = button('Khóa tài khoản')!;
      await press(lock);
      expect([said(top()), top().getAttribute('role'), document.activeElement === button('Hủy')]).toEqual([ASK, 'alertdialog', true]);
      await press(button('Hủy'));
      expect([$$('.cb-dialog').length, calls(), document.activeElement === lock]).toEqual([1, [], true]);
      await press(lock);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect([$$('.cb-dialog').length, host.closed, document.activeElement === lock]).toEqual([1, 0, true]);
    });

    it('đồng ý thì chỉ gửi active: false', async () => {
      const { button, press, patch, after, host, $$ } = await setup(ANH);
      await press(button('Khóa tài khoản'));
      await press(button('Khóa tài khoản'));
      const r = patch('s1');
      expect([r.request.body, $$('.cb-dialog').length]).toEqual([{ active: false }, 1]);
      await after((x) => x.flush({ ...ANH, active: false }), r);
      expect(host.saved).toEqual([{ ...ANH, active: false }]);
    });

    it('đang có thay đổi chưa lưu thì nói trước là sẽ mất', async () => {
      const { button, press, type, top, patch } = await setup(ANH);
      await type('Họ tên', 'Anh');
      await press(button('Khóa tài khoản'));
      expect(said(top())).toBe(`${ASK} Thay đổi chưa lưu trong hộp này sẽ mất.`);
      await press(button('Khóa tài khoản'));
      expect(patch('s1').request.body).toEqual({ active: false });
    });

    it('mở khóa: không hỏi, gửi active: true; có thay đổi chưa lưu thì mới hỏi', async () => {
      const { button, press, patch, after, type, top, alert, $$, $ } = await setup({ ...ANH, active: false });
      expect([button('Khóa tài khoản'), button('Cấp lại mật khẩu tạm')]).toEqual([undefined, undefined]);
      expect(text($('form'))).toContain('Tài khoản đang khóa, không đăng nhập được.');
      await press(button('Mở khóa'));
      expect($$('.cb-dialog').length).toBe(1);
      const r = patch('s1');
      expect(r.request.body).toEqual({ active: true });
      await after(refuse(400, 'X', 'Chưa được'), r);
      expect([alert(), document.activeElement === button('Mở khóa')]).toEqual(['Chưa được', true]);
      await type('Họ tên', 'Anh');
      await press(button('Mở khóa'));
      expect(said(top())).toBe('Mở khóa tài khoản của Ngọc Anh? Thay đổi chưa lưu trong hộp này sẽ mất.');
    });

    it('khóa mất phản hồi: đối chiếu danh sách', async () => {
      const { button, press, patch, after, list, host, alert, noList } = await setup(ANH);
      await press(button('Khóa tài khoản'));
      await press(button('Khóa tài khoản'));
      await after(lose, patch('s1'));
      await noList();
      expect(alert()).toBe('Mất kết nối mạng, chưa rõ đã khóa chưa. Có mạng lại thì bạn bấm khóa lần nữa nhé.');
      await press(button('Khóa tài khoản'));
      await press(button('Khóa tài khoản'));
      await after(lose, patch('s1'));
      await list([OWNER, { ...ANH, active: false }]);
      expect(host.saved).toEqual([{ ...ANH, active: false }]);
    });

    it('người đang dùng mật khẩu riêng quên mật khẩu: hỏi lại rồi nhờ trang cấp mật khẩu tạm', async () => {
      const { button, press, top, host, calls } = await setup(VIET);
      await press(button('Cấp lại mật khẩu tạm'));
      expect(said(top())).toBe('Cấp lại mật khẩu tạm cho Trần Quốc Việt? Mật khẩu đang dùng hết hiệu lực ngay, người này bị đăng xuất trong vòng 15 phút.');
      expect(host.reissue).toEqual([]);
      await press(button('Cấp lại mật khẩu tạm'));
      expect([host.reissue, calls()]).toEqual([[VIET], []]);
    });

    it('bấm đúp nút đồng ý: một lần cấp lại, không khóa nhầm; một lần khóa', async () => {
      const { button, press, host, calls, settle } = await setup(VIET);
      await press(button('Cấp lại mật khẩu tạm'));
      const yes = button('Cấp lại mật khẩu tạm')!;
      yes.click();
      yes.click();
      await settle();
      expect([host.reissue, calls()]).toEqual([[VIET], []]);
      host.shown.set(true);
      await settle();
      await press(button('Khóa tài khoản'));
      const lock = button('Khóa tài khoản')!;
      lock.click();
      lock.click();
      await settle();
      expect(calls()).toEqual([`PATCH ${STAFF_URL}/s2`]);
    });

    it('người chờ đổi mật khẩu đã có nút ở danh sách nên hộp không có', async () => {
      const { button } = await setup(DUYEN);
      expect([button('Cấp lại mật khẩu tạm'), !!button('Khóa tài khoản')]).toEqual([undefined, true]);
    });

    it('mất mạng thì khóa các nút này', async () => {
      const { button, host, settle, alert } = await setup(ANH);
      host.offline.set(true);
      await settle();
      expect([button('Khóa tài khoản')!.disabled, button('Cấp lại mật khẩu tạm')!.disabled, alert()]).toEqual([true, true, 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.']);
    });
  });
});
