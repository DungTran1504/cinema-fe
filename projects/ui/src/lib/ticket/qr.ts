import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import qrcode from 'qrcode-generator';

/** Ma trận ô của mã QR (mức sửa lỗi M, cỡ tự chọn); true = ô tối. */
export function qrModules(value: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** Đường vẽ SVG như QRCode của bản React: lề 2 ô mỗi bên. */
export function qrPath(value: string): { n: number; d: string } {
  const m = qrModules(value);
  let d = '';
  m.forEach((row, r) => row.forEach((dark, c) => dark && (d += `M${c + 2} ${r + 2}h1v1h-1z`)));
  return { n: m.length, d };
}

@Component({
  selector: 'cb-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: contents; }',
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + (path().n + 4) + ' ' + (path().n + 4)"
      [attr.width]="size()"
      [attr.height]="size()"
      role="img"
      [attr.aria-label]="label()"
      shape-rendering="crispEdges"
    >
      <path [attr.d]="path().d" fill="currentColor" />
    </svg>
  `,
})
export class QrCodeComponent {
  readonly value = input.required<string>();
  readonly size = input(200);
  readonly label = input('Mã QR vé');

  protected readonly path = computed(() => qrPath(this.value()));
}
