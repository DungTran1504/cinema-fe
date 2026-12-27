import { isChunkLoadError } from './chunk-error';

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://localhost/chunk-A.js',
    'error loading dynamically imported module: http://localhost/chunk-A.js',
    'Importing a module script failed.',
  ])('không tải được mã (%s)', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it('lỗi mạng thường thì không', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch'))).toBe(false);
  });
});
