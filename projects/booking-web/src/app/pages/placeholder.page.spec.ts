import { TestBed } from '@angular/core/testing';
import { PlaceholderPage } from './placeholder.page';

describe('PlaceholderPage', () => {
  it('không đặt data-theme trên .fl để giữ màu rạp', () => {
    const fixture = TestBed.createComponent(PlaceholderPage);
    fixture.componentRef.setInput('title', 'Tra cứu vé');
    fixture.componentRef.setInput('step', '4c');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.fl')!.hasAttribute('data-theme')).toBe(false);
    expect(el.textContent).toContain('Màn này làm ở bước 4c.');
  });
});
