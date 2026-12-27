import { InjectionToken } from '@angular/core';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_ACCEPT = TYPES.join(',');
/** Bằng giới hạn của server. */
const MAX_BYTES = 2 * 1024 * 1024;

export type ImageSize = (file: File) => Promise<{ w: number; h: number }>;

/** Ném lỗi khi trình duyệt không đọc được ảnh. */
export const imageSize: ImageSize = async (file) => {
  const bmp = await createImageBitmap(file);
  const size = { w: bmp.width, h: bmp.height };
  bmp.close();
  return size;
};

export const IMAGE_SIZE = new InjectionToken<ImageSize>('IMAGE_SIZE', { providedIn: 'root', factory: () => imageSize });

export interface ImageRule {
  minW: number;
  minH: number;
  /** Rộng chia cao; lệch thì chỉ nhắc `ratioNote`, không chặn. */
  ratio?: number;
  ratioNote?: string;
}
export const POSTER_RULE: ImageRule = { minW: 600, minH: 900, ratio: 2 / 3, ratioNote: 'Ảnh lệch tỉ lệ 2:3 nên sẽ bị cắt mép.' };
export const LOGO_RULE: ImageRule = { minW: 256, minH: 256 };

/** `error`: không tải lên được; `note`: vẫn tải lên, chỉ nhắc. */
export async function checkImage(file: File, size: ImageSize, { minW, minH, ratio, ratioNote }: ImageRule): Promise<{ error?: string; note?: string }> {
  if (!TYPES.includes(file.type)) return { error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' };
  if (file.size > MAX_BYTES) return { error: 'Ảnh nặng quá 2 MB. Bạn chọn ảnh nhẹ hơn nhé.' };
  try {
    const { w, h } = await size(file);
    if (w < minW || h < minH) return { error: `Ảnh này ${w} × ${h} px, cần tối thiểu ${minW} × ${minH} px.` };
    return ratio && Math.abs(w / h / ratio - 1) > 0.02 ? { note: ratioNote } : {};
  } catch {
    return { error: 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.' };
  }
}
