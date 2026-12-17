import { cx, useState, useMemo, useRef, useEffect, formatVND } from './util.js';
import { Icon } from './Icon.jsx';
import { Skeleton } from './states.jsx';

/* ---------- Nhãn trạng thái ---------- */
export const STATUSES = {
  pending_payment: ['warning', 'clock', 'Chờ thanh toán'],
  paid: ['success', 'circle-check', 'Đã thanh toán'],
  expired: ['neutral', 'hourglass', 'Hết hạn'],
  cancelled: ['neutral', 'circle-x', 'Đã hủy'],
  refunded: ['info', 'rotate-ccw', 'Đã hoàn tiền'],
  paid_no_seat: ['danger', 'triangle-alert', 'Không giữ được ghế (đã hoàn)'],
  draft: ['info', 'pencil', 'Nháp'],
  on_sale: ['success', 'ticket', 'Đang bán'],
  closed: ['neutral', 'lock', 'Đã đóng'],
  show_cancelled: ['danger', 'ban', 'Đã hủy'],
  checked_in: ['success', 'check', 'Đã soát'],
  not_checked: ['neutral', 'scan-line', 'Chưa soát'],
  active: ['success', 'circle-check', 'Đang hoạt động'],
  locked: ['danger', 'lock', 'Đã khóa'],
  online: ['brand', 'globe', 'Online'],
  counter: ['neutral', 'store', 'Tại quầy'],
};
export function StatusBadge({ status, tone, icon, children, size = 'md', className }) {
  const p = STATUSES[status] || [];
  const t = tone || p[0] || 'neutral', ic = icon === undefined ? p[1] : icon, text = children || p[2] || status;
  return <span className={cx('cb-badge', t !== 'neutral' && 'cb-badge--' + t, size === 'lg' && 'cb-badge--lg', className)}>{ic && <Icon name={ic} size={14} strokeWidth={2.25} />}{text}</span>;
}

/* ---------- Bảng dữ liệu ---------- */
function pagesOf(page, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const s = new Set([1, count, page, page - 1, page + 1]); const arr = [...s].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b);
  const out = []; arr.forEach((p, i) => { if (i && p - arr[i - 1] > 1) out.push('…' + p); out.push(p); }); return out;
}
export function Pagination({ page, pageSize, total, onPageChange }) {
  const count = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(total, page * pageSize);
  return (
    <div className="cb-table-foot">
      <span className="cb-num">{from}–{to} trên {total.toLocaleString('vi-VN')}</span>
      <nav className="cb-pager" aria-label="Phân trang">
        <button type="button" className="cb-pager__btn" aria-label="Trang trước" disabled={page <= 1} onClick={() => onPageChange && onPageChange(page - 1)}><Icon name="chevron-left" size={18} /></button>
        {pagesOf(page, count).map((p) => typeof p === 'string' ? <span key={p} className="cb-pager__btn" aria-hidden="true">…</span> :
          <button type="button" key={p} className="cb-pager__btn" aria-current={p === page ? 'page' : undefined} onClick={() => onPageChange && onPageChange(p)}>{p}</button>)}
        <button type="button" className="cb-pager__btn" aria-label="Trang sau" disabled={page >= count} onClick={() => onPageChange && onPageChange(page + 1)}><Icon name="chevron-right" size={18} /></button>
      </nav>
    </div>
  );
}
export function FilterChip({ label, value, pressed, onClick }) {
  return <button type="button" className="cb-chip" aria-pressed={!!pressed} onClick={onClick}>{label && <span className="cb-chip__k">{label}{value ? ':' : ''}</span>}{value}<Icon name="chevron-down" size={16} /></button>;
}
export function DataTable({ columns, rows = [], rowKey = 'id', toolbar, loading, empty, page, pageSize = 10, total, onPageChange, onRowClick, selectedId, caption, className }) {
  return (
    <div className={cx('cb-table-wrap', className)}>
      {toolbar && <div className="cb-table-toolbar">{toolbar}</div>}
      <div className="cb-table-scroll">
        <table className="cb-table">
          {caption && <caption className="cb-sr">{caption}</caption>}
          <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={cx(c.align === 'right' && 'is-num')} style={c.width ? { width: c.width } : undefined}>{c.header}</th>)}</tr></thead>
          <tbody>
            {loading ? Array.from({ length: 5 }, (_, i) => <tr key={i}>{columns.map((c) => <td key={c.key}><Skeleton width={c.align === 'right' ? '60%' : '80%'} /></td>)}</tr>) :
              rows.map((r) => (
                <tr key={r[rowKey]} className={onRowClick ? 'is-clickable' : undefined} tabIndex={onRowClick ? 0 : undefined} aria-selected={selectedId != null ? selectedId === r[rowKey] : undefined}
                  onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRowClick(r)) : undefined}>
                  {columns.map((c) => <td key={c.key} className={cx(c.align === 'right' && 'is-num', c.mono && 'is-mono', c.muted && 'cb-table__muted')}>{c.render ? c.render(r) : r[c.key]}</td>)}
                </tr>))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (empty || null)}
      </div>
      {total != null && rows.length > 0 && <Pagination page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />}
    </div>
  );
}

