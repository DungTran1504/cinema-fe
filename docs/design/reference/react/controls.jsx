import { cx, useState, useRef } from './util.js';
import { Icon } from './Icon.jsx';

let uid = 0; const useUid = (p) => { const r = useRef(null); if (!r.current) r.current = p + (++uid); return r.current; };

export function Kbd({ children }) { return <kbd className="cb-kbd">{children}</kbd>; }

export function Button({ variant = 'secondary', size = 'md', icon, iconRight, shortcut, loading, block, href, className, children, type = 'button', ...rest }) {
  const iconSize = size === 'xl' ? 24 : size === 'sm' ? 16 : 18;
  const onlyIcon = icon && !children;
  const cls = cx('cb-btn', 'cb-btn--' + variant, 'cb-btn--' + size, block && 'cb-btn--block', onlyIcon && 'cb-btn--icon', className);
  const inner = <>
    {loading ? <Icon name="loader-circle" size={iconSize} className="cb-spin" /> : icon && <Icon name={icon} size={iconSize} />}
    {children != null && <span className="cb-btn__label">{children}</span>}
    {iconRight && <Icon name={iconRight} size={iconSize} />}
    {shortcut && <span className="cb-btn__shortcut"><Kbd>{shortcut}</Kbd></span>}
  </>;
  // Có href và bấm được → thẻ <a> (điều hướng); tắt hoặc đang tải → luôn là <button>
  if (href && !rest.disabled && !loading) return <a href={href} {...rest} className={cls}>{inner}</a>;
  return <button type={type} {...rest} disabled={rest.disabled || loading} aria-busy={loading || undefined} className={cls}>{inner}</button>;
}

export function TextField({ label, hint, error, required, prefix, suffix, size = 'md', mono, multiline, id, className, disabled, ...rest }) {
  const auto = useUid('cb-f'); const fid = id || auto; const hid = fid + '-h';
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <div className={cx('cb-field', 'cb-field--' + size, error && 'cb-field--error', disabled && 'cb-field--disabled', className)}>
      {label && <label className="cb-field__label" htmlFor={fid}>{label}{required && <span className="cb-field__req" aria-hidden="true">*</span>}</label>}
      <div className={cx('cb-field__control', multiline && 'cb-field__control--multi')}>
        {prefix && <span className="cb-field__affix">{typeof prefix === 'string' && prefix.startsWith('icon:') ? <Icon name={prefix.slice(5)} size={18} /> : prefix}</span>}
        <Tag id={fid} className={cx('cb-field__input', mono && 'cb-field__input--mono')} aria-invalid={error ? 'true' : undefined} aria-describedby={error || hint ? hid : undefined} required={required} disabled={disabled} rows={multiline ? 3 : undefined} {...rest} />
        {suffix && <span className="cb-field__affix">{suffix}</span>}
      </div>
      {(error || hint) && <div className="cb-field__hint" id={hid}>{error && <Icon name="circle-alert" size={16} />}<span>{error || hint}</span></div>}
    </div>
  );
}

export function Select({ label, hint, error, options = [], size = 'md', id, className, disabled, placeholder, ...rest }) {
  const auto = useUid('cb-s'); const fid = id || auto; const hid = fid + '-h';
  return (
    <div className={cx('cb-field', 'cb-field--' + size, error && 'cb-field--error', disabled && 'cb-field--disabled', className)}>
      {label && <label className="cb-field__label" htmlFor={fid}>{label}</label>}
      <div className="cb-field__control">
        <select id={fid} className="cb-field__input cb-select" disabled={disabled} aria-describedby={error || hint ? hid : undefined} {...rest}>
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {options.map((o) => typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
        </select>
        <Icon name="chevron-down" size={18} className="cb-field__chev" />
      </div>
      {(error || hint) && <div className="cb-field__hint" id={hid}>{error && <Icon name="circle-alert" size={16} />}<span>{error || hint}</span></div>}
    </div>
  );
}

export function Switch({ checked, defaultChecked, onChange, label, description, disabled, className }) {
  const [inner, setInner] = useState(!!defaultChecked);
  const on = checked ?? inner;
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className={cx('cb-switch', className)}
      onClick={() => { if (checked == null) setInner(!on); onChange && onChange(!on); }}>
      <span className="cb-switch__track"><span className="cb-switch__thumb">{on && <Icon name="check" size={11} strokeWidth={3} />}</span></span>
      {(label || description) && <span className="cb-switch__text">{label && <span className="cb-switch__label">{label}</span>}{description && <span className="cb-switch__desc">{description}</span>}</span>}
    </button>
  );
}

export function Tabs({ items = [], value, defaultValue, onChange, size = 'md', block, label, className }) {
  const [inner, setInner] = useState(defaultValue ?? items[0]?.value);
  const cur = value ?? inner;
  const refs = useRef({});
  const select = (v) => { if (value == null) setInner(v); onChange && onChange(v); };
  const onKey = (e, i) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
    e.preventDefault(); const n = items[(i + d + items.length) % items.length]; select(n.value); refs.current[n.value]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cx('cb-tabs', size === 'lg' && 'cb-tabs--lg', block && 'cb-tabs--block', className)}>
      {items.map((it, i) => (
        <button key={it.value} ref={(el) => (refs.current[it.value] = el)} type="button" role="tab" aria-selected={cur === it.value} tabIndex={cur === it.value ? 0 : -1}
          className="cb-tab" onClick={() => select(it.value)} onKeyDown={(e) => onKey(e, i)}>
          {it.icon && <Icon name={it.icon} size={18} />}{it.label}{it.count != null && <span className="cb-tab__count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
