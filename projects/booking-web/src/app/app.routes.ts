import { Routes } from '@angular/router';
import { tenantGuard } from './core/tenant.guard';

const placeholder = () => import('./pages/placeholder.page').then((m) => m.PlaceholderPage);

export const routes: Routes = [
  { path: '_ds', loadComponent: () => import('./ds/ds.page').then((m) => m.DsPage) },
  { path: 'khong-tim-thay-rap', loadComponent: placeholder, data: { kind: 'notfound' } },
  { path: 'rap-tam-ngung', loadComponent: placeholder, data: { kind: 'paused' } },
  {
    path: '',
    canActivateChild: [tenantGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage) },
      { path: 'phim/:id', loadComponent: () => import('./pages/movie/movie.page').then((m) => m.MoviePage) },
      { path: 'suat/:id/chon-ghe', loadComponent: () => import('./pages/seats/seats.page').then((m) => m.SeatsPage) },
      { path: 'suat/:id/thanh-toan', loadComponent: () => import('./pages/checkout/checkout.page').then((m) => m.CheckoutPage) },
      { path: 'don/:id/xac-nhan', loadComponent: () => import('./pages/confirm/confirm.page').then((m) => m.ConfirmPage) },
      { path: 'don/:id/ve', loadComponent: placeholder, data: { kind: 'todo', title: 'Vé điện tử', step: '4b' } },
      { path: 'don/:id/that-bai', loadComponent: placeholder, data: { kind: 'todo', title: 'Thanh toán không thành công', step: '4c' } },
      { path: 'tra-cuu', loadComponent: placeholder, data: { kind: 'todo', title: 'Tra cứu vé', step: '4c' } },
      { path: '**', redirectTo: '' },
    ],
  },
];
