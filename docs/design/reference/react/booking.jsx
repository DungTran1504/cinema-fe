import { cx, useState, useEffect, useRef, formatClock, formatVND } from './util.js';
import { Icon } from './Icon.jsx';
import { Button } from './controls.jsx';
import { AgeRating } from './browse.jsx';
import qrcode from 'qrcode-generator';

/* ---------- Chỉ báo kết nối trực tiếp ---------- */
const LIVE = {
  live: { text: 'Trực tiếp' },
  reconnecting: { text: 'Đang kết nối lại…', banner: 'Đang kết nối lại… sơ đồ ghế có thể chưa mới nhất', icon: 'refresh-cw' },
  offline: { text: 'Mất kết nối', banner: 'Mất kết nối mạng. Kiểm tra kết nối, sơ đồ ghế sẽ tự cập nhật khi có mạng lại.', icon: 'wifi-off' },
};
export function LiveIndicator({ status = 'live', variant = 'pill', message, className }) {
  const L = LIVE[status] || LIVE.live;
  if (variant === 'banner') {
    if (status === 'live') return null;
    return <div role="status" className={cx('cb-live-banner', status === 'offline' && 'cb-live-banner--offline', className)}>
      <Icon name={status === 'offline' ? 'wifi-off' : 'triangle-alert'} size={18} />{message || L.banner}</div>;
  }
  return (
    <span role="status" className={cx('cb-live', 'cb-live--' + status, className)}>
      {status === 'live' ? <span className="cb-live__dot" aria-hidden="true" /> : <Icon name={L.icon} size={14} strokeWidth={2.25} className={status === 'reconnecting' ? 'cb-spin' : ''} />}
      {message || L.text}
    </span>
  );
}

/* ---------- Đồng hồ giữ ghế ---------- */
export function useCountdown(expiresAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!expiresAt) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [expiresAt]);
  return expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : null;
}
export function HoldTimer({ seconds, expiresAt, warnAt = 120, criticalAt = 30, label = 'Giữ ghế', size = 'md', onExpire, vibrate = true, className }) {
  const auto = useCountdown(expiresAt);
  const left = seconds ?? auto ?? 0;
  const st = left <= 0 ? 'expired' : left <= criticalAt ? 'critical' : left <= warnAt ? 'warning' : 'normal';
  const prevSt = useRef(st); const [say, setSay] = useState('');
  useEffect(() => {
    if (prevSt.current !== st) {
      if (st === 'warning') setSay('Còn 2 phút giữ ghế');
      if (st === 'critical') { setSay(`Còn ${criticalAt} giây giữ ghế`); if (vibrate && navigator.vibrate) navigator.vibrate([120, 80, 120]); }
      if (st === 'expired') { setSay('Hết thời gian giữ ghế'); onExpire && onExpire(); }
      prevSt.current = st;
    }
  }, [st]);
  return (
    <span className={cx('cb-timer', st !== 'normal' && 'cb-timer--' + st, size === 'lg' && 'cb-timer--lg', className)}>
      <Icon name={st === 'expired' ? 'hourglass' : 'clock'} size={size === 'lg' ? 20 : 16} strokeWidth={2.25} />
      {label && <span className="cb-timer__label">{label}</span>}
      <span role="timer" aria-label={`Còn ${Math.floor(left / 60)} phút ${left % 60} giây`}>{formatClock(left)}</span>
      <span className="cb-sr" aria-live="polite">{say}</span>
    </span>
  );
}

/* ---------- Thanh tóm tắt cố định ---------- */
export function SummaryBar({ seats = [], total = 0, timer, actionLabel = 'Tiếp tục', onAction, actionHref, actionDisabled, loading, floating, emptyText = 'Chưa chọn ghế', className }) {
  const labels = seats.map((s) => (typeof s === 'string' ? s : s.id));
  const empty = labels.length === 0;
  return (
    <div className={cx('cb-summary', floating && 'cb-summary--floating', className)} role="region" aria-label="Tóm tắt đơn">
      <div className="cb-summary__inner">
        <div className="cb-summary__seats">
          <span className="cb-summary__k">{empty ? 'Ghế' : `${labels.length} ghế`}</span>
          <span className={cx('cb-summary__v', empty && 'cb-summary__empty')}>{empty ? emptyText : labels.join(', ')}</span>
        </div>
        {timer && <div className="cb-summary__timer">{timer}</div>}
        <div className="cb-summary__total"><span className="cb-summary__k">Tổng</span><span className="cb-summary__v" aria-live="polite">{formatVND(total)}</span></div>
        <div className="cb-summary__action"><Button variant="primary" size="lg" block iconRight="arrow-right" disabled={empty || actionDisabled} loading={loading} href={actionHref} onClick={onAction}>{actionLabel}</Button></div>
      </div>
    </div>
  );
}

