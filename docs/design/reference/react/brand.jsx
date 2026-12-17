import { cx, useState, useEffect, useMemo } from './util.js';
import { deriveBrand } from './color.js';

/** Chế độ sáng/tối hiện tại, đọc từ html[data-theme] (theme có chữ "light" là sáng). */
export function themeMode() { const t = document.documentElement.getAttribute('data-theme') || ''; return t.indexOf('light') >= 0 ? 'light' : 'dark'; }
export function useThemeMode() {
  const [m, setM] = useState(themeMode());
  useEffect(() => { const o = new MutationObserver(() => setM(themeMode())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);
  return m;
}
/** Bọc một vùng giao diện bằng màu thương hiệu của một rạp: suy ra brand/on-brand/brand-soft/brand-ink/focus-ring đạt AA. */
export function BrandScope({ color, mode, as = 'div', children, className, style }) {
  const auto = useThemeMode(); const m = mode || auto;
  const t = useMemo(() => deriveBrand(color, m), [color, m]);
  const vars = { '--seat-mine': 'var(--brand)', '--on-seat-mine': 'var(--on-brand)', '--screen': 'var(--brand)' }; Object.entries(t).forEach(([k, v]) => (vars['--' + k] = v));
  const Tag = as;
  return <Tag className={cx('cb-brand-scope', className)} style={{ ...vars, ...style }} data-brand={color}>{children}</Tag>;
}
