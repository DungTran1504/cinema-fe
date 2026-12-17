import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwitchComponent } from './switch';

@Component({
  imports: [SwitchComponent],
  template: `
    <button id="s1" cbSwitch [(checked)]="on" label="Bán online" description="Tắt thì chỉ bán tại quầy"></button>
    <button id="s2" cbSwitch disabled aria-label="Thử tắt"></button>
  `,
})
class Host {
  on = signal(false);
}

describe('SwitchComponent', () => {
  it('bấm để bật tắt', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const b = f.nativeElement.querySelector('#s1') as HTMLButtonElement;
    expect(b.getAttribute('role')).toBe('switch');
    expect(b.getAttribute('aria-checked')).toBe('false');
    b.click();
    f.detectChanges();
    expect(b.getAttribute('aria-checked')).toBe('true');
    expect(f.componentInstance.on()).toBe(true);
    expect(b.querySelector('.cb-switch__thumb svg')).not.toBeNull();
    expect(b.querySelector('.cb-switch__label')?.textContent).toBe('Bán online');
  });

  it('disabled không đổi', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const b = f.nativeElement.querySelector('#s2') as HTMLButtonElement;
    b.click();
    f.detectChanges();
    expect(b.getAttribute('aria-checked')).toBe('false');
  });
});
