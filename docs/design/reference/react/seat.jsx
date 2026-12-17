import { cx, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, formatVND, speakVND, rng } from './util.js';
import { Icon } from './Icon.jsx';
import { LiveIndicator } from './booking.jsx';

export const SEAT_TYPES = { standard: 'Thường', vip: 'VIP', couple: 'Đôi' };
const STATE_TEXT = { available: 'còn trống', mine: 'bạn đang chọn', held: 'người khác đang giữ', sold: 'đã bán', blocked: 'không bán' };
const HELD_TEXT = { online: 'khách online đang giữ', counter: 'quầy khác đang giữ' };

export function seatAriaLabel(seat, price, mode) {
  const st = seat.status === 'held' && mode === 'cashier' && seat.heldBy ? HELD_TEXT[seat.heldBy] : STATE_TEXT[seat.status || 'available'];
  return `Ghế ${seat.id}, ${SEAT_TYPES[seat.type || 'standard']}${price ? ', ' + speakVND(price) : ''}, ${st}`;
}

/* ---------- Ghế ---------- */
export function Seat({ seat, price, size = 'md', mode = 'customer', tabIndex, flash, shake, selected, onClick, onKeyDown, onFocus, seatRef, style, className, label }) {
  const { type = 'standard', status = 'available', heldBy, number } = seat;
  const isz = size === 'lg' ? 16 : size === 'sm' ? 11 : 14;
  const off = status !== 'available' && status !== 'mine' && mode !== 'editor';
  let content = null;
  if (mode === 'editor') content = status === 'blocked' ? <Icon name="x" size={isz - 2} strokeWidth={2.5} /> : <span className="cb-seat__num">{number}</span>;
  else if (status === 'available') content = <span className="cb-seat__num">{number}</span>;
  else if (status === 'mine') content = size === 'lg'
    ? <><span className="cb-seat__num">{number}</span><Icon name="check" size={10} strokeWidth={3.5} className="cb-seat__corner" /></>
    : <Icon name="check" size={size === 'sm' ? 12 : 16} strokeWidth={3} />;
  else if (status === 'held') content = <Icon name={mode === 'cashier' ? (heldBy === 'counter' ? 'store' : 'globe') : 'clock'} size={isz} strokeWidth={2.25} />;
  else if (status === 'blocked') content = <Icon name="x" size={isz - 2} strokeWidth={2.5} />;
  const showVip = type === 'vip' && (status === 'available' || mode === 'editor');
  return (
    <button type="button" ref={seatRef} style={style} tabIndex={tabIndex} data-seat={seat.id}
      className={cx('cb-seat', 'cb-seat--' + size, type !== 'standard' && 'cb-seat--' + type, mode === 'editor' ? cx('cb-seat--editor', status === 'blocked' && 'cb-seat--blocked') : 'cb-seat--' + status,
        flash && 'cb-seat--flash', shake && 'cb-seat--shake', selected && 'cb-seat--sel', className)}
      aria-label={label || seatAriaLabel(seat, price, mode)} aria-pressed={mode !== 'editor' ? status === 'mine' : undefined} aria-disabled={off || undefined}
      onClick={onClick} onKeyDown={onKeyDown} onFocus={onFocus}>
      {showVip && <Icon name="star" size={size === 'lg' ? 11 : 9} strokeWidth={2.5} className="cb-seat__vip" />}
      {content}
    </button>
  );
}

