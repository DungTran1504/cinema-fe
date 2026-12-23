import { TestBed } from '@angular/core/testing';
import { BarChartComponent, BarDatum } from './bar-chart';

const WEEK: BarDatum[] = [
  { label: 'CN 6/12', online: 0, counter: 0 },
  { label: 'T2 7/12', online: 21_300_000, counter: 6_200_000 },
  { label: 'T3 8/12', online: 19_800_000, counter: 5_900_000 },
  { label: 'T4 9/12', online: 24_600_000, counter: 0 },
  { label: 'T5 10/12', online: 26_100_000, counter: 8_800_000 },
  { label: 'T6 11/12', online: 30_000_000, counter: 14_200_000 },
  { label: 'T7 12/12', online: 34_200_000, counter: 14_450_000 },
];

describe('BarChart', () => {
  const render = (data: BarDatum[], inputs: Record<string, unknown> = {}) => {
    const f = TestBed.createComponent(BarChartComponent);
    f.componentRef.setInput('data', data);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const texts = (s: string) => [...el.querySelectorAll(s)].map((e) => e.textContent!.trim());
    const fire = (i: number, type: string) => {
      el.querySelectorAll('.cb-chart__col')[i].dispatchEvent(new Event(type));
      f.detectChanges();
    };
    return { f, el, texts, fire };
  };

  it('vạch trục tròn số, đủ nhãn ngày', () => {
    const { el, texts } = render(WEEK, { title: 'Doanh thu 7 ngày' });
    expect(texts('.cb-chart__tick')).toEqual(['0', '20 tr', '40 tr', '60 tr']);
    expect(texts('.cb-chart__xlabel')).toEqual(WEEK.map((d) => d.label));
    expect(texts('.cb-chart__title')).toEqual(['Doanh thu 7 ngày']);
    expect(texts('.cb-chart__legend > span')).toEqual(['Online', 'Tại quầy']);
    expect(el.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 640 220');
  });

  it('cột xếp chồng đúng tỉ lệ, cách nhau 2px, giá trị 0 không vẽ', () => {
    const { el } = render(WEEK, { height: 236 });
    const num = (r: Element | null, a: string) => parseFloat(r!.getAttribute(a)!);
    const cols = el.querySelectorAll('.cb-chart__col');
    const [online, counter] = [cols[6].querySelector('.cb-chart__bar--online'), cols[6].querySelector('.cb-chart__bar--counter')];
    const plot = 236 - 8 - 28;
    expect(num(online, 'height')).toBeCloseTo((34.2 / 60) * plot, 3);
    expect(num(counter, 'height')).toBeCloseTo((14.45 / 60) * plot - 2, 3);
    expect(num(counter, 'y') + num(counter, 'height') + 2).toBeCloseTo(num(online, 'y'), 3);
    expect(cols[3].querySelector('.cb-chart__bar--counter')).toBeNull();
    expect(cols[0].querySelectorAll('[class^="cb-chart__bar"]').length).toBe(0);
  });

  it('aria-label tóm tắt cả biểu đồ và từng cột', () => {
    const { el } = render(WEEK, { title: 'Doanh thu 7 ngày' });
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toMatch(/^Doanh thu 7 ngày: CN 6\/12 0\u00a0₫, T2 7\/12 27\.500\.000\u00a0₫/);
    const col = el.querySelectorAll('.cb-chart__col')[6];
    expect(col.getAttribute('tabindex')).toBe('0');
    expect(col.getAttribute('aria-label')).toBe('T7 12/12: Online 34.200.000\u00a0₫, Tại quầy 14.450.000\u00a0₫');
  });

  it.each([
    ['focus', 'blur'],
    ['mouseenter', 'mouseleave'],
  ])('%s cột thì hiện chú giải, %s thì ẩn', (on, off) => {
    const { el, fire } = render(WEEK);
    expect(el.querySelector('.cb-chart__tip')).toBeNull();
    fire(6, on);
    const tip = el.querySelector('.cb-chart__tip')!.textContent!;
    expect(tip).toContain('T7 12/12');
    expect(tip).toContain('48.650.000\u00a0₫');
    expect(tip).toContain('Online 34.200.000\u00a0₫');
    expect(tip).toContain('Tại quầy 14.450.000\u00a0₫');
    fire(6, off);
    expect(el.querySelector('.cb-chart__tip')).toBeNull();
  });

  it('chú giải cột đầu, cột cuối dịch vào trong để không tràn khung', () => {
    const { el, fire } = render(WEEK);
    const shift = (i: number) => {
      fire(i, 'focus');
      return parseFloat(/translate\(-([\d.]+)%/.exec(el.querySelector<HTMLElement>('.cb-chart__tip')!.style.transform)?.[1] ?? 'NaN');
    };
    expect(shift(0)).toBeLessThan(20);
    expect(shift(6)).toBeGreaterThan(90);
  });

  it('mọi cột bằng 0', () => {
    const { el, texts, fire } = render(WEEK.map((d) => ({ ...d, online: 0, counter: 0 })));
    fire(2, 'focus');
    expect(texts('.cb-chart__xlabel').length).toBe(7);
    expect(el.querySelector('.cb-chart__tip')!.textContent).toContain('Online 0\u00a0₫');
    expect(el.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('chưa có dữ liệu, hoặc cột đang xem bị bỏ khi tải lại', () => {
    const { f, el, fire } = render(WEEK);
    fire(6, 'focus');
    f.componentRef.setInput('data', []);
    f.detectChanges();
    expect(el.querySelector('svg')).not.toBeNull();
    expect(el.querySelector('.cb-chart__tip')).toBeNull();
    expect(el.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  });
});
