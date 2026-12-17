import { ICONS } from './icons-data.js';
/** Biểu tượng nét Lucide (24×24, nét 1.75). Mặc định chỉ để trang trí; truyền label để đọc được. */
export function Icon({ name, size = 20, strokeWidth = 1.75, label, className, style }) {
  const inner = ICONS[name] || '';
  return (
    <svg className={'cb-icon' + (className ? ' ' + className : '')} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={style}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'} focusable="false" dangerouslySetInnerHTML={{ __html: inner }} />
  );
}
export const iconNames = Object.keys(ICONS);
