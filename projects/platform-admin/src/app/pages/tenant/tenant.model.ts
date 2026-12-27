import { ApiError, PlatformTenantDetail, StaffMember } from '@cinema/api-client';
import { unsure, why } from '@cinema/staff';
import { deriveBrand, formatVND, isHexColor, Tone } from '@cinema/ui';
import { NONE, num, percent, share, toRow } from '../tenants/tenants.model';

/** Số tên cụm ghi ra trước khi gộp phần còn lại. */
const NAMED = 3;

export interface TenantInfo {
  /** Địa chỉ trang bán vé và ngày tạo. */
  about: string;
  /** Trống khi không suy được tên miền từ địa chỉ đang mở. */
  shopUrl?: string;
  status: 'active' | 'locked';
  lines: { label: string; value: string }[];
  /** Màu rạp đặt và màu nút suy ra ở nền sáng; chưa đặt hoặc hỏng thì trống. */
  brand?: { color: string; text: string };
}

export function cinemaText(names: string[]): string {
  if (!names.length) return 'Chưa có cụm nào';
  const rest = names.length - NAMED;
  return `${num(names.length)} · ${names.slice(0, NAMED).join(', ')}${rest > 0 ? ` và ${num(rest)} cụm nữa` : ''}`;
}

/** `at` là địa chỉ đang mở trang này. */
export function tenantInfo(d: PlatformTenantDetail, at: { protocol: string; host: string }): TenantInfo {
  const { host, status, tickets, created } = toRow(d.tenant, at.host);
  const color = d.tenant.brandColor;
  return {
    about: `${host} · tạo ${created}`,
    shopUrl: host === d.tenant.slug ? undefined : `${at.protocol}//${host}`,
    status,
    lines: [
      { label: 'Cụm rạp', value: cinemaText(d.cinemas) },
      { label: 'Phòng chiếu', value: `${num(d.rooms)} phòng · ${num(d.seats)} ghế` },
      { label: 'Nhân viên', value: `${num(d.accounts)} tài khoản` },
      { label: 'Vé tháng này', value: tickets },
      { label: 'Doanh thu tháng này', value: d.revenueThisMonth === null ? NONE : formatVND(d.revenueThisMonth) },
    ],
    brand: color && isHexColor(color) ? { color, text: `${color} → nút ${deriveBrand(color, 'light').brand}` } : undefined,
  };
}

/** Nhãn tỉ lệ gửi webhook 24 giờ qua; chưa gửi lần nào thì không có. Màu theo số đang ghi ra. */
export function webhookBadge(w: PlatformTenantDetail['webhooks']): { tone: Tone; text: string } | undefined {
  if (!w?.total) return undefined;
  const p = percent(w.sent, w.total);
  return { tone: p >= 99 ? 'success' : p >= 90 ? 'warning' : 'danger', text: `Webhook ${share(w.sent, w.total)} thành công` };
}

/** Chưa đăng nhập lần nào nên có thể chưa ai thấy mật khẩu tạm. */
export const neverSeen = (o: StaffMember) => o.active && o.mustChangePassword && !o.lastSeenAt;

/** Không biết server đã làm chưa. SYNC_FAILED là 502 nhưng rõ kết quả; dưới 400 là làm rồi mà không đọc được lời trả lời. */
export const uncertain = (e: ApiError) => (unsure(e) || e.status < 400) && e.code !== 'SYNC_FAILED';

/** Câu báo khi server từ chối; `what` là thứ đang làm việc với. */
export function refusal(e: ApiError, what: string): string {
  if (e.status === 403) return 'Tài khoản này không có quyền làm việc này.';
  return e.status === 404 ? `Không tìm thấy ${what} này nữa.` : e.message;
}

export type KeyJob = 'regenerate' | 'resync';

/** Lời nhắc bấm Đồng bộ lại; tạo lại mà bị từ chối thẳng thì khóa không đổi nên không cần. */
export function keyTrouble(job: KeyJob, e: ApiError): string | undefined {
  const failed = e.code === 'SYNC_FAILED';
  if (job === 'regenerate') {
    if (failed) return 'Chưa tạo lại được, khóa cũ vẫn dùng. Nếu rạp báo không thanh toán được thì bấm Đồng bộ lại.';
    return uncertain(e) ? 'Chưa rõ đã tạo lại chưa. Bạn bấm Đồng bộ lại để ba nơi dùng cùng một khóa.' : undefined;
  }
  if (failed) return 'Chưa đồng bộ lại được vì dịch vụ đặt vé hoặc cổng thanh toán chưa nhận. Bạn bấm Đồng bộ lại sau ít phút nhé.';
  return uncertain(e) ? `${why(e)}, chưa rõ đã đồng bộ lại chưa. Bạn bấm Đồng bộ lại lần nữa nhé.` : `Chưa đồng bộ lại được. ${refusal(e, 'rạp')}`;
}
