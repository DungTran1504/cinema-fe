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

/** Cách đưa ảnh vé vào máy. `direct` tải luôn; ba cách kia hiện ảnh trước, kèm nút tải, nút chia sẻ, hoặc không nút nào. */
export type SaveWay = 'direct' | 'download' | 'share' | 'hold';

/**
 * iPhone tải về thì ảnh nằm trong ứng dụng Tệp, chỉ bảng chia sẻ mới đưa được vào Ảnh.
 * Trang mở bên trong Zalo, Facebook, Telegram trên Android bấm tải không ra gì và cũng không báo lỗi.
 */
export function saveWay(ua: string, touch: { points: number; primary: boolean }, share: { any: boolean; file: boolean }): SaveWay {
  const apple = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && touch.points > 1);
  if (apple) return share.file ? 'share' : 'hold';
  if (/; wv\)|Version\/[\d.]+ Chrome\/|Zalo|FBA[NV]|Instagram|Line\//.test(ua)) return 'hold';
  // Telegram giả tên y hệt Chrome, chỉ lộ ở chỗ không có `navigator.share`.
  if (ua.includes('Android') && !share.any) return 'hold';
  return touch.primary ? 'download' : 'direct';
}

export interface TicketPicture {
  file: File;
  /** Địa chỉ `data:` để hiện ảnh, khỏi phải thu hồi như `blob:`. */
  src: string;
  alt: string;
  way: SaveWay;
}

/** Vé thành ảnh PNG nền trắng chữ đen (in hoặc đưa soát vé khi mất mạng). */
@Injectable({ providedIn: 'root' })
export class TicketImage {
  async make(d: TicketCardData, fileName: string): Promise<TicketPicture> {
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
    const file = new File([blob], fileName, { type: 'image/png' });
    const touch = { points: navigator.maxTouchPoints, primary: matchMedia('(pointer: coarse)').matches };
    const share = { any: typeof navigator.share === 'function', file: !!navigator.canShare?.({ files: [file] }) };
    const way = saveWay(navigator.userAgent, touch, share);
    return { file, way, src: canvas.toDataURL('image/png'), alt: `Ảnh vé ${d.code}, ghế ${d.seats.join(', ')}` };
  }

  download(file: File): void {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Có máy hỏi khách rồi mới đọc file: thu hồi sớm là tải hỏng.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** false: máy không mở được bảng chia sẻ. Khách tự đóng bảng thì không tính. */
  async share(file: File): Promise<boolean> {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      return (e as Error).name === 'AbortError';
    }
  }
}
