import { Component } from '@angular/core';
import { Routes } from '@angular/router';
import { CHECKERS, SELLERS, staffGuard } from './core/staff.guard';
import { BlockedPage } from './pages/blocked/blocked.page';

/** Đường dẫn không tên: staffGuard chuyển về màn theo vai trò, trang này không bao giờ hiện. */
@Component({ selector: 'app-empty-page', template: '' })
class EmptyPage {}

export const routes: Routes = [
  { path: 'dang-nhap', loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage) },
  { path: 'quay', loadComponent: () => import('./pages/pos/pos.page').then((m) => m.PosPage), canActivate: [staffGuard], data: { roles: SELLERS } },
  { path: 'soat-ve', loadComponent: () => import('./pages/gate/gate.page').then((m) => m.GatePage), canActivate: [staffGuard], data: { roles: CHECKERS } },
  // Không tải lazy: lúc mất mạng cũng phải hiện được.
  { path: 'mat-mang', component: BlockedPage, data: { kind: 'offline' } },
  { path: 'khong-co-quyen', component: BlockedPage, data: { kind: 'forbidden' } },
  { path: '**', component: EmptyPage, canActivate: [staffGuard] },
];
