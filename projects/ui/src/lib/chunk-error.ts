/** Lỗi import() của Chrome, Firefox, Safari. */
const LOAD_FAILED = /dynamically imported module|importing a module script/i;

export function isChunkLoadError(error: unknown): boolean {
  return LOAD_FAILED.test(String(error));
}
