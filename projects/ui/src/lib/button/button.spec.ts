import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ButtonComponent } from './button';

@Component({
  imports: [ButtonComponent],
  template: `
    <button id="b1" cbButton variant="primary" size="lg">Đặt vé</button>
    <button id="b2" cbButton [loading]="true" (click)="n = n + 1">Gửi</button>
    <button id="b3" cbButton shortcut="F2">Tìm suất</button>
    <button id="b4" cbButton icon="x" [iconOnly]="true" aria-label="Đóng"></button>
    <a id="a1" cbButton href="/tra-cuu">Tra cứu</a>
  `,
})
class Host {
  n = 0;
}

function render() {
  const f = TestBed.createComponent(Host);
  f.detectChanges();
  const q = (s: string) => f.nativeElement.querySelector(s) as HTMLElement;
  return { f, q };
}

describe('ButtonComponent', () => {
  it('class theo biến thể và cỡ', () => {
    const { q } = render();
    const b = q('#b1') as HTMLButtonElement;
    expect(['cb-btn', 'cb-btn--primary', 'cb-btn--lg'].every((c) => b.classList.contains(c))).toBe(true);
    expect(b.type).toBe('button');
    expect(b.querySelector('.cb-btn__label')?.textContent).toBe('Đặt vé');
  });

  it('đang tải thì khoá và không phát click', () => {
    const { f, q } = render();
    const b = q('#b2') as HTMLButtonElement;
    b.click();
    expect(b.disabled).toBe(true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.querySelector('svg.cb-spin')).not.toBeNull();
    expect(f.componentInstance.n).toBe(0);
  });

  it('phím tắt hiện trên nút', () => {
    const { q } = render();
    expect(q('#b3').querySelector('.cb-btn__shortcut kbd.cb-kbd')?.textContent).toBe('F2');
  });

  it('chỉ icon', () => {
    const { q } = render();
    const b = q('#b4');
    expect(b.classList.contains('cb-btn--icon')).toBe(true);
    expect(b.querySelector('.cb-btn__label')).toBeNull();
    expect(b.querySelector('svg.cb-icon')).not.toBeNull();
  });

  it('thẻ a để điều hướng', () => {
    const { q } = render();
    const a = q('#a1');
    expect(a.hasAttribute('type')).toBe(false);
    expect(a.hasAttribute('disabled')).toBe(false);
    expect(a.classList.contains('cb-btn')).toBe(true);
  });
});
