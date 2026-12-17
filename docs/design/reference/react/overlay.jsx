import { cx, useEffect, useRef } from './util.js';
import { Icon } from './Icon.jsx';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function useModal(open, onClose, ref, contained) {
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const el = ref.current; const first = el && el.querySelector('[data-autofocus]') || el && el.querySelector(FOCUSABLE);
    if (first && !contained) first.focus();
    const key = (e) => {
      if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && el) { const f = [...el.querySelectorAll(FOCUSABLE)]; if (!f.length) return; const a = f[0], b = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); } }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); if (prev && prev.focus && !contained) prev.focus(); };
  }, [open]);
}
const Close = ({ onClose, className }) => onClose ? <button type="button" className={cx('cb-iconbtn', className)} aria-label="Đóng" onClick={onClose}><Icon name="x" size={20} /></button> : null;

/** Bảng trượt từ dưới lên (điện thoại). contained: nằm trong khung cha thay vì phủ cả màn hình. */
export function BottomSheet({ open = true, title, children, footer, onClose, contained, className }) {
  const ref = useRef(null); useModal(open, onClose, ref, contained);
  if (!open) return null;
  return (
    <div className={cx('cb-layer', 'cb-sheet-layer', contained && 'cb-layer--contained')}>
      <div className="cb-scrim" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cx('cb-sheet', className)}>
        <div className="cb-sheet__handle" aria-hidden="true" />
        <div className="cb-sheet__head"><h2 className="cb-sheet__title">{title}</h2><Close onClose={onClose} /></div>
        <div className="cb-sheet__body">{children}</div>
        {footer && <div className="cb-sheet__foot">{footer}</div>}
      </div>
    </div>
  );
}

const TONE_ICON = { warning: 'clock', danger: 'circle-alert', success: 'circle-check', info: 'info', neutral: 'info' };
/** Hộp thoại xác nhận/thông báo. */
export function Dialog({ open = true, tone = 'neutral', icon, title, description, children, actions, onClose, dismissible = true, contained, className }) {
  const ref = useRef(null); useModal(open, dismissible ? onClose : null, ref, contained);
  if (!open) return null;
  return (
    <div className={cx('cb-layer', 'cb-dialog-layer', contained && 'cb-layer--contained')}>
      <div className="cb-scrim" onClick={dismissible ? onClose : undefined} />
      <div ref={ref} role={tone === 'danger' || tone === 'warning' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="cb-dlg-t" aria-describedby={description ? 'cb-dlg-d' : undefined}
        className={cx('cb-dialog', 'cb-dialog--' + tone, className)}>
        {dismissible && <Close onClose={onClose} className="cb-dialog__close" />}
        <div className="cb-dialog__icon"><Icon name={icon || TONE_ICON[tone]} size={24} /></div>
        <h2 className="cb-dialog__title" id="cb-dlg-t">{title}</h2>
        {description && <p className="cb-dialog__desc" id="cb-dlg-d">{description}</p>}
        {children && <div className="cb-dialog__body">{children}</div>}
        {actions && <div className="cb-dialog__actions">{actions}</div>}
      </div>
    </div>
  );
}

/** Ngăn kéo chi tiết từ phải sang (quản trị). */
export function Drawer({ open = true, title, subtitle, children, footer, onClose, contained, width, className }) {
  const ref = useRef(null); useModal(open, onClose, ref, contained);
  if (!open) return null;
  return (
    <div className={cx('cb-layer', 'cb-drawer-layer', contained && 'cb-layer--contained')}>
      <div className="cb-scrim" onClick={onClose} />
      <aside ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cx('cb-drawer', className)} style={width ? { width } : undefined}>
        <div className="cb-drawer__head"><div><h2 className="cb-drawer__title">{title}</h2>{subtitle && <p className="cb-drawer__sub">{subtitle}</p>}</div><Close onClose={onClose} /></div>
        <div className="cb-drawer__body">{children}</div>
        {footer && <div className="cb-drawer__foot">{footer}</div>}
      </aside>
    </div>
  );
}

const TOAST_ICON = { neutral: 'info', info: 'info', success: 'circle-check', warning: 'triangle-alert', danger: 'circle-alert' };
/** Thông báo nhanh. Đặt trong .cb-toast-region; tự ẩn sau duration ms (0 = không tự ẩn). */
export function Toast({ tone = 'neutral', icon, title, message, action, onAction, onClose, duration = 4000, className }) {
  useEffect(() => { if (!duration || !onClose) return; const t = setTimeout(onClose, duration); return () => clearTimeout(t); }, [duration]);
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('cb-toast', 'cb-toast--' + tone, className)}>
      <span className="cb-toast__icon"><Icon name={icon || TOAST_ICON[tone]} size={20} /></span>
      <div className="cb-toast__body">{title && <span className="cb-toast__title">{title}</span>}{message && <span className="cb-toast__msg">{message}</span>}</div>
      {action && <button type="button" className="cb-toast__action" onClick={onAction}>{action}</button>}
      <Close onClose={onClose} />
    </div>
  );
}
export function ToastRegion({ children, className, style }) { return <div className={cx('cb-toast-region', className)} style={style}>{children}</div>; }