/* ---------- QR ---------- */
export function QRCode({ value, size = 200, label = 'Mã QR vé' }) {
  const qr = qrcode(0, 'M'); qr.addData(value); qr.make();
  const n = qr.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
  return <svg viewBox={`0 0 ${n + 4} ${n + 4}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges"><path d={d} fill="currentColor" /></svg>;
}

/* ---------- Thẻ vé ---------- */
export function TicketCard({ variant = 'digital', cinema, cluster, movie, rating, format, room, seats = [], date, time, total, code, qrValue, page, pages, onSave, onPrev, onNext, address, printedAt, className }) {
  const seatText = seats.join(', ');
  if (variant === 'print') return (
    <div className={cx('cb-ticket', 'cb-ticket--print', className)} aria-label={`Vé in ${code}`}>
      <div className="cb-print__center"><div className="cb-print__brand">{cinema}</div><div className="cb-print__sub">{cluster}{address && <><br />{address}</>}</div></div>
      <hr className="cb-print__rule" />
      <p className="cb-print__movie">{movie}{rating && <span className="cb-print__rating">{rating}</span>}</p>
      <div className="cb-print__sub">{format}</div>
      <hr className="cb-print__rule" />
      <div className="cb-print__row"><span>{room}</span><span>{date} · {time}</span></div>
      <div className="cb-print__seat">{seatText}</div>
      <div className="cb-print__row"><span>Giá vé</span><span className="cb-num">{formatVND(total)}</span></div>
      <hr className="cb-print__rule" />
      <div className="cb-ticket__qr"><QRCode value={qrValue || code} size={180} /><span className="cb-ticket__code">{code}</span></div>
      <div className="cb-print__center cb-print__sub">{printedAt && <>In lúc {printedAt} · </>}Vui lòng giữ vé đến hết suất chiếu</div>
    </div>
  );
  return (
    <article className={cx('cb-ticket', className)} aria-label={`Vé ${movie}, ${seatText}`}>
      <div className="cb-ticket__head">
        <span className="cb-ticket__meta">{cinema}{cluster && ` · ${cluster}`}</span>
        <h3 className="cb-ticket__title">{movie}{rating && <AgeRating rating={rating} />}</h3>
        {format && <span className="cb-ticket__meta">{format}</span>}
      </div>
      <div className="cb-ticket__qr"><QRCode value={qrValue || code} size={220} label={`Mã QR vé ${code}. Đưa mã này cho nhân viên soát vé.`} /><span className="cb-ticket__code">{code}</span></div>
      <div className="cb-ticket__perf" aria-hidden="true"><span className="cb-ticket__notch cb-ticket__notch--l" /><span className="cb-ticket__notch cb-ticket__notch--r" /></div>
      <dl className="cb-ticket__grid">
        <div className="cb-ticket__seats"><dt>Ghế</dt><dd>{seatText}</dd></div>
        <div><dt>Ngày</dt><dd>{date}</dd></div>
        <div><dt>Giờ</dt><dd>{time}</dd></div>
        <div><dt>Phòng</dt><dd>{room}</dd></div>
        <div><dt>Tổng tiền</dt><dd>{formatVND(total)}</dd></div>
      </dl>
      {pages > 1 && <div className="cb-ticket__dots" aria-label={`Vé ${page} trên ${pages}`}>{Array.from({ length: pages }, (_, i) => <span key={i} aria-current={i + 1 === page} />)}</div>}
      <div className="cb-ticket__foot">
        <span className="cb-ticket__meta">Mã đơn <b className="cb-mono">{code}</b></span>
        <Button variant="secondary" size="sm" icon="download" onClick={onSave}>Lưu vé</Button>
      </div>
    </article>
  );
}