/* ---------- Thẻ số liệu ---------- */
export function StatCard({ label, icon, value, delta, hint, parts, className }) {
  return (
    <div className={cx('cb-stat', className)}>
      <span className="cb-stat__label">{icon && <Icon name={icon} size={16} />}{label}</span>
      <span className="cb-stat__value">{value}</span>
      {(delta || hint) && <span className="cb-stat__row">
        {delta && <span className={cx('cb-stat__delta', 'cb-stat__delta--' + (delta.direction || 'up'))}><Icon name={delta.direction === 'down' ? 'trending-down' : 'trending-up'} size={16} strokeWidth={2.25} />{delta.value}</span>}
        {hint && <span>{hint}</span>}</span>}
      {parts && <span className="cb-stat__row">{parts.map((p) => <span className="cb-stat__part" key={p.label}>{p.series && <span className={'cb-key cb-key--' + p.series} aria-hidden="true" />}{p.label} <b>{p.value}</b></span>)}</span>}
    </div>
  );
}

/* ---------- Biểu đồ cột đơn giản ---------- */
export function formatCompactVND(n) {
  const f = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (n >= 1e9) return f(n / 1e9) + ' tỷ'; if (n >= 1e6) return f(n / 1e6) + ' tr'; if (n >= 1e3) return f(n / 1e3) + ' N'; return String(n);
}
const SERIES = { online: 'Online', counter: 'Tại quầy' };
export function BarChart({ data = [], series = ['online', 'counter'], title, height = 220, format = formatCompactVND, formatFull = formatVND, className }) {
  const [tip, setTip] = useState(null);
  const W = 640, padL = 48, padB = 28, padT = 8, H = height;
  const totals = data.map((d) => series.reduce((s, k) => s + (d[k] || 0), 0));
  const rawMax = Math.max(1, ...totals); const mag = Math.pow(10, Math.floor(Math.log10(rawMax))); const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => rawMax / s <= 4) || mag * 10;
  const max = Math.ceil(rawMax / step) * step; const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const cw = (W - padL) / data.length, bw = Math.min(40, cw * 0.56), y = (v) => padT + (H - padT - padB) * (1 - v / max);
  return (
    <figure className={cx('cb-chart', className)} style={{ margin: 0 }}>
      {(title || series.length > 1) && <figcaption className="cb-chart__head">{title && <h3 className="cb-chart__title">{title}</h3>}
        {series.length > 1 && <span className="cb-chart__legend">{series.map((k) => <span key={k}><span className={'cb-key cb-key--' + k} />{SERIES[k] || k}</span>)}</span>}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={(title ? title + ': ' : '') + data.map((d, i) => `${d.label} ${formatFull(totals[i])}`).join(', ')}>
        {ticks.map((t) => <g key={t}><line className="cb-chart__grid" x1={padL} x2={W} y1={y(t)} y2={y(t)} /><text className="cb-chart__tick" x={padL - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text></g>)}
        {data.map((d, i) => { const x = padL + i * cw + (cw - bw) / 2; let acc = 0;
          return (
            <g key={d.label} className="cb-chart__col" tabIndex={0} onMouseEnter={() => setTip(i)} onMouseLeave={() => setTip(null)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}
              aria-label={`${d.label}: ${series.map((k) => `${SERIES[k] || k} ${formatFull(d[k] || 0)}`).join(', ')}`}>
              <rect className="cb-chart__hit" x={padL + i * cw + 2} y={padT} width={cw - 4} height={H - padT - padB} rx="6" />
              {series.map((k, si) => { const v = d[k] || 0; const y0 = y(acc), y1 = y(acc + v); acc += v; const gap = si > 0 ? 2 : 0;
                return v > 0 ? <rect key={k} className={'cb-chart__bar--' + k} x={x} y={y1} width={bw} height={Math.max(0, y0 - y1 - gap)} rx={si === series.length - 1 ? 4 : 0} /> : null; })}
              <text className="cb-chart__xlabel" x={x + bw / 2} y={H - 8} textAnchor="middle">{d.label}</text>
            </g>); })}
      </svg>
      {tip != null && <div className="cb-chart__tip" style={{ left: `${((padL + tip * cw + cw / 2) / W) * 100}%`, top: y(totals[tip]) - 8 }}>
        <b>{data[tip].label}</b> · {formatFull(totals[tip])}{series.length > 1 && <><br />{series.map((k) => `${SERIES[k] || k} ${formatFull(data[tip][k] || 0)}`).join(' · ')}</>}</div>}
    </figure>
  );
}

/* ---------- Thanh lấp đầy suất chiếu ---------- */
export function OccupancyBar({ sold = 0, held = 0, capacity = 1, size = 'md', showText = true, className }) {
  const p = (n) => `${Math.min(100, (n / capacity) * 100)}%`; const pct = Math.round((sold / capacity) * 100);
  return (
    <div className={cx('cb-occ', size === 'lg' && 'cb-occ--lg', className)}>
      <div className="cb-occ__bar" role="img" aria-label={`Đã bán ${sold}, đang giữ ${held}, còn trống ${capacity - sold - held} trên ${capacity} ghế`}>
        <span className="cb-occ__sold" style={{ width: p(sold) }} /><span className="cb-occ__held" style={{ width: p(held) }} />
      </div>
      {showText && <div className="cb-occ__text"><span><b>{pct}%</b> · {sold}/{capacity}</span>{held > 0 && <span>{held} đang giữ</span>}</div>}
    </div>
  );
}

/* ---------- Dòng thời gian lịch chiếu ---------- */
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const fromMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function findConflicts(showtimes, cleanup = 15) {
  const out = {}; const overlaps = []; const byRoom = {};
  showtimes.filter((s) => s.status !== 'cancelled').forEach((s) => (byRoom[s.roomId] = byRoom[s.roomId] || []).push(s));
  Object.values(byRoom).forEach((list) => { list.sort((a, b) => toMin(a.start) - toMin(b.start));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; const aEnd = toMin(a.start) + a.duration + cleanup;
      if (toMin(b.start) < aEnd) { out[a.id] = out[b.id] = true; overlaps.push({ roomId: a.roomId, from: toMin(b.start), to: Math.min(aEnd, toMin(b.start) + b.duration + cleanup) }); } } });
  return { ids: out, overlaps };
}
export function ScheduleTimeline({ rooms = [], showtimes = [], startHour = 8, endHour = 24, cleanup = 15, hourWidth = 96, now, selected = [], onSelect, onCreate, className }) {
  const hours = endHour - startHour; const x = (min) => ((min - startHour * 60) / 60) * hourWidth;
  const { ids: conflict, overlaps } = useMemo(() => findConflicts(showtimes, cleanup), [showtimes, cleanup]);
  const sel = new Set(selected);
  const scRef = useRef(null);
  useEffect(() => { if (now && scRef.current) scRef.current.scrollLeft = Math.max(0, x(toMin(now)) - 2 * hourWidth); }, []);
  const laneClick = (e, roomId) => { if (e.target !== e.currentTarget || !onCreate) return; const r = e.currentTarget.getBoundingClientRect();
    const min = Math.round(((e.clientX - r.left) / hourWidth) * 60 / 5) * 5 + startHour * 60; onCreate(roomId, fromMin(min)); };
  return (
    <div className={cx('cb-tl', className)} style={{ '--hour': hourWidth + 'px', '--hours': hours }}>
      <div className="cb-tl__scroll" ref={scRef}>
        <div className="cb-tl__grid" role="grid" aria-label="Lịch chiếu theo phòng">
          <div className="cb-tl__corner">Phòng</div>
          <div className="cb-tl__hours" aria-hidden="true">{Array.from({ length: hours }, (_, i) => <span key={i} className="cb-tl__hour" style={{ left: i * hourWidth }}>{String(startHour + i).padStart(2, '0')}:00</span>)}</div>
          {rooms.map((room) => (
            <div key={room.id} role="row" style={{ display: 'contents' }}>
              <div className="cb-tl__room" role="rowheader"><b>{room.name}</b>{room.sub && <span>{room.sub}</span>}</div>
              <div className="cb-tl__lane" role="gridcell" onClick={(e) => laneClick(e, room.id)} title="Bấm vào chỗ trống để tạo suất">
                {overlaps.filter((o) => o.roomId === room.id).map((o, i) => <span key={i} className="cb-tl__overlap" style={{ left: x(o.from), width: x(o.to) - x(o.from) }} aria-hidden="true" />)}
                {showtimes.filter((s) => s.roomId === room.id).map((s) => { const st = toMin(s.start); const w = (s.duration / 60) * hourWidth, cw = (cleanup / 60) * hourWidth; const bad = conflict[s.id];
                  const end = fromMin(st + s.duration); const statusText = { draft: 'Nháp', on_sale: 'Đang bán', closed: 'Đã đóng', cancelled: 'Đã hủy' }[s.status] || '';
                  return (
                    <button type="button" key={s.id} className={cx('cb-tl__show', 'cb-tl__show--' + (s.status || 'on_sale'), bad && 'cb-tl__show--conflict', sel.has(s.id) && 'cb-tl__show--selected')}
                      style={{ left: x(st), '--mc': `var(--movie-${s.movieIndex || 1})` }} aria-pressed={sel.has(s.id)}
                      aria-label={`${s.title}, ${s.start} đến ${end}, ${statusText}${bad ? ', trùng giờ' : ''}`} onClick={(e) => onSelect && onSelect(s, e.shiftKey || e.metaKey || e.ctrlKey)}>
                      <span className="cb-tl__main" style={{ width: w }}>
                        <span className="cb-tl__title">{bad ? <Icon name="triangle-alert" size={13} strokeWidth={2.5} className="cb-tl__flag" /> : s.status === 'draft' ? <Icon name="pencil" size={12} strokeWidth={2.25} /> : s.status === 'closed' ? <Icon name="lock" size={12} strokeWidth={2.25} /> : null}{s.title}</span>
                        <span className="cb-tl__time">{s.start}–{end}{s.format ? ' · ' + s.format : ''}{bad ? ' · Trùng giờ' : s.status === 'draft' ? ' · Nháp' : ''}</span>
                      </span>
                      <span className="cb-tl__clean" style={{ width: cw }} title={`Dọn phòng ${cleanup} phút`} />
                    </button>); })}
                {now && toMin(now) >= startHour * 60 && toMin(now) <= endHour * 60 && <span className="cb-tl__now" style={{ left: x(toMin(now)) }} aria-hidden="true">{room === rooms[0] && <span>{now}</span>}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
