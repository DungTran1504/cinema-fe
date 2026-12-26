import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PriceType, ShowtimeView } from '@cinema/api-client';
import { show } from './schedule.fixture';
import { ShowtimeDrawerComponent } from './showtime-drawer';

const S = show('s', '21:45', 1, 4, { language: 'DUB', prices: { NORMAL: 75_000, VIP: 95_000, COUPLE: 0 } });
const CANCEL = '/api/v1/core/admin/showtimes/s/cancel';

@Component({
  imports: [ShowtimeDrawerComponent],
  template: `
    <button id="open" type="button">Suất</button>
    @if (shown()) {
      <app-showtime-drawer [show]="show()" [types]="types()" [sellable]="sellable()" [counterOnly]="counterOnly()" [past]="past()" [offline]="offline()" [opening]="opening()" [reload]="reload"
        (edit)="log.push('edit')" (open)="log.push('open')" (cancelled)="log.push($event)" (dismiss)="shown.set(false)" />
    }
  `,
})
class Host {
  readonly shown = signal(false);
  readonly show = signal(S);
  readonly types = signal<PriceType[]>(['NORMAL', 'COUPLE']);
  readonly sellable = signal(true);
  readonly counterOnly = signal(false);
  readonly past = signal(false);
  readonly offline = signal(false);
  readonly opening = signal(false);
  readonly log: unknown[] = [];
  fresh?: ShowtimeView[];
  readonly reload = vi.fn(async () => this.fresh);
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (r: TestRequest, status: number, code: string, message = 'x') => r.flush({ code, message, details: {} }, { status, statusText: 'x' });

async function setup(init: (h: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  init(host);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
  const foot = () => [...root.querySelectorAll<HTMLButtonElement>('.cb-drawer__foot button')];
  const inDialog = () => [...root.querySelectorAll<HTMLButtonElement>('.cb-dialog__actions button')];
  const press = async (list: HTMLButtonElement[], label: string) => {
    const b = list.find((x) => text(x) === label);
    expect([label, b?.disabled]).toEqual([label, false]);
    // jsdom không tự focus nút vừa bấm.
    b!.focus();
    b!.click();
    await settle();
  };
  const key = async (k: string) => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    await settle();
  };
  const alert = () => text($('.cb-dialog [role="alert"]'));
  /** Mở hộp hỏi lại rồi đồng ý hủy. */
  const cancel = async () => {
    await press(foot(), 'Hủy suất');
    await press(inDialog(), 'Hủy suất');
    return ctrl.expectOne(CANCEL);
  };
  await settle();
  $('#open')!.focus();
  host.shown.set(true);
  await settle();
  return { host, ctrl, settle, $, foot, inDialog, press, key, alert, cancel };
}

describe('ShowtimeDrawerComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('chi tiết suất', async () => {
    const t = await setup();
    expect([text(t.$('.cb-drawer__title')), text(t.$('.cb-drawer__sub')), text(t.$('.cb-badge'))]).toEqual([
      'Biệt Đội Mèo Mây', '21:45 – 23:17 · Thứ Sáu, 25/12/2026', 'Nháp',
    ]);
    const rows = [...t.$('.cb-dl')!.querySelectorAll('dt')].map((d) => [text(d), text(d.nextElementSibling)]);
    expect(rows).toEqual([
      ['Phòng', 'Phòng 1'], ['Dọn phòng đến', '23:32'], ['Định dạng', '2D'], ['Âm thanh', 'Lồng tiếng'], // phòng không có VIP thì không ghi giá VIP
      ['Giá vé', 'Thường\u00a075.000\u00a0₫ · Đôi\u00a0chưa có giá'],
    ]);
  });

  it('suất chỉ bán ở quầy thì có dòng Bán vé, hết thì bỏ', async () => {
    const t = await setup((h) => {
      h.show.set({ ...S, status: 'ON_SALE' });
      h.counterOnly.set(true);
    });
    const row = () => [...t.$('.cb-dl')!.querySelectorAll('dt')].filter((d) => text(d) === 'Bán vé').map((d) => text(d.nextElementSibling));
    expect(row()).toEqual(['Chỉ ở quầy, vì phim đã ngừng chiếu']);
    t.host.counterOnly.set(false);
    await t.settle();
    expect(row()).toEqual([]);
  });

  it.each([
    ['DRAFT', 'Nháp', ['Hủy suất', 'Sửa suất', 'Mở bán']],
    ['ON_SALE', 'Đang bán', ['Hủy suất']],
    ['CLOSED', 'Đã đóng', []],
    ['CANCELLED', 'Đã hủy', []],
  ])('nút theo trạng thái %s', async (status, badge, labels) => {
    const t = await setup((h) => h.show.set({ ...S, status }));
    expect([text(t.$('.cb-badge')), t.foot().map(text)]).toEqual([badge, labels]);
    expect(t.$('.cb-drawer__foot') !== null).toBe(labels.length > 0);
  });

  it('Sửa suất, Mở bán báo cho trang', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Sửa suất');
    await t.press(t.foot(), 'Mở bán');
    expect(t.host.log).toEqual(['edit', 'open']);
    t.ctrl.verify();
  });

  it('quá giờ bán: không mở bán được, có lời giải thích; ngày đã qua thì không còn sửa', async () => {
    const t = await setup((h) => h.sellable.set(false));
    expect(t.foot().map((b) => [text(b), b.disabled])).toEqual([['Hủy suất', false], ['Sửa suất', false], ['Mở bán', true]]);
    expect(text(t.$('.cb-drawer__body'))).toContain('Suất đã quá giờ bán vé nên không mở bán được.');
    t.host.past.set(true);
    await t.settle();
    expect(t.foot().map(text)).toEqual(['Hủy suất', 'Mở bán']);
  });

  it('mất mạng thì khóa hết nút; đang mở bán thì nút quay và khóa', async () => {
    const t = await setup((h) => h.offline.set(true));
    expect(t.foot().map((b) => b.disabled)).toEqual([true, true, true]);
    t.host.offline.set(false);
    t.host.opening.set(true);
    await t.settle();
    expect(t.foot().map((b) => [b.disabled, b.getAttribute('aria-busy')])).toEqual([[true, null], [true, null], [true, 'true']]);
  });

  it('hủy phải xác nhận', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Hủy suất');
    const box = t.$('.cb-dialog')!;
    expect([box.getAttribute('role'), text(t.$('.cb-dialog__title')), text(t.$('.cb-dialog__desc'))]).toEqual([
      'alertdialog', 'Hủy suất 21:45 Biệt Đội Mèo Mây?', 'Suất đã hủy không mở lại được.',
    ]);
    // mở ra thì con trỏ không nằm sẵn ở nút hủy
    expect(text(document.activeElement)).not.toBe('Hủy suất');
    await t.press(t.inDialog(), 'Để sau');
    expect([t.$('.cb-dialog'), t.$('.cb-drawer') !== null]).toEqual([null, true]);
    t.ctrl.verify();
    const r = await t.cancel();
    expect([r.request.method, t.inDialog().map((b) => b.disabled)]).toEqual(['POST', [true, true]]);
    const gone = { ...S, status: 'CANCELLED' };
    r.flush(gone);
    await t.settle();
    expect(t.host.log).toEqual([gone]);
  });

  it('bấm Hủy suất hai lần chỉ gửi một lần', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Hủy suất');
    const b = t.inDialog()[1];
    b.click();
    b.click();
    await t.settle();
    t.ctrl.expectOne(CANCEL).flush({ ...S, status: 'CANCELLED' });
    t.ctrl.verify();
  });

  it('HAS_TICKETS hiện lời server, suất giữ nguyên', async () => {
    const t = await setup((h) => h.show.set({ ...S, status: 'ON_SALE' }));
    refuse(await t.cancel(), 409, 'HAS_TICKETS', 'Suất đã có vé hoặc đang có khách thanh toán');
    await t.settle();
    expect([t.alert(), t.host.log, text(t.$('.cb-badge'))]).toEqual(['Suất đã có vé hoặc đang có khách thanh toán', [], 'Đang bán']);
    expect(t.host.reload).not.toHaveBeenCalled();
    // đóng rồi mở lại thì lời cũ hết
    await t.press(t.inDialog(), 'Để sau');
    await t.press(t.foot(), 'Hủy suất');
    expect(t.alert()).toBe('');
  });

  it('HAS_TICKETS kèm link tới đơn của suất; lỗi khác thì không', async () => {
    const t = await setup((h) => h.show.set({ ...S, status: 'ON_SALE' }));
    const link = () => t.$('.cb-dialog a')?.getAttribute('href');
    refuse(await t.cancel(), 409, 'HAS_TICKETS', 'Suất đã có vé hoặc đang có khách thanh toán');
    await t.settle();
    expect([link(), text(t.$('.cb-dialog a'))]).toEqual(['/don-hang?suat=s', 'Xem đơn']);
    await t.press(t.inDialog(), 'Hủy suất');
    refuse(t.ctrl.expectOne(CANCEL), 403, 'FORBIDDEN', 'Không có quyền');
    await t.settle();
    expect([t.alert(), link()]).toEqual(['Không có quyền', undefined]);
  });

  it.each([
    ['DRAFT', undefined],
    ['ON_SALE', '/don-hang?suat=s'],
    ['CLOSED', '/don-hang?suat=s'],
    ['CANCELLED', '/don-hang?suat=s'],
  ])('Xem đơn của suất %s', async (status, href) => {
    const t = await setup((h) => h.show.set({ ...S, status }));
    const a = t.$('.cb-drawer__body a');
    expect([a?.getAttribute('href'), text(a)]).toEqual([href, href ? 'Xem đơn' : '']);
  });

  it('hệ thống đặt vé chưa nhận: nói rõ chưa hủy được, bấm lại được', async () => {
    const t = await setup();
    refuse(await t.cancel(), 502, 'SYNC_FAILED', 'x');
    await t.settle();
    expect([t.alert(), t.host.log]).toEqual(['Chưa hủy được, suất vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.', []]);
    await t.press(t.inDialog(), 'Hủy suất');
    t.ctrl.expectOne(CANCEL).flush({ ...S, status: 'CANCELLED' });
    await t.settle();
    expect(t.host.log).toHaveLength(1);
  });

  it('mất phản hồi mà lịch mới thấy đã hủy thì coi là đã hủy', async () => {
    const gone = { ...S, status: 'CANCELLED' };
    const t = await setup((h) => (h.fresh = [gone]));
    lost(await t.cancel());
    await t.settle();
    expect(t.host.log).toEqual([gone]);
  });

  it.each([
    ['suất còn nguyên', [S], 'Mất kết nối mạng nên chưa hủy được. Bạn thử lại nhé.'],
    ['lịch cũng không tải được', undefined, 'Mất kết nối mạng, chưa rõ đã hủy chưa. Có mạng lại thì bạn xem trạng thái suất trên lịch nhé.'],
  ])('mất phản hồi, %s', async (_, fresh, want) => {
    const t = await setup((h) => (h.fresh = fresh));
    lost(await t.cancel());
    await t.settle();
    expect([t.alert(), t.host.log, t.inDialog().map((b) => b.disabled)]).toEqual([want, [], [false, false]]);
  });

  it('Esc: đang hỏi thì chỉ đóng hộp hỏi, đang gửi thì không đóng gì, còn lại đóng ngăn kéo và trả focus', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Hủy suất');
    await t.key('Escape');
    expect([t.$('.cb-dialog'), t.$('.cb-drawer') !== null, text(document.activeElement)]).toEqual([null, true, 'Hủy suất']);
    const r = await t.cancel();
    await t.key('Escape');
    expect([t.$('.cb-dialog') !== null, t.$('.cb-drawer') !== null]).toEqual([true, true]);
    refuse(r, 403, 'FORBIDDEN', 'Không có quyền');
    await t.settle();
    expect(t.alert()).toBe('Không có quyền');
    await t.key('Escape');
    await t.key('Escape');
    expect([t.$('.cb-drawer'), document.activeElement === t.$('#open')]).toEqual([null, true]);
  });

  it('Esc ngay sau khi bấm hủy, chưa kịp vẽ lại, không đóng hộp hỏi', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Hủy suất');
    t.$('.cb-dialog .cb-btn--danger')!.click();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await t.settle();
    expect(t.$('.cb-dialog')).not.toBeNull();
  });

  it('người khác hủy trước lúc đang hỏi lại: hộp hỏi tự đóng', async () => {
    const t = await setup();
    await t.press(t.foot(), 'Hủy suất');
    t.host.show.set({ ...S, status: 'CANCELLED' });
    await t.settle();
    expect([t.$('.cb-dialog'), text(t.$('.cb-badge')), t.foot()]).toEqual([null, 'Đã hủy', []]);
  });
});
