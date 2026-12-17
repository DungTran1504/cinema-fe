import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BrandScopeDirective } from './brand-scope';

@Component({
  imports: [BrandScopeDirective],
  template: `
    <div id="s1" [cbBrandScope]="color()" brandMode="dark"></div>
    <div id="s2" cbBrandScope="#f2542d"></div>
  `,
})
class Host {
  color = signal('#f2542d');
}

let f: ComponentFixture<Host>;
const el = (id: string) => f.nativeElement.querySelector(id) as HTMLElement;

beforeEach(() => {
  document.documentElement.setAttribute('data-theme', 'light');
  f = TestBed.createComponent(Host);
  f.detectChanges();
});
afterEach(() => {
  f.destroy();
  document.documentElement.removeAttribute('data-theme');
});

describe('BrandScopeDirective', () => {
  it('áp màu rạp lên khối', () => {
    const s = el('#s1');
    expect(s.style.getPropertyValue('--brand')).toBe('#d93b0c');
    expect(s.classList.contains('cb-brand-scope')).toBe(true);
    expect(s.getAttribute('data-brand')).toBe('#f2542d');
    expect(s.style.getPropertyValue('--seat-mine')).toBe('var(--brand)');
  });

  it('đổi sang màu không hợp lệ thì gỡ màu cũ', () => {
    f.componentInstance.color.set('#12');
    f.detectChanges();
    expect(el('#s1').style.getPropertyValue('--brand')).toBe('');
  });

  it('theo theme của trang', async () => {
    expect(el('#s2').style.getPropertyValue('--brand-soft')).toBe('#ffebe6');
    document.documentElement.setAttribute('data-theme', 'dark');
    await new Promise((r) => setTimeout(r));
    f.detectChanges();
    expect(el('#s2').style.getPropertyValue('--brand-soft')).toBe('#481c12');
  });
});
