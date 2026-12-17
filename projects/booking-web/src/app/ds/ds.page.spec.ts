import { TestBed } from '@angular/core/testing';
import { DsPage } from './ds.page';

describe('DsPage', () => {
  it('trang /_ds vẽ đủ nhóm', () => {
    const f = TestBed.createComponent(DsPage);
    f.detectChanges();
    const need = ['svg.cb-icon', '.cb-btn', '.cb-field', '.cb-select', '.cb-switch', '.cb-tabs', '.cb-badge', '.cb-rating', '.cb-skel', '.cb-state', '.cb-dialog', '.cb-drawer', '.cb-sheet', '.cb-toast', '.cb-brand-scope'];
    expect(need.filter((s) => !f.nativeElement.querySelector(s))).toEqual([]);
  });
});
