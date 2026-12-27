import { internalPath } from './internal-path';

describe('internalPath', () => {
  it('nhận đường dẫn trong trang', () => {
    for (const p of ['/', '/quay', '/quay?suat=s1', '/soat-ve?x=//a']) expect(internalPath(p)).toBe(p);
  });

  it('từ chối địa chỉ ngoài và chuỗi lạ', () => {
    const bad = ['', 'quay', 'https://x.y', 'javascript:alert(1)', '//x.y', '///x.y', '/\\x.y', '/quay\\..\\x', '\\\\x.y', '/\t/x.y', '/\n/x.y', '\t//x.y', ' //x.y', '/quay\u0000', '/\u007f/x'];
    for (const p of [...bad, undefined, null, ['/quay', '/soat-ve']]) expect(internalPath(p), JSON.stringify(p)).toBeNull();
  });

  it('không quay lại chính màn Đăng nhập', () => {
    for (const p of ['/dang-nhap', '/dang-nhap?tiep=%2Fquay']) expect(internalPath(p)).toBeNull();
  });

  it('không quay lại màn Đổi mật khẩu', () => {
    for (const p of ['/doi-mat-khau', '/doi-mat-khau?tiep=%2Fquay', '/doi-mat-khau#x']) expect(internalPath(p)).toBeNull();
  });
});
