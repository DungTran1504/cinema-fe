import { Component } from '@angular/core';
import { Routes } from '@angular/router';
import { CHECKERS, MANAGERS, OWNERS, passwordGuard, SELLERS, staffGuard } from './core/staff.guard';
import { BlockedPage } from './pages/blocked/blocked.page';
import { unsavedGuard } from './shared/unsaved-changes';

/** Đường dẫn không tên: staffGuard chuyển về màn theo vai trò. */
@Component({ selector: 'app-empty-page', template: '' })
class EmptyPage {}

export const routes: Routes = [
  { path: 'dang-nhap', loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage) },
  { path: 'doi-mat-khau', loadComponent: () => import('./pages/password/password.page').then((m) => m.PasswordPage), canActivate: [passwordGuard] },
  { path: 'quay', loadComponent: () => import('./pages/pos/pos.page').then((m) => m.PosPage), canActivate: [staffGuard], data: { roles: SELLERS } },
  { path: 'soat-ve', loadComponent: () => import('./pages/gate/gate.page').then((m) => m.GatePage), canActivate: [staffGuard], data: { roles: CHECKERS } },
  // Không tải lazy: lúc mất mạng cũng phải hiện được.
  { path: 'mat-mang', component: BlockedPage, data: { kind: 'offline' } },
  { path: 'khong-co-quyen', component: BlockedPage, data: { kind: 'forbidden' } },
  // Phải đứng trước khung: khung cũng khớp "/", hiện ra trống và không qua guard.
  { path: '', pathMatch: 'full', component: EmptyPage, canActivate: [staffGuard] },
  {
    path: '',
    loadComponent: () => import('./shell/admin-shell').then((m) => m.AdminShell),
    children: [
      { path: 'tong-quan', loadComponent: () => import('./pages/overview/overview.page').then((m) => m.OverviewPage), canActivate: [staffGuard], data: { roles: MANAGERS } },
      { path: 'lich-chieu', loadComponent: () => import('./pages/schedule/schedule.page').then((m) => m.SchedulePage), canActivate: [staffGuard], data: { roles: MANAGERS } },
      { path: 'phim', loadComponent: () => import('./pages/movies/movies.page').then((m) => m.MoviesPage), canActivate: [staffGuard], data: { roles: MANAGERS } },
      { path: 'phim/moi', loadComponent: () => import('./pages/movies/movie-form.page').then((m) => m.MovieFormPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: MANAGERS } },
      { path: 'phim/:id', loadComponent: () => import('./pages/movies/movie-form.page').then((m) => m.MovieFormPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: MANAGERS } },
      { path: 'cum-rap', loadComponent: () => import('./pages/rooms/rooms.page').then((m) => m.RoomsPage), canActivate: [staffGuard], data: { roles: MANAGERS } },
      { path: 'cum-rap/phong/:roomId', loadComponent: () => import('./pages/editor/editor.page').then((m) => m.EditorPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: MANAGERS } },
      { path: 'cum-rap/:cinemaId/phong-moi', loadComponent: () => import('./pages/editor/editor.page').then((m) => m.EditorPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: MANAGERS } },
      { path: 'bang-gia', loadComponent: () => import('./pages/prices/prices.page').then((m) => m.PricesPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: MANAGERS } },
      { path: 'don-hang', loadComponent: () => import('./pages/orders/orders.page').then((m) => m.OrdersPage), canActivate: [staffGuard], data: { roles: SELLERS } },
      { path: 'nhan-vien', loadComponent: () => import('./pages/staff/staff.page').then((m) => m.StaffPage), canActivate: [staffGuard], data: { roles: OWNERS } },
      { path: 'cai-dat', loadComponent: () => import('./pages/settings/settings.page').then((m) => m.SettingsPage), canActivate: [staffGuard], canDeactivate: [unsavedGuard], data: { roles: OWNERS } },
    ],
  },
  { path: '**', component: EmptyPage, canActivate: [staffGuard] },
];
