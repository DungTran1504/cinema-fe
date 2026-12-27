import { inject, Provider, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TenantInfo } from '@cinema/api-client';
import { TenantState, TenantStore } from './tenant.store';

/** TenantStore giả cho spec các màn: rạp đã sẵn sàng, không gọi API; `info` null là chưa tải được rạp. */
export function provideFakeTenant(info: Partial<TenantInfo> | null = {}, state: TenantState = 'ready'): Provider {
  const tenant: TenantInfo | null = info && { name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed', maxSeatsPerHold: 8, ...info };
  return {
    provide: TenantStore,
    useFactory: () => {
      const router = inject(Router);
      const onlineSales = signal(tenant?.onlineSalesEnabled !== false);
      const fake: Pick<TenantStore, 'state' | 'tenant' | 'maxSeats' | 'ensure' | 'onlineSales' | 'counterOpen' | 'pauseOnlineSales' | 'showPaused'> = {
        state: signal<TenantState>(state),
        tenant: signal(tenant),
        maxSeats: signal(tenant?.maxSeatsPerHold ?? 8),
        ensure: () => Promise.resolve(state),
        onlineSales,
        counterOpen: signal(!!tenant && !tenant.locked),
        pauseOnlineSales: () => onlineSales.set(false),
        showPaused: () => router.navigate(['/rap-tam-ngung'], { skipLocationChange: true }),
      };
      return fake;
    },
  };
}
