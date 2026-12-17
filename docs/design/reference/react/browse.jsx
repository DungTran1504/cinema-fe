import { cx, useState, useMemo, formatDayLabel, formatDuration, hashStr, rng } from './util.js';
import { Icon } from './Icon.jsx';
import { oklchToHex } from './color.js';

/* ---------- Chip ngày ---------- */
export function DateChip({ date, today, selected, disabled, onClick, className }) {
  const d = formatDayLabel(date, today);
  return (
    <button type="button" className={cx('cb-date', className)} aria-pressed={!!selected} disabled={disabled} onClick={onClick}
      aria-label={`${d.dow === 'Hôm nay' || d.dow === 'Ngày mai' ? d.dow + ', ' : ''}${d.full}`}>
      <span className="cb-date__dow">{d.dow}</span><span className="cb-date__day">{d.day}</span>
    </button>
  );
}
export function DateStrip({ dates, value, onChange, today, label = 'Chọn ngày' }) {
  return (
    <div className="cb-date-strip" role="group" aria-label={label}>
      {dates.map((d) => <DateChip key={d.toDateString()} date={d} today={today} selected={value && d.toDateString() === value.toDateString()} onClick={() => onChange && onChange(d)} />)}
    </div>
  );
}

/* ---------- Chip giờ chiếu ---------- */
export function availabilityOf({ status, seatsLeft, capacity }) {
  if (status) return status;
  if (seatsLeft == null) return 'available';
  if (seatsLeft <= 0) return 'soldout';
  if (seatsLeft <= 10 || (capacity && seatsLeft / capacity <= 0.15)) return 'low';
  return 'available';
}
export function ShowtimeChip({ time, seatsLeft, capacity, status, format, selected, size = 'md', href, onClick, className }) {
  const st = availabilityOf({ status, seatsLeft, capacity });
  const meta = st === 'soldout' ? 'Hết vé' : st === 'closed' ? 'Ngừng bán' : st === 'low' ? 'Sắp hết' : seatsLeft != null ? `còn ${seatsLeft} ghế` : format;
  const off = st === 'soldout' || st === 'closed';
  const cls = cx('cb-showtime', 'cb-showtime--' + st, size === 'sm' && 'cb-showtime--sm', className);
  const label = `Suất ${time}${format ? ', ' + format : ''}, ${st === 'low' ? `sắp hết, còn ${seatsLeft} ghế` : meta}`;
  const inner = <>
    <span className="cb-showtime__time">{time}</span>
    <span className="cb-showtime__meta">{st === 'low' && <Icon name="triangle-alert" size={13} strokeWidth={2.25} />}{meta}</span>
  </>;
  // Có href (đi thẳng tới Chọn ghế) và còn bán → thẻ <a>
  if (href && !off) return <a href={href} className={cls} aria-current={selected ? 'true' : undefined} onClick={onClick} aria-label={label}>{inner}</a>;
  return <button type="button" className={cls} disabled={off} aria-pressed={!!selected} onClick={onClick} aria-label={label}>{inner}</button>;
}

/* ---------- Phân loại tuổi ---------- */
export const RATINGS = {
  P: { short: 'Mọi lứa tuổi', text: 'Phim được phổ biến đến người xem ở mọi độ tuổi.' },
  K: { short: 'Dưới 13 tuổi, có người giám hộ', text: 'Phim được phổ biến đến người xem dưới 13 tuổi khi xem cùng cha, mẹ hoặc người giám hộ.' },
  T13: { short: 'Từ đủ 13 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 13 tuổi trở lên.' },
  T16: { short: 'Từ đủ 16 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 16 tuổi trở lên.' },
  T18: { short: 'Từ đủ 18 tuổi', text: 'Phim được phổ biến đến người xem từ đủ 18 tuổi trở lên.' },
};
let rid = 0;
export function AgeRating({ rating = 'P', size = 'md', showText, tooltip = true, className }) {
  const [open, setOpen] = useState(false);
  const id = useMemo(() => 'cb-rt' + ++rid, []);
  const info = RATINGS[rating] || RATINGS.P;
  const badge = (
    <span role={tooltip ? 'button' : undefined} tabIndex={tooltip ? 0 : undefined} aria-describedby={tooltip ? id : undefined} data-open={open || undefined}
      aria-label={`Phân loại ${rating}`} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      className={cx('cb-rating', 'cb-rating--' + rating.toLowerCase(), size === 'lg' && 'cb-rating--lg', !showText && className)}>
      {rating}
      {tooltip && <span role="tooltip" id={id} className="cb-tip"><strong>{rating} · {info.short}</strong>{info.text}</span>}
    </span>
  );
  return showText ? <span className={cx('cb-rating-desc', className)}>{badge}{info.short}</span> : badge;
}