/* ---------- Chú thích ghế ---------- */
export function SeatLegend({ prices, types = ['standard', 'vip', 'couple'], states = ['available', 'mine', 'held', 'sold', 'blocked'], mode = 'customer', stack, className }) {
  const demo = (type, status, heldBy) => ({ id: 'x', number: '', type, status, heldBy });
  const stateItems = [];
  for (const s of states) {
    if (s === 'held' && mode === 'cashier') { stateItems.push(['held', 'Khách online giữ', 'online'], ['held', 'Quầy khác giữ', 'counter']); continue; }
    stateItems.push([s, { available: 'Trống', mine: 'Đang chọn', held: 'Người khác đang giữ', sold: 'Đã bán', blocked: 'Không bán' }[s]]);
  }
  return (
    <div className={cx('cb-legend', stack && 'cb-legend--stack', className)} aria-label="Chú thích ghế">
      <div className="cb-legend__group">
        {types.map((t) => (
          <span className="cb-legend__item" key={t}>
            <Seat seat={demo(t, 'available')} label={SEAT_TYPES[t]} tabIndex={-1} style={t === 'couple' ? { '--seat-gap': '2px' } : undefined} />
            <span>{SEAT_TYPES[t]}{prices && prices[t] != null && <> · <span className="cb-legend__price">{formatVND(prices[t])}</span></>}</span>
          </span>
        ))}
      </div>
      <div className="cb-legend__group">
        {stateItems.map(([s, text, by]) => (
          <span className="cb-legend__item" key={s + (by || '')}>
            <Seat seat={demo('standard', s, by)} mode={mode} label={text} tabIndex={-1} />
            <span>{text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Dữ liệu phòng ---------- */
const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/**
 * Dựng phòng chiếu: số hàng × số ghế mỗi hàng, lối đi sau ghế thứ n, khối VIP, hàng ghế đôi.
 * Trả về { name, cols, rows: [{ label, cells: [{ id, row, number, type, col, span }] }] }.
 */
export function makeRoom({ name = 'Phòng', rows = 8, seatsPerRow = 12, aisleAfter = [], vip, coupleRows = [], numbering = 'ltr' }) {
  const cols = seatsPerRow + aisleAfter.length;
  const colOf = (n) => n - 1 + aisleAfter.filter((a) => n > a).length;
  const blocks = []; let start = 1;
  for (const a of [...aisleAfter, seatsPerRow]) { blocks.push([start, a]); start = a + 1; }
  const out = [];
  for (let r = 0; r < rows; r++) {
    const label = ROW_LABELS[r]; const cells = [];
    if (coupleRows.includes(label)) {
      let num = 1;
      for (const [a, b] of blocks) for (let n = a; n + 1 <= b; n += 2) cells.push({ id: label + num, row: label, number: num++, type: 'couple', col: colOf(n), span: 2 });
    } else {
      for (let n = 1; n <= seatsPerRow; n++) {
        const isVip = vip && vip.rows.includes(label) && n >= vip.from && n <= vip.to;
        cells.push({ id: label + n, row: label, number: n, type: isVip ? 'vip' : 'standard', col: colOf(n), span: 1 });
      }
    }
    if (numbering === 'rtl') { const nums = cells.map((c) => c.number).reverse(); cells.forEach((c, i) => { c.number = nums[i]; c.id = label + c.number; }); }
    out.push({ label, cells });
  }
  return { name, cols, rows: out };
}
export const PRICES = { standard: 75000, vip: 95000, couple: 180000 };
export const ROOMS = {
  p1: () => makeRoom({ name: 'Phòng 1', rows: 8, seatsPerRow: 12, coupleRows: ['H'] }),
  p3: () => makeRoom({ name: 'Phòng 3', rows: 12, seatsPerRow: 18, aisleAfter: [4, 14], vip: { rows: ['E', 'F', 'G', 'H'], from: 5, to: 14 }, coupleRows: ['L'] }),
  p5: () => makeRoom({ name: 'Phòng 5', rows: 16, seatsPerRow: 24, aisleAfter: [6, 18], vip: { rows: ['G', 'H', 'I', 'J'], from: 7, to: 18 }, coupleRows: ['P'] }),
};
/** Tình huống mẫu §12: ~55% đã bán, 6 ghế người khác giữ, 2 ghế hỏng, khách đang chọn F7, F8. */
export function sampleState(room, { soldRatio = 0.55, held = 6, blocked = 2, mine = ['F7', 'F8'], seed = 7 } = {}) {
  const r = rng(seed); const all = room.rows.flatMap((x) => x.cells); const st = {};
  mine.forEach((id) => (st[id] = { status: 'mine' }));
  const free = () => all.filter((c) => !st[c.id]);
  // ghế hỏng ở mép
  free().filter((c) => c.number === 1 || c.number === 18).slice(0, 40).sort(() => r() - 0.5).slice(0, blocked).forEach((c) => (st[c.id] = { status: 'blocked' }));
  // đã bán: ưu tiên hàng giữa
  const mid = room.rows.length / 2;
  free().forEach((c) => { const ri = ROW_LABELS.indexOf(c.row); const w = 1 - Math.abs(ri - mid) / room.rows.length * 0.9; if (r() < soldRatio * w * 1.25) st[c.id] = { status: 'sold' }; });
  free().sort(() => r() - 0.5).slice(0, held).forEach((c, i) => (st[c.id] = { status: 'held', heldBy: i % 3 === 2 ? 'counter' : 'online' }));
  return st;
}

/* ---------- Sơ đồ ghế ---------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function SeatMap({
  room, state = {}, prices = PRICES, mode = 'customer', maxSeats = 8, connection = 'live', showLive = true, legend = true,
  height, maxHeight = 560, minHeight = 320, onToggle, onSelectMany, onLimit, onBlocked, onPaint, selection, shake, announcement, label, className,
}) {
  const vpRef = useRef(null), cvRef = useRef(null), seatEls = useRef({}), cellEls = useRef({});
  const [vw, setVw] = useState(0);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ k: 1, x: 0, y: 0, fit: true });
  const [focusId, setFocusId] = useState(null);
  const [flash, setFlash] = useState({});
  const [shakeId, setShakeId] = useState(null);
  const [band, setBand] = useState(null);
  const [say, setSay] = useState('');
  const pos = useRef({});

  const size = mode === 'cashier' ? 'lg' : 'md';
  const seats = useMemo(() => room.rows.map((r) => r.cells.map((c) => ({ ...c, ...(typeof state[c.id] === 'string' ? { status: state[c.id] } : state[c.id] || {}) }))), [room, state]);
  const flat = useMemo(() => seats.flat(), [seats]);
  const byId = useMemo(() => Object.fromEntries(flat.map((s) => [s.id, s])), [flat]);
  const mineCount = flat.filter((s) => s.status === 'mine').length;

  // --- hiệu ứng realtime: ghế đổi trạng thái do người khác thì nhấp sáng ~300ms
  const prev = useRef(null);
  useEffect(() => {
    const p = prev.current; const changed = {};
    if (p) for (const s of flat) { const o = p[s.id]; if (o && o !== s.status && o !== 'mine' && s.status !== 'mine') changed[s.id] = true; }
    prev.current = Object.fromEntries(flat.map((s) => [s.id, s.status]));
    if (Object.keys(changed).length) { setFlash(changed); const t = setTimeout(() => setFlash({}), 320); return () => clearTimeout(t); }
  }, [flat]);
  useEffect(() => { if (!shake) return; setShakeId(shake.id); const t = setTimeout(() => setShakeId(null), 380); return () => clearTimeout(t); }, [shake && shake.key]);
  useEffect(() => { if (announcement) setSay(announcement); }, [announcement]);

  // --- đo kích thước, vừa khung
  useLayoutEffect(() => {
    const vp = vpRef.current; if (!vp) return;
    const measure = () => {
      const cv = cvRef.current; setVw(vp.clientWidth); setNat({ w: cv.offsetWidth, h: cv.offsetHeight });
      const P = {}; for (const [id, el] of Object.entries(seatEls.current)) if (el) P[id] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      for (const [id, el] of Object.entries(cellEls.current)) if (el) P['cell:' + id] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      pos.current = P;
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(vp); return () => ro.disconnect();
  }, [room, mode]);
  const availH = height || maxHeight;
  // chừa lề 2 bên cho cụm nút phóng (48px) để nút không đè lên ghế
  const fit0 = nat.w && vw ? Math.min(1, vw / nat.w, availH / nat.h) : 1;
  const fitK = mode !== 'editor' && fit0 < 0.999 && vw > 240 ? Math.min(1, (vw - 96) / nat.w, availH / nat.h) : fit0;
  const vh = height || Math.min(maxHeight, Math.max(minHeight, Math.ceil(nat.h * fitK) || 300));
  const maxK = Math.max(fitK * 3, 1.5);
  const clampView = useCallback((k, x, y) => {
    const cw = nat.w * k, ch = nat.h * k;
    x = cw <= vw ? (vw - cw) / 2 : clamp(x, vw - cw, 0);
    y = ch <= vh ? (vh - ch) / 2 : clamp(y, vh - ch, 0);
    return { k, x, y };
  }, [nat, vw, vh]);
  useLayoutEffect(() => { if (view.fit && nat.w) setView({ ...clampView(fitK, 0, 0), fit: true }); }, [fitK, nat.w, nat.h, vh]);
  const zoomTo = (k, px = vw / 2, py = vh / 2) => setView((v) => { k = clamp(k, fitK, maxK); const nx = px - (px - v.x) * (k / v.k), ny = py - (py - v.y) * (k / v.k); return { ...clampView(k, nx, ny), fit: Math.abs(k - fitK) < 1e-3 }; });
  const zoomed = view.k > fitK + 1e-3;

  // --- bấm ghế
  const live = connection === 'live';
  const tell = (m) => { setSay(''); setTimeout(() => setSay(m), 30); };
  const handleSeat = (s) => {
    if (mode === 'editor') { onPaint && onPaint([{ row: s.row, col: s.col, seatId: s.id }]); return; }
    if (s.status === 'mine') { onToggle && onToggle(s, false); return; }
    if (s.status !== 'available') { onBlocked && onBlocked(s, s.status); tell(`Ghế ${s.id} ${seatAriaLabel(s, 0, mode).split(', ').pop()}`); return; }
    if (!live) { onBlocked && onBlocked(s, 'offline'); tell('Đang kết nối lại, tạm thời chưa chọn được ghế mới'); return; }
    if (mineCount >= maxSeats) { onLimit && onLimit(s); tell(`Bạn chỉ chọn được tối đa ${maxSeats} ghế mỗi lượt`); return; }
    onToggle && onToggle(s, true);
  };

  // --- bàn phím: mũi tên di chuyển, Enter/Space chọn
  const firstFocus = useMemo(() => (flat.find((s) => s.status === 'mine') || flat.find((s) => s.status === 'available') || flat[0] || {}).id, [room]);
  const curFocus = focusId && byId[focusId] ? focusId : firstFocus;
  const ensureVisible = (id) => {
    const p = pos.current[id]; if (!p || !zoomed) return;
    setView((v) => { let { x, y } = v; const sx = p.x * v.k + x, sy = p.y * v.k + y, sw = p.w * v.k, sh = p.h * v.k;
      if (sx < 8) x += 8 - sx; if (sx + sw > vw - 8) x -= sx + sw - (vw - 8); if (sy < 8) y += 8 - sy; if (sy + sh > vh - 8) y -= sy + sh - (vh - 8);
      return { ...clampView(v.k, x, y), fit: false }; });
  };
  const move = (s, key) => {
    const ri = room.rows.findIndex((r) => r.label === s.row); const row = seats[ri]; const i = row.findIndex((c) => c.id === s.id);
    let t = null; const center = s.col + s.span / 2;
    if (key === 'ArrowLeft') t = row[i - 1]; else if (key === 'ArrowRight') t = row[i + 1];
    else if (key === 'Home') t = row[0]; else if (key === 'End') t = row[row.length - 1];
    else { const d = key === 'ArrowUp' ? -1 : 1; const tr = seats[ri + d];
      if (tr && tr.length) t = tr.reduce((b, c) => (Math.abs(c.col + c.span / 2 - center) < Math.abs(b.col + b.span / 2 - center) ? c : b)); }
    if (t) { setFocusId(t.id); seatEls.current[t.id]?.focus(); ensureVisible(t.id); }
  };
  const onSeatKey = (e, s) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) { e.preventDefault(); move(s, e.key); } };

  // --- con trỏ: kéo để di chuyển (khách, khi phóng), chụm 2 ngón để phóng, kéo vùng (thu ngân, trình vẽ)
  const ptrs = useRef(new Map()); const g = useRef(null); const dragged = useRef(false);
  const local = (e) => { const r = vpRef.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onPointerDown = (e) => {
    if (e.target.closest('.cb-seatmap__controls')) return;
    ptrs.current.set(e.pointerId, local(e)); dragged.current = false;
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; g.current = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), k0: view.k, x0: view.x, y0: view.y, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; }
    else g.current = { type: mode === 'customer' ? 'pan' : 'band', start: local(e), x0: view.x, y0: view.y };
  };
  const onPointerMove = (e) => {
    if (!ptrs.current.has(e.pointerId)) return; const p = local(e); ptrs.current.set(e.pointerId, p); const G = g.current; if (!G) return;
    if (G.type === 'pinch' && ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()]; const k = clamp(G.k0 * Math.hypot(a.x - b.x, a.y - b.y) / G.d0, fitK, maxK);
      dragged.current = true; setView({ ...clampView(k, G.m.x - (G.m.x - G.x0) * (k / G.k0), G.m.y - (G.m.y - G.y0) * (k / G.k0)), fit: false }); return;
    }
    const dx = p.x - G.start.x, dy = p.y - G.start.y; if (!dragged.current && Math.hypot(dx, dy) < 6) return;
    if (!dragged.current) { dragged.current = true; try { vpRef.current.setPointerCapture(e.pointerId); } catch (_) {} }
    if (G.type === 'pan') { if (zoomed) setView({ ...clampView(view.k, G.x0 + dx, G.y0 + dy), fit: false }); }
    else if (G.type === 'band') setBand({ x: Math.min(G.start.x, p.x), y: Math.min(G.start.y, p.y), w: Math.abs(dx), h: Math.abs(dy) });
  };
  const onPointerUp = (e) => {
    ptrs.current.delete(e.pointerId);
    if (band) {
      const bx = (band.x - view.x) / view.k, by = (band.y - view.y) / view.k, bw = band.w / view.k, bh = band.h / view.k;
      const hit = Object.entries(pos.current).filter(([, q]) => q.x < bx + bw && q.x + q.w > bx && q.y < by + bh && q.y + q.h > by).map(([id]) => id);
      if (mode === 'editor') onPaint && onPaint(hit.map((id) => { if (id.startsWith('cell:')) { const [row, col] = id.slice(5).split(':'); return { row, col: +col }; } const s = byId[id]; return { row: s.row, col: s.col, seatId: s.id }; }));
      else {
        const pickable = hit.filter((id) => byId[id] && byId[id].status === 'available').map((id) => byId[id]);
        const room_ = Math.max(0, maxSeats - mineCount); if (pickable.length > room_) { onLimit && onLimit(); tell(`Bạn chỉ chọn được tối đa ${maxSeats} ghế mỗi lượt`); }
        if (live && pickable.length) onSelectMany && onSelectMany(pickable.slice(0, room_));
      }
      setBand(null);
    }
    if (ptrs.current.size === 0) g.current = null;
  };
  const onClickCapture = (e) => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); dragged.current = false; } };
  const onWheel = (e) => { if (!e.ctrlKey && !zoomed) return; e.preventDefault(); const p = local(e);
    if (e.ctrlKey) zoomTo(view.k * Math.exp(-e.deltaY * 0.01), p.x, p.y); else setView({ ...clampView(view.k, view.x - e.deltaX, view.y - e.deltaY), fit: false }); };
  useEffect(() => { const el = vpRef.current; if (!el) return; el.addEventListener('wheel', onWheel, { passive: false }); return () => el.removeEventListener('wheel', onWheel); });

  // --- dựng lưới
  const occupied = useMemo(() => { const o = {}; room.rows.forEach((r) => r.cells.forEach((c) => { for (let i = 0; i < c.span; i++) o[r.label + ':' + (c.col + i)] = true; })); return o; }, [room]);
  const gridStyle = { gridTemplateColumns: `22px repeat(${room.cols}, var(--s)) 22px`, rowGap: mode === 'cashier' ? '8px' : '6px' };
  const cells = [];
  seats.forEach((row, ri) => {
    const lb = room.rows[ri].label;
    cells.push(<span key={'l' + lb} className="cb-seatmap__rowlabel" aria-hidden="true" style={{ gridColumn: 1, gridRow: ri + 1 }}>{lb}</span>);
    if (mode === 'editor') for (let c = 0; c < room.cols; c++) if (!occupied[lb + ':' + c]) {
      const key = lb + ':' + c;
      cells.push(<button type="button" key={'e' + key} ref={(el) => (cellEls.current[key] = el)} className={cx('cb-cell-empty', selection && selection.has && selection.has('cell:' + key) && 'cb-cell-empty--sel')} style={{ gridColumn: c + 2, gridRow: ri + 1 }}
        aria-label={`Ô trống hàng ${lb}, cột ${c + 1}`} tabIndex={-1} onClick={() => onPaint && onPaint([{ row: lb, col: c }])} />);
    }
    row.forEach((s) => cells.push(
      <Seat key={s.id} seat={s} price={prices[s.type]} size={size} mode={mode} seatRef={(el) => (seatEls.current[s.id] = el)}
        style={{ gridColumn: `${s.col + 2} / span ${s.span}`, gridRow: ri + 1 }} tabIndex={s.id === curFocus ? 0 : -1}
        flash={flash[s.id]} shake={shakeId === s.id} selected={selection && selection.has && selection.has(s.id)}
        onClick={() => { setFocusId(s.id); handleSeat(s); }} onKeyDown={(e) => onSeatKey(e, s)} onFocus={() => setFocusId(s.id)} />));
    cells.push(<span key={'r' + lb} className="cb-seatmap__rowlabel" aria-hidden="true" style={{ gridColumn: room.cols + 2, gridRow: ri + 1 }}>{lb}</span>);
  });

  // --- bản đồ thu nhỏ
  const mmW = 112, mmS = nat.w ? mmW / nat.w : 0;
  const minimap = zoomed && nat.w ? (
    <div className="cb-seatmap__minimap" aria-hidden="true">
      <svg width={mmW} height={nat.h * mmS}>
        {flat.map((s) => { const p = pos.current[s.id]; return p ? <rect key={s.id} className={'cb-mm--' + (s.status || 'available')} x={p.x * mmS} y={p.y * mmS} width={Math.max(1, p.w * mmS - 0.5)} height={Math.max(1, p.h * mmS - 0.5)} /> : null; })}
        <rect className="cb-mm-view" x={(-view.x / view.k) * mmS} y={(-view.y / view.k) * mmS} width={(vw / view.k) * mmS} height={(vh / view.k) * mmS} />
      </svg>
    </div>) : null;

  return (
    <div className={cx('cb-seatmap', 'cb-seatmap--' + mode, !live && 'cb-seatmap--offline', className)} style={{ '--s': `var(--seat-${size})` }}>
      <div className="cb-seatmap__stage">
        {!live && <div className="cb-seatmap__banner"><LiveIndicator status={connection} variant="banner" /></div>}
        {showLive && live && mode !== 'editor' && <div className="cb-seatmap__live"><LiveIndicator status="live" /></div>}
        <div ref={vpRef} className={cx('cb-seatmap__viewport', mode === 'customer' && zoomed && 'cb-seatmap__viewport--pan')} style={{ height: vh }}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClickCapture={onClickCapture}>
          <div ref={cvRef} className="cb-seatmap__canvas" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
            <div className="cb-seatmap__screen" aria-hidden="true">
              <svg viewBox="0 0 400 22" preserveAspectRatio="none"><path className="cb-seatmap__screen-glow" d="M4 18 Q200 -6 396 18" /><path className="cb-seatmap__screen-line" d="M4 18 Q200 -6 396 18" /></svg>
              <span className="cb-seatmap__screen-label">MÀN HÌNH</span>
            </div>
            <div className="cb-seatmap__grid" role="group" aria-label={label || `Sơ đồ ghế ${room.name}. Dùng phím mũi tên để di chuyển, Enter để chọn.`} style={gridStyle}>{cells}</div>
          </div>
          {band && <div className="cb-seatmap__band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
        </div>
        {minimap}
        {mode !== 'editor' && fitK < 0.999 && (
          <div className="cb-seatmap__controls">
            <button type="button" className="cb-seatmap__ctl" aria-label="Phóng to" disabled={view.k >= maxK - 1e-3} onClick={() => zoomTo(view.k * 1.5)}><Icon name="plus" size={20} /></button>
            <button type="button" className="cb-seatmap__ctl" aria-label="Thu nhỏ" disabled={!zoomed} onClick={() => zoomTo(view.k / 1.5)}><Icon name="minus" size={20} /></button>
            <button type="button" className="cb-seatmap__ctl" aria-label="Vừa màn hình" disabled={!zoomed} onClick={() => setView({ ...clampView(fitK, 0, 0), fit: true })}><Icon name="shrink" size={18} /></button>
          </div>
        )}
      </div>
      {legend && mode !== 'editor' && <SeatLegend prices={prices} mode={mode} />}
      <div className="cb-sr" aria-live="polite">{say}</div>
    </div>
  );
}
