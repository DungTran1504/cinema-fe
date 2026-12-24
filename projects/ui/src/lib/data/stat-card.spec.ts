import { TestBed } from '@angular/core/testing';
import { ICONS } from '../icon/icons-data';
import { StatCardComponent } from './stat-card';

describe('StatCard', () => {
  const render = (inputs: Record<string, unknown>) => {
    const f = TestBed.createComponent(StatCardComponent);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { el, q: (s: string) => el.querySelector(s) as HTMLElement };
  };
  const paths = (name: keyof typeof ICONS) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.innerHTML = ICONS[name];
    return svg.innerHTML;
  };

  it('nhãn có icon, số, chênh lệch và ghi chú', () => {
    const { q } = render({ label: 'Doanh thu hôm nay', icon: 'banknote', value: '48.650.000\u00a0₫', delta: { value: '12%', direction: 'up' }, hint: 'so với T7 tuần trước' });
    expect(q('.cb-stat__label').textContent!.trim()).toBe('Doanh thu hôm nay');
    expect(q('.cb-stat__label svg').innerHTML).toBe(paths('banknote'));
    expect(q('.cb-stat__value').textContent).toBe('48.650.000\u00a0₫');
    expect(q('.cb-stat__delta--up').textContent!.trim()).toBe('12%');
    expect(q('.cb-stat__delta--up svg').innerHTML).toBe(paths('trending-up'));
    expect(q('.cb-stat__row').textContent).toContain('so với T7 tuần trước');
  });

  it('chênh lệch giảm có mũi tên xuống', () => {
    const { q } = render({ label: 'Tỉ lệ lấp đầy trung bình', icon: 'armchair', value: '64%', delta: { value: '3 điểm', direction: 'down' } });
    expect(q('.cb-stat__delta').classList).toContain('cb-stat__delta--down');
    expect(q('.cb-stat__delta').classList).not.toContain('cb-stat__delta--up');
    expect(q('.cb-stat__delta svg').innerHTML).toBe(paths('trending-down'));
  });

  it('không chênh lệch, không ghi chú thì không có dòng phụ', () => {
    const { el, q } = render({ label: 'Vé đã bán', icon: 'ticket', value: '0' });
    expect(q('.cb-stat__value').textContent).toBe('0');
    expect(el.querySelector('.cb-stat__row')).toBeNull();
  });

  it('tách online và tại quầy', () => {
    const { el } = render({
      label: 'Vé đã bán',
      icon: 'ticket',
      value: '612',
      parts: [{ label: 'Online', value: '418', series: 'online' }, { label: 'Tại quầy', value: '194', series: 'counter' }, { label: 'Khác', value: '0' }],
    });
    const parts = [...el.querySelectorAll('.cb-stat__part')];
    expect(parts.map((p) => p.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Online 418', 'Tại quầy 194', 'Khác 0']);
    expect(parts[0].querySelector('.cb-key--online')!.getAttribute('aria-hidden')).toBe('true');
    expect(parts[1].querySelector('.cb-key--counter')).not.toBeNull();
    expect(parts[2].querySelector('.cb-key')).toBeNull();
  });
});
