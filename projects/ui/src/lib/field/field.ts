import { Component, computed, contentChild, Directive, ElementRef, inject, input } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';

let uid = 0;

/** Đánh dấu nội dung hậu tố (đơn vị, nút nhỏ) trong ô nhập. */
@Directive({ selector: '[cbSuffix]' })
export class FieldSuffixDirective {}

/** Khung ô nhập: nhãn, gợi ý/lỗi, tiền tố/hậu tố. Ô nhập gốc chiếu vào bằng cbInput. */
@Component({
  selector: 'cb-text-field, cb-select',
  imports: [IconDirective],
  host: {
    class: 'cb-field',
    '[class]': '"cb-field--" + size()',
    '[class.cb-field--error]': '!!error()',
    '[class.cb-field--disabled]': 'control()?.disabled ?? false',
  },
  template: `
    @if (label()) {
      <!-- prettier-ignore -->
      <label class="cb-field__label" [attr.for]="control()?.id">{{ label() }}@if (required()) {<span class="cb-field__req" aria-hidden="true">*</span>}</label>
    }
    <div class="cb-field__control" [class.cb-field__control--multi]="control()?.kind === 'textarea'">
      @if (prefixIcon(); as p) {
        <span class="cb-field__affix"><svg cbIcon [name]="p" [size]="18"></svg></span>
      }
      @if (prefix(); as p) {
        <span class="cb-field__affix">{{ p }}</span>
      }
      <ng-content select="[cbInput]" />
      @if (suffix()) {
        <span class="cb-field__affix"><ng-content select="[cbSuffix]" /></span>
      }
      @if (control()?.kind === 'select') {
        <svg cbIcon name="chevron-down" [size]="18" class="cb-field__chev"></svg>
      }
    </div>
    @if (error() || hint()) {
      <div class="cb-field__hint" [id]="control()?.id + '-h'">
        @if (error()) {
          <svg cbIcon name="circle-alert" [size]="16"></svg>
        }
        <span>{{ error() || hint() }}</span>
      </div>
    }
  `,
})
export class FieldComponent {
  readonly label = input<string>();
  readonly hint = input<string>();
  readonly error = input<string>();
  readonly required = input(false);
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly prefixIcon = input<IconName>();
  /** Tiền tố bằng chữ, vd. "#" của mã màu. */
  readonly prefix = input<string>();

  protected readonly control = contentChild(FieldInputDirective);
  protected readonly suffix = contentChild(FieldSuffixDirective);
}

/** Ô nhập gốc (input/textarea/select) bên trong cb-text-field hoặc cb-select. */
@Directive({
  selector: 'input[cbInput], textarea[cbInput], select[cbInput]',
  host: {
    class: 'cb-field__input',
    '[class.cb-field__input--mono]': 'mono()',
    '[class.cb-select]': 'kind === "select"',
    '[attr.id]': 'id',
    '[attr.aria-invalid]': 'field?.error() ? "true" : null',
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.required]': 'ownRequired || field?.required() ? "" : null',
  },
})
export class FieldInputDirective {
  readonly mono = input(false);

  protected readonly field = inject(FieldComponent, { optional: true });
  private readonly el = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>>(ElementRef).nativeElement;
  readonly kind = this.el.tagName.toLowerCase() as 'input' | 'textarea' | 'select';
  readonly id = this.el.id || `cb-f${++uid}`;
  // Giữ thuộc tính người dùng tự viết trên ô, không để binding ghi đè.
  protected readonly ownRequired = this.el.hasAttribute('required');
  private readonly ownDescribedBy = this.el.getAttribute('aria-describedby');
  protected readonly describedBy = computed(() => {
    const ids = [this.ownDescribedBy, this.field && (this.field.error() || this.field.hint()) ? this.id + '-h' : null].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  });

  get disabled(): boolean {
    return this.el.disabled;
  }
}
