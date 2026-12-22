import { TestBed } from '@angular/core/testing';
import { qrModules } from '@cinema/ui';
import { QR_DECODER } from './qr-scanner';

const CELL = 6;
const MARGIN = 4;
/** Đúng dạng TicketQr của backend: T.<rạp>.<vé>.<chữ ký 43 ký tự>. */
const TICKET = 'T.7f1c2b9e-3d54-4a86-9b1f-0c5e6d7a8b90.1235344b-0ab0-4abd-8a65-cd26c98a67b6.kX3v_Zq8LwT1mBn5RyCe7UaH0sJdPf-9iGoE2tVQ4xM';

/** Ảnh RGBA của mã QR như vẽ trên vé, có lề trắng. */
function image(value: string, invert = false) {
  const m = qrModules(value);
  const n = (m.length + MARGIN * 2) * CELL;
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dark = m[Math.floor(y / CELL) - MARGIN]?.[Math.floor(x / CELL) - MARGIN] ?? false;
      data.set(dark !== invert ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * n + x) * 4);
    }
  return { data, n };
}

describe('bộ giải mã jsqr thật', () => {
  const decoder = () => TestBed.inject(QR_DECODER)();

  it('đọc được QR dài như trên vé', async () => {
    expect(TICKET.split('.').map((p) => p.length)).toEqual([1, 36, 36, 43]);
    const decode = await decoder();
    const { data, n } = image(TICKET);
    expect(decode(data, n, n)).toBe(TICKET);
  });

  it('ảnh không có mã, mã ngược màu thì null', async () => {
    const decode = await decoder();
    expect(decode(new Uint8ClampedArray(200 * 200 * 4).fill(255), 200, 200)).toBeNull();
    // chỉ thử một chiều màu: đỡ nửa thời gian mỗi khung
    const { data, n } = image(TICKET, true);
    expect(decode(data, n, n)).toBeNull();
  });
});