/* ---------- Poster trừu tượng ---------- */
const c = (L, C, h) => oklchToHex(L, C, ((h % 360) + 360) % 360);
export function PosterArt({ seed = 'phim', hue = 220, variant }) {
  const r = rng(hashStr(seed)); const v = variant ?? (hashStr(seed) >>> 7) % 4;
  const bg = c(0.24, 0.05, hue), mid = c(0.46, 0.11, hue + 18), hi = c(0.78, 0.13, hue + 40), acc = c(0.88, 0.09, hue + 70), deep = c(0.16, 0.03, hue);
  const cx0 = 40 + r() * 120, cy0 = 70 + r() * 70, R0 = 38 + r() * 30;
  let art;
  if (v === 0) art = <g><circle cx={cx0} cy={cy0} r={R0} fill={hi} /><circle cx={cx0} cy={cy0} r={R0 + 22} fill="none" stroke={acc} strokeWidth="2" /><circle cx={cx0} cy={cy0} r={R0 + 44} fill="none" stroke={mid} strokeWidth="2" /><rect x="0" y="210" width="200" height="90" fill={deep} /><rect x="0" y="200" width="200" height="10" fill={mid} /></g>;
  else if (v === 1) art = <g><circle cx={cx0} cy="190" r={R0 + 10} fill={hi} />{[0, 1, 2, 3].map((i) => <rect key={i} x="0" y={200 + i * 26} width="200" height={14 - i * 2} fill={i % 2 ? acc : mid} />)}<rect x="0" y="292" width="200" height="8" fill={deep} /></g>;
  else if (v === 2) art = <g>{Array.from({ length: 12 }, (_, i) => { const x = (i % 3) * 66 + 4, y = Math.floor(i / 3) * 74 + 8; const f = [mid, hi, deep, acc][Math.floor(r() * 4)]; return <rect key={i} x={x} y={y} width="58" height="66" rx={r() > 0.6 ? 29 : 6} fill={f} />; })}</g>;
  else art = <g>{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M -20 ${120 + i * 36} Q 100 ${60 + i * 36 + r() * 40} 220 ${120 + i * 36}`} fill="none" stroke={i === 2 ? acc : i % 2 ? hi : mid} strokeWidth={i === 2 ? 10 : 6} />)}<circle cx={cx0} cy="60" r="22" fill={acc} /></g>;
  return <svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill={bg} />{art}</svg>;
}
export function Poster({ src, title = '', hue, art, rating, className }) {
  return (
    <div className={cx('cb-poster', className)} role="img" aria-label={`Poster ${title}`}>
      {src ? <img src={src} alt="" /> : <PosterArt seed={title} hue={hue ?? hashStr(title) % 360} variant={art} />}
      {rating && <span className="cb-poster__rating"><AgeRating rating={rating} tooltip={false} /></span>}
    </div>
  );
}

/* ---------- Logo rạp ---------- */
export function initials(name) {
  const words = name.replace(/^Rạp\s+/i, '').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
export function CinemaLogo({ name, src, sub, size = 'md', className }) {
  return (
    <span className={cx('cb-logo', size === 'sm' && 'cb-logo--sm', className)}>
      {src ? <img className="cb-logo__img" src={src} alt="" /> : <span className="cb-logo__mark" aria-hidden="true">{initials(name)}</span>}
      <span className="cb-logo__name">{name}{sub && <span className="cb-logo__sub">{sub}</span>}</span>
    </span>
  );
}

/* ---------- Thẻ phim ---------- */
export function MovieCard({ title, rating, genre, duration, durationStyle = 'short', poster, hue, art, href, badge, showtimes = [], selectedTime, onShowtimeClick, layout = 'row', className }) {
  return (
    <article className={cx('cb-movie', layout === 'poster' && 'cb-movie--poster', className)}>
      <div className="cb-movie__grid">
        <Poster src={poster} title={title} hue={hue} art={art} rating={layout === 'poster' ? rating : undefined} />
        <div>
          <h3 className="cb-movie__title">{href ? <a href={href}>{title}</a> : title}</h3>
          <div className="cb-movie__meta">
            {rating && layout !== 'poster' && <AgeRating rating={rating} />}
            {duration && <span>{formatDuration(duration, durationStyle)}</span>}
            {genre && <><span className="cb-movie__dot" aria-hidden="true" /><span>{genre}</span></>}
          </div>
          {badge && <div className="cb-movie__badge">{badge}</div>}
        </div>
        {showtimes.length > 0 && (
          <div className="cb-movie__times">
            {showtimes.map((g) => (
              <div className="cb-movie__group" key={g.label} role="group" aria-label={g.label}>
                <span className="cb-movie__group-label">{g.label}</span>
                <div className="cb-movie__chips">
                  {g.times.map((t) => <ShowtimeChip key={t.time} {...t} format={g.label} selected={selectedTime === t.time} onClick={() => onShowtimeClick && onShowtimeClick(t, g)} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
