import { Provider, signal } from '@angular/core';
import { TenantInfo } from '@cinema/api-client';
import { TenantState, TenantStore } from './tenant.store';

/** TenantStore giả cho spec các màn: rạp đã sẵn sàng, không gọi API. */
export function provideFakeTenant(info: Partial<TenantInfo> = {}): Provider {
  const tenant: TenantInfo = { name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed', maxSeatsPerHold: 8, ...info };
  const fake: Pick<TenantStore, 'state' | 'tenant' | 'maxSeats' | 'ensure'> = {
    state: signal<TenantState>('ready'),
    tenant: signal(tenant),
    maxSeats: signal(tenant.maxSeatsPerHold ?? 8),
    ensure: () => Promise.resolve('ready'),
  };
  return { provide: TenantStore, useValue: fake };
}
