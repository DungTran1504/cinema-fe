import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OrderView } from '@cinema/api-client';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { lastLookup, saveLookup } from '../../shared/lookup.store';
import { paidOrder } from '../ticket/ticket.fixture';
import { LookupPage } from './lookup.page';

const URL = '/api/v1/booking/tickets/lookup';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const order = (over: Partial<OrderView> = {}) => paidOrder({ code: 'MX7K3Q9P', ...over });

describe('LookupPage', () => {
  beforeEach(() => sessionStorage.clear());

  function setup(ma?: string) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant()],
    });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const f: ComponentFixture<LookupPage> = TestBed.createComponent(LookupPage);
    if (ma !== undefined) f.componentRef.setInput('ma', ma);
    const el = f.nativeElement as HTMLElement;
    document.body.appendChild(el);
    const settle = async () => {
      await wait(0);
      f.detectChanges();
      await f.whenStable();
    };
    const codeInput = () => el.querySelectorAll<HTMLInputElement>('input')[0];
    const phoneInput = () => el.querySelectorAll<HTMLInputElement>('input')[1];
    const type = (i: HTMLInputElement, v: string) => {
      i.value = v;
      i.dispatchEvent(new Event('input'));
    };
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    const submit = async (code = ' mx7k3q9p ', phone = '+84 912 345 678') => {
      type(codeInput(), code);
      type(phoneInput(), phone);
      button('Tra cứu')!.click();
      await settle();
    };
    const lookup = async (o: OrderView = order()) => {
      await submit();
      ctrl.expectOne(URL).flush(o);
      await settle();
    };
    const fail = async (status: number, body: object) => {
      await submit();
      ctrl.expectOne(URL).flush(body, { status, statusText: 'x' });
      await settle();
    };
    f.detectChanges();
    return { f, el, ctrl, nav, settle, codeInput, phoneInput, button, submit, lookup, fail };
  }

  afterEach(() => document.body.replaceChildren());

  it('chuẩn hoá mã và SĐT', async () => {
    const { ctrl, submit } = setup();
    await submit();
    const r = ctrl.expectOne(URL);
    expect(r.request.method).toBe('POST');
    expect(r.request.body).toEqual({ code: 'MX7K3Q9P', phone: '+84 912 345 678' });
    r.flush(order());
  });

  it('lỗi form: không gọi API, hiện 2 lỗi, focus ô Mã đơn', async () => {
    const { el, ctrl, codeInput, button, settle } = setup();
    button('Tra cứu')!.click();
    await settle();
    ctrl.expectNone(URL);
    expect(el.textContent).toContain('Bạn nhập mã đơn nhé');
    expect(el.textContent).toContain('Số điện thoại gồm 10 số, bắt đầu bằng 0');
    expect(document.activeElement).toBe(codeInput());
  });

  it('chỉ SĐT sai thì focus ô SĐT', async () => {
    const { phoneInput, submit, ctrl } = setup();
    await submit('MX7K3Q9P', '123');
    ctrl.expectNone(URL);
    expect(document.activeElement).toBe(phoneInput());
  });

  it('kết quả đã trả: dòng ghế, nhãn, nút Mở vé', async () => {
    const { el, lookup, button, nav } = setup();
    await lookup();
    const text = el.textContent!;
    expect(text).toContain('Kết quả · 1 đơn, 2 vé');
    expect(text).toContain('Ghế F7');
    expect(text).toContain('Chưa soát');
    expect(text).toContain('Đã thanh toán');
    expect(text).toContain('MX7K3Q9P');
    expect(text).toContain('Mây Xanh Quận 1 · Phòng 3 · 2D Phụ đề');
    button('Mở vé')!.click();
    expect(lastLookup()!.id).toBe('o1');
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 've']);
  });

  it('URL chỉ có mã đơn', async () => {
    const { lookup, nav } = setup();
    await lookup();
    expect(nav).toHaveBeenCalledWith([], { queryParams: { ma: 'MX7K3Q9P' }, replaceUrl: true });
    for (const c of nav.mock.calls) expect(JSON.stringify(c)).not.toMatch(/0912|\+84/);
  });

  it('không tìm thấy', async () => {
    const { el, fail } = setup();
    await fail(404, { code: 'NOT_FOUND', message: 'x', details: {} });
    expect(el.textContent).toContain('Không tìm thấy vé');
    expect(el.textContent).toContain('Kiểm tra lại mã đơn và số điện thoại bạn dùng khi đặt vé nhé.');
  });

  it('quá nhiều lần', async () => {
    const { el, fail } = setup();
    await fail(429, { code: 'RATE_LIMITED', message: 'Bạn tra cứu quá nhiều lần, vui lòng thử lại sau 1 phút', details: {} });
    expect(el.textContent).toContain('Bạn tra cứu quá nhiều lần');
    expect(el.textContent).toContain('Bạn thử lại sau 1 phút nhé.');
    expect(el.querySelector('form')).not.toBeNull();
  });

  it('mất mạng', async () => {
    const { el, submit, ctrl, settle } = setup();
    await submit();
    ctrl.expectOne(URL).error(new ProgressEvent('error'));
    await settle();
    expect(el.textContent).toContain('Mất kết nối mạng');
  });

  it('lỗi khác', async () => {
    const { el, fail } = setup();
    await fail(500, { code: 'INTERNAL', message: 'x', details: {} });
    expect(el.textContent).toContain('Không tải được dữ liệu');
  });

  it('đang gửi thì bỏ qua lần bấm thứ hai', async () => {
    const { ctrl, submit, button, settle } = setup();
    await submit();
    button('Tra cứu')!.click();
    await settle();
    ctrl.expectOne(URL).flush(order());
  });

  it('nhận ?ma=: điền mã chuẩn hoá, focus ô SĐT', async () => {
    const { codeInput, phoneInput, settle } = setup('mx7k3q9p');
    await settle();
    expect(codeInput().value).toBe('MX7K3Q9P');
    expect(document.activeElement).toBe(phoneInput());
  });

  it('?ma= trùng lần tra cứu trước thì hiện lại kết quả, không gọi API', async () => {
    saveLookup(order());
    const { el, ctrl, settle } = setup('mx7k3q9p');
    await settle();
    ctrl.expectNone(URL);
    expect(el.textContent).toContain('Kết quả · 1 đơn, 2 vé');
  });

  it('?ma= khác lần trước thì không hiện kết quả', async () => {
    saveLookup(order());
    const { el, settle } = setup('ZZ');
    await settle();
    expect(el.textContent).not.toContain('Kết quả');
  });

  it('đơn chưa trả không có nút mở vé', async () => {
    const { el, lookup, button } = setup();
    await lookup(order({ status: 'CANCELLED', tickets: [] }));
    expect(el.textContent).toContain('Đã hủy');
    expect(button('Mở vé')).toBeUndefined();
    expect(button('Xem chi tiết')).toBeUndefined();
  });

  it('không giữ được ghế: nút Xem chi tiết', async () => {
    const { lookup, button, nav } = setup();
    await lookup(order({ status: 'REFUNDED', tickets: [] }));
    expect(button('Mở vé')).toBeUndefined();
    button('Xem chi tiết')!.click();
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 've']);
  });

  it('đơn rạp hủy, chưa hoàn xong: nói đang hoàn tiền, có nút Xem chi tiết', async () => {
    const o = order();
    const { el, lookup, button } = setup();
    await lookup({ ...o, status: 'REFUND_PENDING', qr: null, tickets: o.tickets.map((t) => ({ ...t, status: 'VOID', qr: null })) });
    expect([...el.querySelectorAll('.lk-card .cb-badge')].map((b) => b.textContent!.trim())).toEqual(['Đang hoàn tiền', 'Đã hủy', 'Đã hủy']);
    expect([button('Mở vé'), !!button('Xem chi tiết')]).toEqual([undefined, true]);
  });

  it('suất cũ không lộ null', async () => {
    const o = order();
    const { el, lookup } = setup();
    await lookup({ ...o, showtime: { ...o.showtime, format: null, language: null, ageRating: null, posterUrl: null } });
    expect(el.textContent).not.toMatch(/null|undefined/);
  });
});
