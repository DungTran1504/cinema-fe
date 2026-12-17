import { Routes } from '@angular/router';

export const routes: Routes = [{ path: '_ds', loadComponent: () => import('./ds/ds.page').then((m) => m.DsPage) }];
