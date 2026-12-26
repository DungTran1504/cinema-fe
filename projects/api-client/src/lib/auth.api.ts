import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { TokenResponse } from './models';
import { timed } from './timed';

const BASE = '/api/v1/core/auth';
const AUTH_TIMEOUT_MS = 10_000;
const CHANGE_PASSWORD_TIMEOUT_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  login(email: string, password: string): Observable<TokenResponse> {
    return timed(this.http.post<TokenResponse>(`${BASE}/login`, { email, password }), AUTH_TIMEOUT_MS);
  }

  refresh(refreshToken: string): Observable<TokenResponse> {
    return timed(this.http.post<TokenResponse>(`${BASE}/refresh`, { refreshToken }), AUTH_TIMEOUT_MS);
  }

  logout(refreshToken: string): Observable<void> {
    return timed(this.http.post<void>(`${BASE}/logout`, { refreshToken }), AUTH_TIMEOUT_MS);
  }

  /** Cần đăng nhập. Mọi phiên cũ hết hiệu lực, phải dùng token trả về. Sai mật khẩu hiện tại ⇒ 400 WRONG_PASSWORD. */
  changePassword(currentPassword: string, newPassword: string): Observable<TokenResponse> {
    return timed(this.http.post<TokenResponse>('/api/v1/core/me/password', { currentPassword, newPassword }), CHANGE_PASSWORD_TIMEOUT_MS);
  }
}
