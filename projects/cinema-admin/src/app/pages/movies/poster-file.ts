import { InjectionToken } from '@angular/core';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const POSTER_ACCEPT = TYPES.join(',');
/** Bằng giới hạn của server. */
const MAX_BYTES = 2 * 1024 * 1024;
const [MIN_W, MIN_H] = [600, 900];
const RATIO = 2 / 3;

export type ImageSize = (file: File) => Promise<{ w: number; h: number }>;

/** Ném lỗi khi trình duyệt không đọc được ảnh. */
export const imageSize: ImageSize = async (file) => {
  const bmp = await createImageBitmap(file);
  const size = { w: bmp.width, h: bmp.height };
  bmp.close();
  return size;
};

export const IMAGE_SIZE = new InjectionToken<ImageSize>('IMAGE_SIZE', { providedIn: 'root', factory: () => imageSize });

/** `error`: không tải lên được; `note`: vẫn tải lên, chỉ nhắc. */
export async function checkPoster(file: File, size: ImageSize): Promise<{ error?: string; note?: string }> {
  if (!TYPES.includes(file.type)) return { error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' };
  if (file.size > MAX_BYTES) return { error: 'Ảnh nặng quá 2 MB. Bạn chọn ảnh nhẹ hơn nhé.' };
  try {
    const { w, h } = await size(file);
    if (w < MIN_W || h < MIN_H) return { error: `Ảnh này ${w} × ${h} px, cần tối thiểu ${MIN_W} × ${MIN_H} px.` };
    return Math.abs(w / h / RATIO - 1) > 0.02 ? { note: 'Ảnh lệch tỉ lệ 2:3 nên sẽ bị cắt mép.' } : {};
  } catch {
    return { error: 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.' };
  }
}
