import { RapSettings, RapSettingsInput } from '@cinema/api-client';
import { contrast, deriveBrand } from '@cinema/ui';

export const COLOR_RULE = 'Mã màu gồm 6 ký tự 0–9, A–F';

/** Màu gợi ý của d4-Settings. */
export const PRESETS = [
  { hex: '2f80ed', label: 'Xanh dương' },
  { hex: 'f2542d', label: 'Cam đỏ' },
  { hex: '12a594', label: 'Xanh ngọc' },
  { hex: '8e4ec6', label: 'Tím' },
  { hex: 'e5484d', label: 'Đỏ' },
  { hex: 'f5d90a', label: 'Vàng chanh' },
];
const HOLD_MINUTES = [5, 7, 10, 15];
const MAX_SEATS = 10;

export interface SettingsDraft {
  logoUrl: string | null;
  /** Mã màu không có dấu #, giữ như đã gõ; trống: rạp chưa đặt màu. */
  color: string;
  holdMinutes: number;
  /** Số ghế như đã gõ. */
  seats: string;
  online: boolean;
}

export function toDraft(s: RapSettings): SettingsDraft {
  return { logoUrl: s.logoUrl, color: (s.brandColor ?? '').replace('#', ''), holdMinutes: s.holdMinutes, seats: String(s.maxSeatsPerHold), online: s.onlineSalesEnabled };
}

/** Mã màu trong chữ gõ hoặc dán vào. Không tìm thấy mã đủ 6 ký tự thì giữ chữ đã gõ để báo lỗi, không lọc ra một màu khác. */
export function parseHex(text: string): string {
  return /(?<![0-9a-z])[0-9a-f]{6}(?![0-9a-z])/i.exec(text)?.[0] ?? text.replace(/[\s#]/g, '').slice(0, 6);
}

export const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const ratioText = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');

/** Nút thật sẽ dùng màu nào ở trang bán vé (nền tối) và trang quản trị (nền sáng); tỉ lệ là số thấp hơn của hai nền. */
export function brandReport(hex: string): { text: string; error?: undefined } | { error: string; text?: undefined } {
  const color = `#${hex.replace('#', '').toLowerCase()}`;
  if (!/^#[0-9a-f]{6}$/.test(color)) return { error: COLOR_RULE };
  try {
    const [dark, light] = [deriveBrand(color, 'dark'), deriveBrand(color, 'light')];
    const ratio = Math.min(...[dark, light].map((t) => contrast(t['on-brand'], t.brand)));
    const grounds = light.brand === dark.brand ? [['cả nền sáng và nền tối', light.brand]] : [['nền sáng', light.brand], ['nền tối', dark.brand]];
    const changed = grounds.filter(([, brand]) => brand !== color).map(([ground, brand]) => `Ở ${ground}, nút được chỉnh thành ${brand} để đọc rõ.`);
    return { text: [`Chữ trên nút đạt ${ratioText(ratio)} : 1, đủ chuẩn AA.`, ...changed].join(' ') };
  } catch {
    return { error: COLOR_RULE };
  }
}

/** Địa chỉ trang bán vé, suy từ địa chỉ trang quản trị; không suy được thì chỉ ghi tên miền con. */
export function shopHost(slug: string, host: string): string {
  if (/^(admin\.)?localhost:4201$/.test(host)) return `${slug}.localhost:4200`;
  return host.startsWith('admin.') ? `${slug}.${host.slice('admin.'.length)}` : slug;
}

export function holdOptions(current: number): number[] {
  return [...new Set([...HOLD_MINUTES, current])].sort((a, b) => a - b);
}

/** Số ghế từ 1 đến 10, ngoài khoảng hoặc không phải số thì null. */
export function parseSeats(text: string): number | null {
  const n = /^\s*\d+\s*$/.test(text) ? Number(text) : 0;
  return n >= 1 && n <= MAX_SEATS ? n : null;
}

const SAME: { [K in keyof SettingsDraft]: (a: SettingsDraft[K], b: SettingsDraft[K]) => boolean } = {
  logoUrl: Object.is,
  color: sameColor,
  holdMinutes: Object.is,
  seats: (a, b) => (parseSeats(a) ?? a) === (parseSeats(b) ?? b),
  online: Object.is,
};
const same = <K extends keyof SettingsDraft>(k: K, a: SettingsDraft, b: SettingsDraft) => SAME[k](a[k], b[k]);

export function sameDraft(a: SettingsDraft, b: SettingsDraft): boolean {
  return (Object.keys(SAME) as (keyof SettingsDraft)[]).every((k) => same(k, a, b));
}

/**
 * Server có bản mới: ô chưa đổi so với `from` thì theo `to`, ô đã đổi thì giữ.
 * `lost`: bản đã gửi mà chưa rõ kết quả; ô nó đã đổi thì cũng giữ, kể cả khi người dùng vừa trả về như cũ.
 */
export function rebaseDraft(d: SettingsDraft, from: RapSettings, to: RapSettings, lost = toDraft(from)): SettingsDraft {
  const [old, now] = [toDraft(from), toDraft(to)];
  const pick = <K extends keyof SettingsDraft>(k: K): SettingsDraft[K] => (same(k, d, old) && same(k, lost, old) ? now[k] : d[k]);
  return { logoUrl: pick('logoUrl'), color: pick('color'), holdMinutes: pick('holdMinutes'), seats: pick('seats'), online: pick('online') };
}

/** Thân của lần lưu. Cờ bán online chỉ có khi người dùng đã gạt khác `saved`, để tab mở từ lâu không bật bán lại. */
export function toSettingsInput(saved: RapSettings, d: SettingsDraft): RapSettingsInput {
  const old = toDraft(saved);
  return {
    logoUrl: d.logoUrl,
    brandColor: same('color', d, old) ? saved.brandColor : `#${d.color.toLowerCase()}`,
    holdMinutes: d.holdMinutes,
    maxSeatsPerHold: parseSeats(d.seats) ?? saved.maxSeatsPerHold,
    ...(d.online === saved.onlineSalesEnabled ? {} : { onlineSalesEnabled: d.online }),
  };
}

/** Mọi trường đã gửi đều đã nằm trên server. */
export function applied(now: RapSettings, sent: RapSettingsInput): boolean {
  return (Object.keys(sent) as (keyof RapSettings)[]).every((k) => now[k] === sent[k]);
}
