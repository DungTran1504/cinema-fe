import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StatusBadgeComponent } from './status-badge';

@Component({
  imports: [StatusBadgeComponent],
  template: `
    <div id="b1"><cb-status-badge status="paid" /></div>
    <div id="b2"><cb-status-badge status="cancelled" /></div>
    <div id="b3"><cb-status-badge status="online">Web</cb-status-badge></div>
    <div id="b4"><cb-status-badge status="paid" [icon]="null" /></div>
    <div id="b5"><cb-status-badge status="refund_pending" /></div>
  `,
})
class Host {}

describe('StatusBadgeComponent', () => {
  const badge = (id: string) => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    return f.nativeElement.querySelector(`#${id} .cb-badge`) as HTMLElement;
  };

  it('trạng thái có sẵn', () => {
    const b = badge('b1');
    expect(b.classList.contains('cb-badge--success')).toBe(true);
    expect(b.querySelector('svg')).not.toBeNull();
    expect(b.textContent?.trim()).toBe('Đã thanh toán');
  });

  it('đơn đã hủy, chưa hoàn tiền xong', () => {
    const b = badge('b5');
    expect([b.classList.contains('cb-badge--warning'), b.querySelector('svg') !== null, b.textContent?.trim()]).toEqual([true, true, 'Đang hoàn tiền']);
  });

  it('neutral không thêm class tone', () => {
    const b = badge('b2');
    expect(b.className.trim()).toBe('cb-badge');
    expect(b.textContent?.trim()).toBe('Đã hủy');
  });

  it('nội dung chiếu vào thắng nhãn mặc định', () => {
    const b = badge('b3');
    expect(b.textContent?.trim()).toBe('Web');
    expect(b.classList.contains('cb-badge--brand')).toBe(true);
  });

  it('icon null thì bỏ', () => {
    expect(badge('b4').querySelector('svg')).toBeNull();
  });
});
