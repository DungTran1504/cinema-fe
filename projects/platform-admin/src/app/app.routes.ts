import { Component } from '@angular/core';
import { Routes } from '@angular/router';
import { loadLoginPage, loadPasswordPage, passwordGuard } from '@cinema/staff';
import { platformGuard } from './core/platform.guard';
import { OfflinePage } from './pages/offline.page';

/** Chỗ trống của hai màn Tạo rạp mới, Chi tiết rạp. */
@Component({ selector: 'app-empty-page', template: '' })
class EmptyPage {}

export const routes: Routes = [
  { path: 'dang-nhap', loadComponent: loadLoginPage },
  { path: 'doi-mat-khau', loadComponent: loadPasswordPage, canActivate: [passwordGuard] },
  // Không tải lazy: lúc mất mạng cũng phải hiện được.
  { path: 'mat-mang', component: OfflinePage },
  // Phải đứng trước khung: khung cũng khớp "/", hiện ra trống và không qua guard.
  { path: '', pathMatch: 'full', redirectTo: '/rap' },
  {
    path: '',
    loadComponent: () => import('./shell/platform-shell').then((m) => m.PlatformShell),
    canActivateChild: [platformGuard],
    children: [
      { path: 'rap', loadComponent: () => import('./pages/tenants/tenants.page').then((m) => m.TenantsPage) },
      { path: 'rap/moi', component: EmptyPage },
      { path: 'rap/:id', component: EmptyPage },
    ],
  },
  { path: '**', redirectTo: '/rap' },
];
