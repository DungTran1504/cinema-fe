import { Routes } from '@angular/router';
import { tenantGuard } from './core/tenant.guard';

/** Route mua vé: bị chặn khi rạp tắt bán online. */
const SALES = { sales: true };
/** Màn thanh toán: tắt bán online vẫn cho vào nếu còn lượt giữ. */
const CHECKOUT = { sales: true, salesAllowHold: true };
const special = () => import('./pages/special/special.page').then((m) => m.SpecialPage);

export const routes: Routes = [
  { path: '_ds', loadComponent: () => import('./ds/ds.page').then((m) => m.DsPage) },
  { path: 'khong-tim-thay-rap', loadComponent: special, data: { kind: 'notfound' } },
  { path: 'rap-tam-ngung', loadComponent: special, data: { kind: 'paused' } },
  {
    path: '',
    canActivateChild: [tenantGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage), data: SALES },
      { path: 'phim/:id', loadComponent: () => import('./pages/movie/movie.page').then((m) => m.MoviePage), data: SALES },
      { path: 'suat/:id/chon-ghe', loadComponent: () => import('./pages/seats/seats.page').then((m) => m.SeatsPage), data: SALES },
      { path: 'suat/:id/thanh-toan', loadComponent: () => import('./pages/checkout/checkout.page').then((m) => m.CheckoutPage), data: CHECKOUT },
      { path: 'don/:id/xac-nhan', loadComponent: () => import('./pages/confirm/confirm.page').then((m) => m.ConfirmPage) },
      { path: 'don/:id/ve', loadComponent: () => import('./pages/ticket/ticket.page').then((m) => m.TicketPage) },
      { path: 'don/:id/that-bai', loadComponent: () => import('./pages/failed/failed.page').then((m) => m.FailedPage) },
      { path: 'tra-cuu', loadComponent: () => import('./pages/lookup/lookup.page').then((m) => m.LookupPage) },
      { path: '**', redirectTo: '' },
    ],
  },
];
