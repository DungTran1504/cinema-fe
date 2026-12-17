import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TabItem, TabsComponent } from './tabs';

@Component({
  imports: [TabsComponent],
  template: `<cb-tabs label="Danh sách phim" [items]="items" [(value)]="value"></cb-tabs>`,
})
class Host {
  items: TabItem[] = [
    { value: 'dang-chieu', label: 'Đang chiếu', count: 12 },
    { value: 'sap-chieu', label: 'Sắp chiếu' },
  ];
  value = signal<string | undefined>('dang-chieu');
}

function render() {
  const f = TestBed.createComponent(Host);
  f.detectChanges();
  const tabs = () => [...f.nativeElement.querySelectorAll('.cb-tab')] as HTMLButtonElement[];
  return { f, tabs };
}

const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('TabsComponent', () => {
  it('mũi tên chuyển tab và focus', () => {
    const { f, tabs } = render();
    expect(f.nativeElement.querySelector('cb-tabs').getAttribute('role')).toBe('tablist');
    tabs()[0].focus();
    key(tabs()[0], 'ArrowRight');
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('sap-chieu');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs()[0].getAttribute('aria-selected')).toBe('false');
    key(tabs()[1], 'ArrowRight');
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('dang-chieu');
  });

  it('value lạ vẫn Tab tới được', () => {
    const { f, tabs } = render();
    f.componentInstance.value.set('khong-co');
    f.detectChanges();
    const reachable = tabs().filter((t) => t.getAttribute('tabindex') === '0');
    expect(reachable.length).toBe(1);
    expect(reachable[0]).toBe(tabs()[0]);
  });

  it('đếm', () => {
    const { tabs } = render();
    expect(tabs()[0].querySelector('.cb-tab__count')?.textContent).toBe('12');
  });
});
