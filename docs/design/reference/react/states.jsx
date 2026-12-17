import { cx } from './util.js';
import { Icon } from './Icon.jsx';

export function Skeleton({ shape = 'text', width, height, lines, radius, className }) {
  if (lines) return <span className="cb-skel-lines" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className="cb-skel cb-skel--text" style={{ width: i === lines - 1 ? '60%' : width || '100%' }} />)}</span>;
  return <span aria-hidden="true" className={cx('cb-skel', 'cb-skel--' + shape, className)} style={{ width: width || (shape === 'text' ? '100%' : undefined), height, borderRadius: radius }} />;
}

export function EmptyState({ icon = 'film', title, description, actions, compact, className }) {
  return (
    <div className={cx('cb-state', compact && 'cb-state--compact', className)}>
      <span className="cb-state__icon"><Icon name={icon} size={26} /></span>
      <h3 className="cb-state__title">{title}</h3>
      {description && <p className="cb-state__desc">{description}</p>}
      {actions && <div className="cb-state__actions">{actions}</div>}
    </div>
  );
}

export const ERROR_KINDS = {
  error: { tone: 'danger', icon: 'circle-alert', title: 'Không tải được dữ liệu', description: 'Có lỗi xảy ra phía chúng tôi. Bạn thử lại sau ít phút nhé.' },
  offline: { tone: 'warning', icon: 'wifi-off', title: 'Mất kết nối mạng', description: 'Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.' },
  forbidden: { tone: 'neutral', icon: 'lock', title: 'Bạn không có quyền xem trang này', description: 'Liên hệ chủ rạp hoặc quản lý cụm để được cấp quyền.' },
  session: { tone: 'neutral', icon: 'log-out', title: 'Phiên đăng nhập đã hết hạn', description: 'Vì an toàn, bạn cần đăng nhập lại để tiếp tục.' },
  notfound: { tone: 'neutral', icon: 'map-pin', title: 'Không tìm thấy rạp', description: 'Địa chỉ trang có thể bị gõ sai. Kiểm tra lại tên rạp trong đường dẫn.' },
};
export function ErrorState({ kind = 'error', icon, title, description, actions, onRetry, retryLabel = 'Thử lại', compact, className }) {
  const k = ERROR_KINDS[kind] || ERROR_KINDS.error;
  return (
    <div role="alert" className={cx('cb-state', k.tone !== 'neutral' && 'cb-state--' + k.tone, compact && 'cb-state--compact', className)}>
      <span className="cb-state__icon"><Icon name={icon || k.icon} size={26} /></span>
      <h3 className="cb-state__title">{title || k.title}</h3>
      <p className="cb-state__desc">{description || k.description}</p>
      {(actions || onRetry) && <div className="cb-state__actions">{actions}{onRetry && <button type="button" className="cb-btn cb-btn--secondary cb-btn--md" onClick={onRetry}><Icon name="refresh-cw" size={18} /><span>{retryLabel}</span></button>}</div>}
    </div>
  );
}
