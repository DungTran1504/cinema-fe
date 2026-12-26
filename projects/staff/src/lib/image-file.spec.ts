import { checkImage, ImageSize, LOGO_RULE, POSTER_RULE } from './image-file';

const MB = 1024 * 1024;
const file = (type: string, bytes = 1000) => new File([new Uint8Array(bytes)], 'a', { type });
const is = (w: number, h: number) => vi.fn(async () => ({ w, h }));
const NOTE = 'Ảnh lệch tỉ lệ 2:3 nên sẽ bị cắt mép.';
const checkPoster = (f: File, size: ImageSize) => checkImage(f, size, POSTER_RULE);

describe('checkImage · POSTER_RULE', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('nhận %s đủ cỡ, đúng tỉ lệ', async (type) => {
    expect(await checkPoster(file(type), is(600, 900))).toEqual({});
  });

  it.each(['image/gif', 'image/svg+xml', 'application/pdf', ''])('không nhận loại "%s", khỏi đo', async (type) => {
    const size = is(600, 900);
    expect(await checkPoster(file(type), size)).toEqual({ error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' });
    expect(size).not.toHaveBeenCalled();
  });

  it('nặng quá 2 MB; vừa đúng 2 MB thì nhận', async () => {
    const size = is(600, 900);
    expect(await checkPoster(file('image/png', 2 * MB + 1), size)).toEqual({ error: 'Ảnh nặng quá 2 MB. Bạn chọn ảnh nhẹ hơn nhé.' });
    expect(size).not.toHaveBeenCalled();
    expect(await checkPoster(file('image/png', 2 * MB), size)).toEqual({});
  });

  it.each([[599, 900], [600, 899], [300, 400], [900, 600]])('%i × %i thì nhỏ quá', async (w, h) => {
    expect(await checkPoster(file('image/png'), is(w, h))).toEqual({ error: `Ảnh này ${w} × ${h} px, cần tối thiểu 600 × 900 px.` });
  });

  it('không đọc được', async () => {
    const size = vi.fn(async () => Promise.reject(new Error('x')));
    expect(await checkPoster(file('image/jpeg'), size)).toEqual({ error: 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.' });
  });

  it('lệch tỉ lệ 2:3 quá 2% thì nhắc, không chặn', async () => {
    const note = async (w: number, h: number) => (await checkPoster(file('image/webp'), is(w, h))).note;
    expect(await note(1000, 1500)).toBeUndefined();
    expect(await note(1019, 1500)).toBeUndefined();
    expect(await note(981, 1500)).toBeUndefined();
    expect(await note(1021, 1500)).toBe(NOTE);
    expect(await note(979, 1500)).toBe(NOTE);
    expect(await checkPoster(file('image/webp'), is(1200, 1200))).toEqual({ note: NOTE });
  });
});

describe('checkImage · LOGO_RULE', () => {
  it.each([[256, 256], [1200, 256], [256, 2000]])('%i × %i thì nhận, không nhắc tỉ lệ', async (w, h) => {
    expect(await checkImage(file('image/png'), is(w, h), LOGO_RULE)).toEqual({});
  });

  it.each([[255, 256], [256, 255]])('%i × %i thì nhỏ quá', async (w, h) => {
    expect(await checkImage(file('image/webp'), is(w, h), LOGO_RULE)).toEqual({ error: `Ảnh này ${w} × ${h} px, cần tối thiểu 256 × 256 px.` });
  });

  it('SVG, và SVG đổi đuôi thành .png (trình duyệt không giải mã được)', async () => {
    const size = is(512, 512);
    expect(await checkImage(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }), size, LOGO_RULE)).toEqual({ error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' });
    expect(size).not.toHaveBeenCalled();
    const broken = vi.fn(async () => Promise.reject(new DOMException('The source image could not be decoded.')));
    expect(await checkImage(new File(['<svg/>'], 'logo.png', { type: 'image/png' }), broken, LOGO_RULE)).toEqual({ error: 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.' });
  });
});
