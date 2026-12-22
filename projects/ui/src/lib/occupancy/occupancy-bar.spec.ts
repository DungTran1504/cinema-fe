import { TestBed } from '@angular/core/testing';
import { OccupancyBarComponent } from './occupancy-bar';

describe('OccupancyBar', () => {
  const render = (inputs: Record<string, unknown>) => {
    const f = TestBed.createComponent(OccupancyBarComponent);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const q = (s: string) => el.querySelector<HTMLElement>(s)!;
    return { f, el, q };
  };

  it('đã bán, đang giữ và còn trống', () => {
    const { el, q } = render({ sold: 99, held: 8, capacity: 207 });
    expect(q('.cb-occ__text span').textContent).toBe('48% · 99/207');
    expect(q('.cb-occ__text b').textContent).toBe('48%');
    expect(el.textContent).toContain('8 đang giữ');
    expect(q('.cb-occ__bar').getAttribute('role')).toBe('img');
    expect(q('.cb-occ__bar').getAttribute('aria-label')).toBe('Đã bán 99, đang giữ 8, còn trống 100 trên 207 ghế');
    expect(parseFloat(q('.cb-occ__sold').style.width)).toBeCloseTo((99 / 207) * 100, 3);
    expect(parseFloat(q('.cb-occ__held').style.width)).toBeCloseTo((8 / 207) * 100, 3);
    expect(q('.cb-occ').classList).not.toContain('cb-occ--lg');
  });

  it('không ai giữ thì không ghi "đang giữ"', () => {
    const { el } = render({ sold: 99, capacity: 207 });
    expect(el.querySelectorAll('.cb-occ__text span').length).toBe(1);
    expect(el.textContent).not.toContain('đang giữ');
  });

  it('sức chứa 0 thì 0%', () => {
    const { q, el } = render({ sold: 0, capacity: 0 });
    expect(q('.cb-occ__text span').textContent).toBe('0% · 0/0');
    expect(q('.cb-occ__sold').style.width).toBe('0%');
    expect(el.innerHTML).not.toContain('NaN');
  });

  it('cỡ lớn, ẩn chữ', () => {
    const { q, el } = render({ sold: 1, capacity: 2, size: 'lg', showText: false });
    expect(q('.cb-occ').classList).toContain('cb-occ--lg');
    expect(el.querySelector('.cb-occ__text')).toBeNull();
  });
});
