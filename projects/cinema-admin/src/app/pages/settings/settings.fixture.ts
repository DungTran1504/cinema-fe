import { RapSettings } from '@cinema/api-client';

export const SETTINGS_URL = '/api/v1/core/admin/settings';
export const MEDIA_URL = '/api/v1/core/admin/media';
export const media = (id: string) => `/api/v1/core/public/media/${id}`;

/** Cài đặt của Rạp Mây Xanh như d4-Settings. */
export const rapSettings = (over: Partial<RapSettings> = {}): RapSettings => ({
  logoUrl: null, brandColor: '#2f80ed', holdMinutes: 10, maxSeatsPerHold: 8, onlineSalesEnabled: true, ...over,
});
