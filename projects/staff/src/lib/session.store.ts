import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError, AuthApi, AuthSession, StaffUser, toApiError, TokenResponse } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { STAFF_APP } from './staff-app';

export type SessionState = 'unknown' | 'in' | 'out' | 'expired' | 'error';

const EARLY_MS = 30_000;
const LOCK_WAIT_MS = 15_000;
const STORES = [() => sessionStorage, () => localStorage];

const expiredError = () => new ApiError(401, 'SESSION_EXPIRED', 'Phiên đăng nhập đã hết hạn');

/** Phiên nhân viên: access token chỉ ở bộ nhớ, refresh token ở storage và đổi mới sau mỗi lần dùng. */
@Injectable({ providedIn: 'root' })
export class SessionStore implements AuthSession {
  private readonly api = inject(AuthApi);
  private readonly toasts = inject(ToastService);
  private readonly app = inject(STAFF_APP);
  private readonly key = this.app.storageKey;
  private readonly stateSig = signal<SessionState>('unknown');
  private readonly userSig = signal<StaffUser | null>(null);
  private access: { token: string; until: number } | null = null;
  /** Refresh token khi trình duyệt chặn storage: dùng tới khi đóng trang. */
  private memory: string | null = null;
  /** Tăng khi đăng nhập/đăng xuất: lần làm mới bắt đầu trước đó không được ghi vào phiên hiện tại. */
  private epoch = 0;
  private refreshing: Promise<string> | null = null;
  /** Người dùng gần nhất của tab, nhớ cả sau khi đăng xuất. */
  private last?: string;

  readonly state = this.stateSig.asReadonly();
  /** Hết phiên vẫn giữ, để màn đang xem phía sau hộp thoại không trống. */
  readonly user = this.userSig.asReadonly();
  /** Chủ rạp: người duy nhất thêm được cụm. */
  readonly owner = computed(() => !!this.userSig()?.roles.includes('TENANT_OWNER'));
  /** Đang dùng mật khẩu tạm: chưa có vai trò nào cho tới khi đổi. */
  readonly mustChange = computed(() => !!this.userSig()?.mustChangePassword);

  async login(email: string, password: string, remember: boolean): Promise<void> {
    const r = await firstValueFrom(this.api.login(email, password));
    const refused = this.app.refuse(r.user);
    if (refused !== null) {
      this.revoke(r.refreshToken);
      throw new ApiError(403, 'NOT_STAFF', refused);
    }
    this.reset();
    try {
      (remember ? localStorage : sessionStorage).setItem(this.key, r.refreshToken);
    } catch {
      this.memory = r.refreshToken;
    }
    this.accept(r);
  }

  /** Gọi trước khi mở màn cần đăng nhập. Token bị từ chối lúc này là 'out': chưa có màn nào đang xem để báo hết phiên. */
  async ensure(): Promise<SessionState> {
    if (this.stateSig() === 'in') return 'in';
    let next: SessionState = 'out';
    if (this.read()) {
      try {
        await this.refresh();
      } catch (e) {
        next = toApiError(e).code === 'SESSION_EXPIRED' ? 'out' : 'error';
      }
    }
    if (this.stateSig() !== 'in') this.stateSig.set(next);
    return this.stateSig();
  }

  accessToken(): string | null {
    return this.access && this.access.until - Date.now() >= EARLY_MS ? this.access.token : null;
  }

  refresh(): Promise<string> {
    if (this.refreshing) return this.refreshing;
    const epoch = this.epoch;
    const p = this.locked(() => this.rotate(epoch)).finally(() => {
      if (this.refreshing === p) this.refreshing = null;
    });
    return (this.refreshing = p);
  }

  async logout(): Promise<void> {
    const token = this.read();
    this.reset();
    this.toasts.clear();
    this.userSig.set(null);
    this.stateSig.set('out');
    if (token) await this.revoke(token);
  }

