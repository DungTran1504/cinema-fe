import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActionsSlotDirective } from '../slots';
import { EmptyStateComponent } from './empty-state';
import { ErrorStateComponent } from './error-state';
import { SkeletonComponent } from './skeleton';

@Component({
  imports: [SkeletonComponent, EmptyStateComponent, ErrorStateComponent, ActionsSlotDirective],
  template: `
    <div id="k1"><cb-skeleton [lines]="3" /></div>
    <cb-empty-state id="e1" title="Chưa có suất chiếu" description="Chọn ngày khác nhé." />
    <cb-empty-state id="e2" title="Chưa có phim"><button cbActions type="button">Thêm phim</button></cb-empty-state>
    <cb-error-state id="x1" kind="offline" />
    <cb-error-state id="x2" [showRetry]="true" (retry)="n = n + 1" />
    <cb-error-state id="x3" kind="forbidden" />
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

describe('Skeleton, EmptyState, ErrorState', () => {
  it('skeleton nhiều dòng', () => {
    const { q } = render();
    const wrap = q('#k1 .cb-skel-lines');
    const lines = wrap.querySelectorAll('.cb-skel--text');
    expect(lines.length).toBe(3);
    expect((lines[2] as HTMLElement).style.width).toBe('60%');
    expect(wrap.getAttribute('aria-hidden')).toBe('true');
  });

  it('empty state', () => {
    const { q } = render();
    expect(q('#e1').classList.contains('cb-state')).toBe(true);
    expect(q('#e1 h3.cb-state__title').textContent).toBe('Chưa có suất chiếu');
    expect(q('#e1 .cb-state__actions')).toBeNull();
    expect(q('#e2 .cb-state__actions button')?.textContent).toBe('Thêm phim');
  });

  it('error mất mạng', () => {
    const { q } = render();
    const x = q('#x1');
    expect(x.classList.contains('cb-state--warning')).toBe(true);
    expect(x.getAttribute('role')).toBe('alert');
    expect(x.querySelector('.cb-state__title')?.textContent).toBe('Mất kết nối mạng');
  });

  it('thử lại', () => {
    const { f, q } = render();
    const btn = q('#x2 .cb-state__actions button');
    expect(btn.textContent?.trim()).toBe('Thử lại');
    btn.click();
    expect(f.componentInstance.n).toBe(1);
  });

  it('neutral', () => {
    const { q } = render();
    expect(q('#x3').classList.contains('cb-state--neutral')).toBe(false);
    expect(q('#x3 .cb-state__title').textContent).toBe('Bạn không có quyền xem trang này');
  });
});
