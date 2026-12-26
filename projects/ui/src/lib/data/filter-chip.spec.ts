import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FilterChipComponent, FilterOption } from './filter-chip';

const DAYS: FilterOption[] = [
  { value: 'hom-nay', label: 'Hôm nay' },
  { value: 'hom-qua', label: 'Hôm qua' },
  { value: 'moi-ngay', label: 'Mọi ngày' },
];
const SHOWS: FilterOption[] = [
  { value: '', label: 'Tất cả' },
  { value: 's1', label: '19:30 Hành Tinh Cuối Cùng · Phòng 3' },
];

@Component({
  imports: [FilterChipComponent],
  template: `<cb-filter-chip [label]="label()" [options]="options()" [value]="value()" [active]="active()" [disabled]="disabled()" (picked)="pick($event)" />`,
})
class Host {
  readonly label = signal('Ngày');
  readonly options = signal(DAYS);
  readonly value = signal('hom-nay');
  readonly active = signal(false);
  readonly disabled = signal(false);
  readonly accept = signal(true);
  readonly got: string[] = [];

  pick(v: string): void {
    this.got.push(v);
    if (this.accept()) this.value.set(v);
  }
}

describe('FilterChip', () => {
  const render = (init?: (h: Host) => void) => {
    const f = TestBed.createComponent(Host);
    init?.(f.componentInstance);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const select = el.querySelector('select')!;
    return {
      f, select, host: f.componentInstance,
      chip: el.querySelector('.cb-chip')!,
      /** Phần vẽ, mỗi mẩu chữ một phần tử. */
      drawn: () => [...el.querySelectorAll('.cb-chip > span')].map((s) => s.textContent),
      choose: (i: number) => {
        select.selectedIndex = i;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        f.detectChanges();
      },
    };
  };

  it('vẽ như FilterChip của nguồn: nhãn, giá trị, mũi tên; active thì nhấn', () => {
    const { f, chip, drawn, host } = render();
    expect(drawn()).toEqual(['Ngày:', 'Hôm nay']);
    expect(chip.querySelector('.cb-chip__k')!.textContent).toBe('Ngày:');
    expect(chip.querySelector('svg')!.getAttribute('width')).toBe('16');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    host.active.set(true);
    f.detectChanges();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  it('đổi lựa chọn thì phát giá trị, chữ đổi theo', () => {
    const { host, choose, drawn, select } = render();
    choose(1);
    expect([host.got, drawn(), select.value]).toEqual([['hom-qua'], ['Ngày:', 'Hôm qua'], 'hom-qua']);
  });

  it('ô chọn thật có tên Ngày và đủ lựa chọn; phần vẽ ẩn với trình đọc màn hình', () => {
    const { select, chip } = render();
    expect(select.getAttribute('aria-label')).toBe('Ngày');
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual(DAYS.map((o) => [o.value, o.label]));
    expect(chip.getAttribute('aria-hidden')).toBe('true');
    expect(chip.contains(select)).toBe(false);
  });

  it('khóa thì không đổi được', () => {
    const { f, select, host } = render((h) => h.disabled.set(true));
    expect(select.disabled).toBe(true);
    host.disabled.set(false);
    f.detectChanges();
    expect(select.disabled).toBe(false);
  });

  it('ô chọn đứng đúng giá trị từ lúc mở và khi nơi dùng đổi giá trị', () => {
    const { f, select, host, drawn } = render((h) => h.value.set('moi-ngay'));
    expect([select.value, drawn()[1]]).toEqual(['moi-ngay', 'Mọi ngày']);
    host.value.set('hom-qua');
    f.detectChanges();
    expect([select.value, drawn()[1]]).toEqual(['hom-qua', 'Hôm qua']);
    expect(host.got).toEqual([]);
  });

  it('nơi dùng không nhận lựa chọn thì ô chọn về lại giá trị đang áp dụng', () => {
    const { select, host, choose, drawn } = render((h) => h.accept.set(false));
    choose(2);
    expect([host.got, select.value, drawn()[1]]).toEqual([['moi-ngay'], 'hom-nay', 'Hôm nay']);
    choose(2);
    expect(host.got).toEqual(['moi-ngay', 'moi-ngay']);
  });

  it('danh sách đổi mà giá trị không còn: chỉ còn nhãn, không tự phát, chọn được cả mục đầu', () => {
    const { f, select, host, choose, drawn } = render((h) => {
      h.label.set('Suất');
      h.options.set(SHOWS);
      h.value.set('s1');
    });
    expect([select.value, drawn()]).toEqual(['s1', ['Suất:', '19:30 Hành Tinh Cuối Cùng · Phòng 3']]);
    host.options.set([SHOWS[0], { value: 's2', label: '21:00 Bóng Đêm Thứ Bảy · Phòng 2' }]);
    f.detectChanges();
    // đứng ở "Tất cả" thì chọn "Tất cả" không phát change, bộ lọc cũ kẹt lại
    expect([select.selectedIndex, drawn(), host.got]).toEqual([-1, ['Suất'], []]);
    choose(0);
    expect([host.got, drawn()]).toEqual([[''], ['Suất:', 'Tất cả']]);
  });

  it('danh sách về muộn thì nhận lại đúng giá trị', () => {
    const { f, select, host, drawn } = render((h) => {
      h.label.set('Suất');
      h.options.set(SHOWS.slice(0, 1));
      h.value.set('s1');
    });
    expect([select.selectedIndex, drawn()]).toEqual([-1, ['Suất']]);
    host.options.set(SHOWS);
    f.detectChanges();
    expect([select.value, drawn()[1]]).toEqual(['s1', SHOWS[1].label]);
  });
});
