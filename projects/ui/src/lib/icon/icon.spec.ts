import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IconDirective } from './icon';
import { IconName, ICONS } from './icons-data';

@Component({
  imports: [IconDirective],
  template: `<svg cbIcon [name]="name()" [label]="label()"></svg>`,
})
class Host {
  name = signal<IconName>('check');
  label = signal<string | undefined>(undefined);
}

// Trình duyệt chuẩn hoá thẻ tự đóng khi đọc lại innerHTML.
function norm(markup: string) {
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  t.innerHTML = markup;
  return t.innerHTML;
}

function render() {
  const f = TestBed.createComponent(Host);
  f.detectChanges();
  return { f, svg: f.nativeElement.querySelector('svg') as SVGElement };
}

describe('IconDirective', () => {
  it('vẽ path của icon', () => {
    const { svg } = render();
    expect(svg.innerHTML).toBe(norm(ICONS.check));
    expect(svg.getAttribute('width')).toBe('20');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.classList.contains('cb-icon')).toBe(true);
  });

  it('có label thì đọc được', () => {
    const { f, svg } = render();
    f.componentInstance.label.set('Đóng');
    f.detectChanges();
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Đóng');
    expect(svg.hasAttribute('aria-hidden')).toBe(false);
  });

  it('đổi name thì vẽ lại', () => {
    const { f, svg } = render();
    f.componentInstance.name.set('x');
    f.detectChanges();
    expect(svg.innerHTML).toBe(norm(ICONS.x));
  });

  it('tên lạ không vỡ', () => {
    const { f, svg } = render();
    f.componentInstance.name.set('khong-co' as IconName);
    f.detectChanges();
    expect(svg.innerHTML).toBe('');
  });

  it('có đủ icon các component dùng', () => {
    expect(Object.keys(ICONS).length).toBe(73);
    const need = ['check', 'x', 'clock', 'chevron-down', 'circle-alert', 'loader-circle', 'refresh-cw', 'film', 'wifi-off', 'lock', 'log-out', 'map-pin', 'info', 'circle-check', 'triangle-alert', 'hourglass', 'circle-x', 'rotate-ccw', 'pencil', 'ticket', 'ban', 'scan-line', 'globe', 'store'];
    expect(need.filter((n) => !(n in ICONS))).toEqual([]);
  });
});
