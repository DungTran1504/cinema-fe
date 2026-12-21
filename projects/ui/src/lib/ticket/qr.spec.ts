import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { QrCodeComponent, qrModules, qrPath } from './qr';

@Component({
  imports: [QrCodeComponent],
  template: `<cb-qr-code value="O.MX-7K3Q9P.sig" [size]="220" label="Mã QR vé MX-7K3Q9P" />`,
})
class Host {}

describe('mã QR', () => {
  it('ma trận vuông đúng cỡ QR', () => {
    const m = qrModules('O.MX-7K3Q9P.sig');
    expect(m.every((row) => row.length === m.length)).toBe(true);
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect((m.length - 21) % 4).toBe(0);
    expect(m[0].slice(0, 7).every(Boolean)).toBe(true);
    expect(m[1][1]).toBe(false);
  });

  it('qrPath khớp số ô tối', () => {
    const v = 'T.abc123';
    const dark = qrModules(v).flat().filter(Boolean).length;
    const p = qrPath(v);
    expect(p.d.split('h1v1h-1z').length - 1).toBe(dark);
    expect(p.n).toBe(qrModules(v).length);
  });

  it('QrCodeComponent', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const svg = (f.nativeElement as HTMLElement).querySelector('svg[role="img"]')!;
    const n = qrModules('O.MX-7K3Q9P.sig').length;
    expect(svg.getAttribute('aria-label')).toBe('Mã QR vé MX-7K3Q9P');
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${n + 4} ${n + 4}`);
    expect(svg.getAttribute('width')).toBe('220');
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(svg.querySelector('path')!.getAttribute('fill')).toBe('currentColor');
  });
});
