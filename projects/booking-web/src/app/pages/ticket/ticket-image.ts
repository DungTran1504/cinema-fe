import { Injectable } from '@angular/core';
import { formatVND, qrModules, TicketCardData } from '@cinema/ui';

/** Các dòng chữ trên ảnh vé, bỏ dòng trống. */
export function ticketImageLines(d: TicketCardData): string[] {
  return [
    d.cinema + (d.cluster ? ' · ' + d.cluster : ''),
    d.movie + (d.rating ? ' · ' + d.rating : ''),
    d.format,
    'Ghế ' + d.seats.join(', '),
    d.date + ' · ' + d.time,
    d.room,
    'Tổng tiền ' + formatVND(d.total),
    ((d.pages ?? 0) > 1 ? 'Mã vé ' : 'Mã đơn ') + d.code,
  ].filter((l): l is string => !!l);
}

const W = 720;
const PAD = 48;
const QR_MAX = 480;
const FONT = '"Plus Jakarta Sans", sans-serif';
const TITLE = `700 34px ${FONT}`;
const BODY = `500 26px ${FONT}`;

/** Xuống dòng theo từ để chữ không bị bóp ngang; từ dài hơn bề rộng thì đứng riêng. */
export function wrapLine(text: string, max: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(' ').filter(Boolean)) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && measure(next) > max) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** Ô vuông của QR trong ảnh (lề 2 ô mỗi bên), canh giữa theo chiều ngang. */
export function ticketQrBox(modules: number): { cell: number; size: number; x: number } {
  const cell = Math.floor(QR_MAX / (modules + 4));
  const size = cell * (modules + 4);
  return { cell, size, x: Math.floor((W - size) / 2) };
}

/** Lưu vé thành ảnh PNG nền trắng chữ đen (in hoặc đưa soát vé khi mất mạng). */
@Injectable({ providedIn: 'root' })
export class TicketImage {
  async save(d: TicketCardData, fileName: string): Promise<void> {
    const lines = ticketImageLines(d);
    const text = lines.join(' ');
    await Promise.all([document.fonts.load(TITLE, text), document.fonts.load(BODY, text)]);
    await document.fonts.ready;

    const m = qrModules(d.qrValue ?? d.code);
    const { cell, size: qr, x: x0 } = ticketQrBox(m.length);
    const lineH = 44;
    const titleH = 56;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không vẽ được ảnh');
    ctx.font = TITLE;
    const title = wrapLine(lines[1], W - PAD * 2, (t) => ctx.measureText(t).width);
    const height = PAD + title.length * titleH + (lines.length - 1) * lineH + 16 + qr + PAD;
    // Đổi kích thước canvas sẽ đặt lại trạng thái ctx nên đặt màu/phông sau đó.
    canvas.width = W;
    canvas.height = height;
    // Ảnh luôn trắng/đen để máy quét đọc được QR, không theo màu giao diện.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, height);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';
    let y = PAD;
    lines.forEach((l, i) => {
      if (i === 1) {
        ctx.font = TITLE;
        for (const t of title) {
          ctx.fillText(t, PAD, y, W - PAD * 2);
          y += titleH;
        }
        return;
      }
      ctx.font = BODY;
      ctx.fillText(l, PAD, y, W - PAD * 2);
      y += lineH;
    });
    y += 16;
    m.forEach((row, r) => row.forEach((dark, c) => dark && ctx.fillRect(x0 + (c + 2) * cell, y + (r + 2) * cell, cell, cell)));

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Không tạo được ảnh');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
