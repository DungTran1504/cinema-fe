import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withNavigationErrorHandler, withRouterConfig } from '@angular/router';
import { AUTH_SESSION, serverTimeInterceptor, staffAuthInterceptor } from '@cinema/api-client';
import { pageLoadFailed, SessionStore, STAFF_APP } from '@cinema/staff';

import { routes } from './app.routes';
import { CINEMA_APP } from './core/cinema-app';
import { lockedInterceptor } from './core/locked.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([lockedInterceptor, staffAuthInterceptor, serverTimeInterceptor])),
    { provide: STAFF_APP, useValue: CINEMA_APP },
    { provide: AUTH_SESSION, useExisting: SessionStore },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler(pageLoadFailed),
      // Mặc định thì bấm Back rồi chọn Ở lại làm mất một trang trong lịch sử trình duyệt.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
  ],
};
