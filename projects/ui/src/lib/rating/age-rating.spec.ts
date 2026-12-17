import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AgeRatingComponent } from './age-rating';

@Component({
  imports: [AgeRatingComponent],
  template: `
    <div id="r1"><cb-age-rating rating="T13" /></div>
    <div id="r2"><cb-age-rating rating="K" [showText]="true" /></div>
  `,
})
class Host {}

describe('AgeRatingComponent', () => {
  it('chú giải khi bấm và Esc', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const r = f.nativeElement.querySelector('#r1 .cb-rating') as HTMLElement;
    expect(r.classList.contains('cb-rating--t13')).toBe(true);
    expect(r.getAttribute('aria-label')).toBe('Phân loại T13');
    const tip = r.querySelector('.cb-tip') as HTMLElement;
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(r.getAttribute('aria-describedby')).toBe(tip.id);
    expect(tip.textContent).toContain('T13 · Từ đủ 13 tuổi');
    r.click();
    f.detectChanges();
    expect(r.hasAttribute('data-open')).toBe(true);
    r.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    f.detectChanges();
    expect(r.hasAttribute('data-open')).toBe(false);
  });

  it('showText', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const d = f.nativeElement.querySelector('#r2 .cb-rating-desc') as HTMLElement;
    expect(d.textContent).toContain('Dưới 13 tuổi, có người giám hộ');
    expect(d.querySelector('.cb-rating--k')).not.toBeNull();
  });
});
