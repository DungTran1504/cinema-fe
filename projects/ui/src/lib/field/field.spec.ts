import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldComponent, FieldInputDirective } from './field';

@Component({
  imports: [FieldComponent, FieldInputDirective],
  template: `
    <cb-text-field id="f1" label="Họ tên" hint="Như trên giấy tờ" [error]="err()">
      <input cbInput autocomplete="name" />
    </cb-text-field>
    <cb-text-field id="f2" label="Số điện thoại"><input cbInput /></cb-text-field>
    <cb-select id="f3" label="Cụm rạp"><select cbInput><option>Mây Xanh Quận 1</option></select></cb-select>
    <cb-text-field id="f4" label="Ghi chú"><textarea cbInput></textarea></cb-text-field>
    <cb-text-field id="f5" label="Email" [required]="true"><input cbInput /></cb-text-field>
    <cb-text-field id="f6" label="Mã giảm giá" hint="Không bắt buộc"><input cbInput required aria-describedby="ngoai" /></cb-text-field>
    <cb-text-field id="f7" prefix="#"><input cbInput aria-label="Mã màu" /></cb-text-field>
  `,
})
class Host {
  err = signal<string | undefined>(undefined);
}

function render() {
  const f = TestBed.createComponent(Host);
  f.detectChanges();
  const q = (s: string) => f.nativeElement.querySelector(s) as HTMLElement;
  return { f, q };
}

describe('FieldComponent', () => {
  it('nhãn nối với ô nhập', () => {
    const { q } = render();
    const input = q('#f1 input') as HTMLInputElement;
    expect((q('#f1 label') as HTMLLabelElement).htmlFor).toBe(input.id);
    expect(input.getAttribute('aria-describedby')).toBe(input.id + '-h');
    expect(q('#f1 .cb-field__hint').textContent).toContain('Như trên giấy tờ');
    expect(input.autocomplete).toBe('name');
    expect(q('#f1').classList.contains('cb-field')).toBe(true);
  });

  it('lỗi thay gợi ý', () => {
    const { f, q } = render();
    f.componentInstance.err.set('Số điện thoại chưa đúng');
    f.detectChanges();
    const input = q('#f1 input');
    expect(q('#f1').classList.contains('cb-field--error')).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(q('#f1 .cb-field__hint').textContent).toContain('Số điện thoại chưa đúng');
    expect(q('#f1 .cb-field__hint svg')).not.toBeNull();
  });

  it('hai ô không trùng id', () => {
    const { q } = render();
    const a = q('#f1 input');
    const b = q('#f2 input');
    expect(a.id).not.toBe(b.id);
    expect((q('#f2 label') as HTMLLabelElement).htmlFor).toBe(b.id);
  });

  it('select có mũi tên', () => {
    const { q } = render();
    expect(q('#f3 select').classList.contains('cb-select')).toBe(true);
    expect(q('#f3 svg.cb-field__chev')).not.toBeNull();
  });

  it('textarea', () => {
    const { q } = render();
    expect(q('#f4 .cb-field__control').classList.contains('cb-field__control--multi')).toBe(true);
  });

  it('tiền tố bằng chữ đứng trước ô nhập', () => {
    const { q } = render();
    const [first, second] = [...q('#f7 .cb-field__control').children];
    expect([first.className, first.textContent, second.tagName]).toEqual(['cb-field__affix', '#', 'INPUT']);
    expect(q('#f1 .cb-field__affix')).toBeNull();
  });

  it('bắt buộc', () => {
    const { q } = render();
    expect(q('#f5 .cb-field__req')).not.toBeNull();
    expect(q('#f5 label').textContent).toBe('Email*');
    expect((q('#f5 input') as HTMLInputElement).required).toBe(true);
  });

  it('giữ required và aria-describedby người dùng tự viết', () => {
    const { q } = render();
    const input = q('#f6 input') as HTMLInputElement;
    expect(input.required).toBe(true);
    expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual(['ngoai', input.id + '-h']);
  });
});