  /** Server thu hồi mọi phiên cũ và trả phiên mới, nên thay cả hai token. */
  async changePassword(current: string, next: string): Promise<void> {
    const epoch = this.epoch;
    // Nhớ trước: lượt làm mới đang chạy có thể bị từ chối và xóa token cũ trước khi có phản hồi.
    const store = this.holder();
    const r = await firstValueFrom(this.api.changePassword(current, next));
    if (epoch !== this.epoch) {
      this.revoke(r.refreshToken);
      throw expiredError();
    }
    this.replace(r.refreshToken, store);
    this.accept(r);
  }

  /** Mỗi refresh token chỉ dùng được một lần, nên đọc token bên trong khóa: tab khác có thể vừa đổi. */
  private async rotate(epoch: number): Promise<string> {
    const stale = () => epoch !== this.epoch;
    let sent: string | null = null;
    for (let i = 0; i < 2 && !stale(); i++) {
      const token = this.read();
      if (!token || token === sent) break;
      sent = token;
      const send = () => firstValueFrom(this.api.refresh(token));
      const r = await send()
        .catch((e: ApiError) => {
          // Mất phản hồi: server có thể đã xoay, token cũ chỉ dùng lại được trong 20 giây nên gửi lại ngay.
          if (stale() || (e.status >= 400 && e.status < 500)) throw e;
          return send();
        })
        .catch((e: ApiError) => {
          if (e.status === 401) return null;
          throw e;
        });
      if (r && this.read() === token) {
        this.replace(r.refreshToken);
        this.accept(r);
        return r.accessToken;
      }
      // Đã đăng xuất trong lúc chờ: bỏ token vừa nhận. Tab khác vừa xoay thì không: thu hồi một token là mất cả phiên.
      if (r && (stale() || !this.read())) this.revoke(r.refreshToken);
    }
    if (!stale()) {
      if (sent) this.drop(sent);
      this.access = null;
      // Người dùng đã tự đăng xuất, trang cũ còn gọi API: không phải hết phiên.
      if (this.stateSig() !== 'out') this.stateSig.set('expired');
    }
    throw expiredError();
  }

  /** Khóa bị chặn hoặc tab giữ khóa bị treo thì chạy không khóa. */
  private async locked(run: () => Promise<string>): Promise<string> {
    const locks = navigator.locks as LockManager | undefined;
    if (!locks) return run();
    let started = false;
    const once = () => {
      started = true;
      return run();
    };
    try {
      return await locks.request(this.key, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, once);
    } catch (e) {
      if (started) throw e;
      return run();
    }
  }

  private accept(r: TokenResponse): void {
    // Lời dặn còn treo (vd. trả tiền cho khách) là của người trước.
    if (this.last && this.last !== r.user.id) this.toasts.clear();
    this.last = r.user.id;
    this.access = { token: r.accessToken, until: Date.now() + r.expiresIn * 1000 };
    this.userSig.set(r.user);
    this.stateSig.set('in');
  }

  private reset(): void {
    this.epoch++;
    this.refreshing = null;
    this.access = null;
    this.drop();
  }

  private revoke(refreshToken: string): Promise<void> {
    return firstValueFrom(this.api.logout(refreshToken)).catch(() => undefined);
  }

  private read(): string | null {
    try {
      return sessionStorage.getItem(this.key) ?? localStorage.getItem(this.key) ?? this.memory;
    } catch {
      return this.memory;
    }
  }

  /** Nơi đang giữ token; storage bị chặn hoặc chưa có token thì undefined. */
  private holder(): Storage | undefined {
    try {
      return STORES.map((s) => s()).find((s) => s.getItem(this.key) !== null);
    } catch {
      return undefined;
    }
  }

  /** Ghi token mới vào đúng chỗ của token cũ. */
  private replace(token: string, store = this.holder()): void {
    try {
      if (store) store.setItem(this.key, token);
      else this.memory = token;
    } catch {
      this.memory = token;
    }
  }

  /** Xoá token đã lưu; có `only` thì chỉ xoá khi đúng token đó. */
  private drop(only?: string): void {
    if (!only || this.memory === only) this.memory = null;
    for (const s of STORES)
      try {
        if (!only || s().getItem(this.key) === only) s().removeItem(this.key);
      } catch {
        // storage bị chặn: không có gì để xoá
      }
  }
}
