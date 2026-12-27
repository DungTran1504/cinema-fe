import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError, CounterApi, StaffApi } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, settle, tokens } from '@cinema/staff/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { appConfig } from '../app.config';
import { flushRap, TENANT, TENANT_URL } from './rap.fixture';
import { RapStore } from './rap.store';

const SETTINGS = '/api/v1/core/admin/settings';
const MESSAGE = 'Rạp đang bị khóa nên chưa làm được việc này. Bạn liên hệ chủ nền tảng nhé.';
const LOCKED = { ...TENANT, onlineSalesEnabled: false, locked: true };
const refuse = (r: TestRequest, code = 'TENANT_LOCKED', status = 409) => r.flush({ code, message: MESSAGE, details: {} }, { status, statusText: 'x' });
const failed = (o: Observable<unknown>) => firstValueFrom(o).then(() => undefined, (e: ApiError) => [e.status, e.code, e.message]);

/** Đúng danh sách interceptor của app. */
async function setup() {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  const ctrl = TestBed.inject(HttpTestingController);
  const session = TestBed.inject(SessionStore);
  const rap = TestBed.inject(RapStore);
  const signIn = async (n: number, id: string) => {
    const login = session.login('a@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(n, { id, roles: ['TENANT_OWNER'] }));
    await login;
  };
  await signIn(1, 'u1');
  const load = rap.load();
  await flushRap(ctrl);
  await load;
  const staff = TestBed.inject(StaffApi);
  const save = () => failed(staff.saveSettings({ logoUrl: null, brandColor: null, holdMinutes: 5, maxSeatsPerHold: 8 }));
  return { ctrl, session, rap, save, staff, signIn };
}

describe('lockedInterceptor', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('ba lời gọi cùng bị từ chối vì rạp khóa: tải lại rạp một lần, lỗi vẫn tới từng nơi gọi', async () => {
    const { ctrl, rap, save } = await setup();
    const calls = [save(), save(), save()];
    ctrl.match(SETTINGS).forEach((r) => refuse(r));
    expect(await Promise.all(calls)).toEqual(Array(3).fill([409, 'TENANT_LOCKED', MESSAGE]));
    expect(rap.locked()).toBe(false);
    ctrl.expectOne(TENANT_URL).flush(LOCKED);
    await settle();
    expect(rap.locked()).toBe(true);
    // đã biết là khóa thì lần bị từ chối sau không hỏi thêm
    const again = save();
    refuse(ctrl.expectOne(SETTINGS));
    expect(await again).toEqual([409, 'TENANT_LOCKED', MESSAGE]);
    ctrl.verify();
  });

  it('quầy bị dịch vụ đặt vé từ chối cũng vậy', async () => {
    const { ctrl } = await setup();
    const call = failed(TestBed.inject(CounterApi).createHold('s1', ['a1'], 'h1'));
    refuse(ctrl.expectOne((r) => r.method === 'POST'));
    expect(await call).toEqual([409, 'TENANT_LOCKED', MESSAGE]);
    ctrl.expectOne(TENANT_URL);
  });

  it('409 khác, 403, 500, mất mạng, thành công: không tải lại rạp', async () => {
    const { ctrl, save } = await setup();
    for (const act of [
      (r: TestRequest) => refuse(r, 'SHOWTIME_OVERLAP'),
      (r: TestRequest) => refuse(r, 'FORBIDDEN', 403),
      (r: TestRequest) => r.flush('hỏng', { status: 500, statusText: 'x' }),
      (r: TestRequest) => r.error(new ProgressEvent('error')),
      (r: TestRequest) => r.flush({}),
    ]) {
      const call = save();
      act(ctrl.expectOne(SETTINGS));
      await call;
      ctrl.verify();
    }
  });

  it('tải lại rạp bị lỗi, kể cả chính lỗi khóa rạp: không gọi vòng vòng, lần bị từ chối sau thử lại', async () => {
    const { ctrl, rap, save } = await setup();
    for (const act of [(r: TestRequest) => r.error(new ProgressEvent('error')), (r: TestRequest) => refuse(r)]) {
      const call = save();
      refuse(ctrl.expectOne(SETTINGS));
      await call;
      act(ctrl.expectOne(TENANT_URL));
      await settle();
      ctrl.verify();
      expect([rap.locked(), rap.tenant()!.name]).toEqual([false, TENANT.name]);
    }
    const call = save();
    refuse(ctrl.expectOne(SETTINGS));
    await call;
    ctrl.expectOne(TENANT_URL).flush(LOCKED);
    await settle();
    expect(rap.locked()).toBe(true);
  });

  it('người khác đăng nhập lúc đang tải lại: kết quả của người trước bị bỏ, người sau vẫn được hỏi riêng', async () => {
    const { ctrl, rap, save, signIn } = await setup();
    const call = save();
    refuse(ctrl.expectOne(SETTINGS));
    await call;
    const old = ctrl.expectOne(TENANT_URL);
    await signIn(5, 'u9');
    const mine = save();
    refuse(ctrl.expectOne(SETTINGS));
    await mine;
    const fresh = ctrl.expectOne(TENANT_URL);
    old.flush(LOCKED);
    await settle();
    expect(rap.locked()).toBe(false);
    fresh.flush({ ...LOCKED, name: 'Rạp Hải Đăng' });
    await settle();
    expect([rap.locked(), rap.tenant()!.name]).toEqual([true, 'Rạp Hải Đăng']);
  });

  it('đã đăng xuất lúc câu từ chối về: không hỏi gì', async () => {
    const { ctrl, session, save } = await setup();
    const call = save();
    const r = ctrl.expectOne(SETTINGS);
    void session.logout();
    ctrl.expectOne(`${AUTH}/logout`).flush(null);
    refuse(r);
    await call;
    await settle();
    ctrl.verify();
  });
});
