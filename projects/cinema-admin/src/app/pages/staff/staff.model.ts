import { AdminCinemaView, ApiError, StaffInput, StaffMember, StaffPatch } from '@cinema/api-client';
import { formatDateKey, formatTime, IconName, STATUSES, Tone, vnDateKey } from '@cinema/ui';
import { unsure } from '../../shared/unsure';

/** Vai trò chủ rạp cấp được; thêm chủ rạp là việc của chủ nền tảng. */
export type GrantedRole = 'CINEMA_MANAGER' | 'CASHIER' | 'TICKET_CHECKER';
export const GRANTED: GrantedRole[] = ['CINEMA_MANAGER', 'CASHIER', 'TICKET_CHECKER'];

export interface RoleInfo {
  tone: Tone;
  icon: IconName;
  name: string;
  short: string;
  /** Những gì vai trò này thấy. */
  sees: string;
}

export const ROLES: Record<'TENANT_OWNER' | GrantedRole, RoleInfo> = {
  TENANT_OWNER: { tone: 'brand', icon: 'building-2', name: 'Chủ rạp', short: 'Toàn quyền', sees: 'Mọi màn, mọi cụm, cài đặt và nhân viên.' },
  CINEMA_MANAGER: { tone: 'info', icon: 'calendar-clock', name: 'Quản lý cụm', short: 'Vận hành cụm được giao', sees: 'Lịch chiếu, phòng, giá, đơn hàng của cụm được giao.' },
  CASHIER: { tone: 'neutral', icon: 'store', name: 'Thu ngân', short: 'Bán tại quầy', sees: 'Chỉ Bán tại quầy và đơn của mình.' },
  TICKET_CHECKER: { tone: 'neutral', icon: 'scan-line', name: 'Soát vé', short: 'Quét vé ở cửa phòng', sees: 'Chỉ màn Soát vé trên điện thoại.' },
};

export const rolesOf = (m: StaffMember): RoleInfo[] => (Object.keys(ROLES) as (keyof typeof ROLES)[]).filter((r) => m.roles.includes(r)).map((r) => ROLES[r]);

export interface StaffState {
  tone: Tone;
  icon: IconName;
  text: string;
}

const preset = (key: string): StaffState => {
  const [tone, icon, text] = STATUSES[key];
  return { tone, icon, text };
};

export function staffState(m: StaffMember): StaffState {
  if (!m.active) return preset('locked');
  if (!m.mustChangePassword) return preset('active');
  return { tone: 'warning', icon: 'clock', text: m.lastSeenAt ? 'Chờ đổi mật khẩu' : 'Đã mời' };
}

const MINUTE = 60_000;

/** Cột Hoạt động; `nowMs` là giờ server. */
export function lastSeen(m: StaffMember, nowMs: number): string {
  if (m.active && m.mustChangePassword && m.tempPasswordExpiresAt) {
    const left = Date.parse(m.tempPasswordExpiresAt) - nowMs;
    if (left <= 0) return 'Mật khẩu tạm đã hết hạn';
    // Về phút trước: giờ server đo được lệch vài giây, vừa cấp mà ra 49 giờ thì sai.
    return `Mật khẩu tạm còn ${Math.max(1, Math.ceil(Math.round(left / MINUTE) / 60))} giờ`;
  }
  if (!m.lastSeenAt) return 'Chưa đăng nhập';
  const at = new Date(m.lastSeenAt);
  const day = vnDateKey(at);
  return `${formatTime(at)} ${day === vnDateKey(new Date(nowMs)) ? 'hôm nay' : formatDateKey(day, false)}`;
}

/** Cụm không còn thì bỏ qua; không còn cụm nào thì "—", vì trống là "Mọi cụm". */
export function clusterText(m: StaffMember, cinemas: AdminCinemaView[]): string {
  if (!m.cinemaIds.length) return 'Mọi cụm';
  return cinemas.filter((c) => m.cinemaIds.includes(c.id)).map((c) => c.name).join(', ') || '—';
}

/** "Trần Quốc Việt" ⇒ "QV" */
export const avatarOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();

/** Dạng để so email; server cũng lưu chữ thường. */
export const emailKey = (email: string) => email.trim().toLowerCase();

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Các trường của `now` khác bản `old`. */
export function staffPatch(old: StaffMember, now: Omit<StaffInput, 'email'>): StaffPatch {
  return {
    ...(now.name === old.name ? {} : { name: now.name }),
    ...(sameSet(now.roles, old.roles) ? {} : { roles: now.roles }),
    ...(sameSet(now.cinemaIds, old.cinemaIds) ? {} : { cinemaIds: now.cinemaIds }),
  };
}

export const isEmpty = (patch: StaffPatch) => Object.keys(patch).length === 0;

/** Server đã có đủ các thay đổi này. */
export const applied = (m: StaffMember, patch: StaffPatch) => isEmpty(staffPatch(m, { ...m, ...patch })) && (patch.active ?? m.active) === m.active;

/** Câu báo khi server từ chối. */
export function refusal(e: ApiError): string {
  if (e.status === 403) return 'Tài khoản của bạn không có quyền làm việc này.';
  return e.status === 404 ? 'Không tìm thấy nhân viên này nữa.' : e.message;
}

/** Câu báo kết quả về sau khi đã rời trang; không còn gì phải làm thì undefined. `secret`: xong là có mật khẩu tạm mà không ai thấy. */
export function lateNotice(what: string, error?: ApiError, secret = false): string | undefined {
  if (!error) return secret ? `Đã ${what} nhưng chưa ai thấy mật khẩu tạm. Bạn mở Nhân viên rồi cấp lại nhé.` : undefined;
  // 401: đã có hộp thoại hết phiên.
  if (error.status === 401) return undefined;
  return unsure(error) ? `Chưa rõ đã ${what} chưa. Bạn mở Nhân viên để xem lại nhé.` : `Chưa ${what} được. ${refusal(error)}`;
}
