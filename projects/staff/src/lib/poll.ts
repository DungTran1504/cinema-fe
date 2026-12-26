/** Gọi fn mỗi ms khi tab đang hiện; tab ẩn thì dừng, hiện lại gọi ngay. Không gọi lần đầu. Trả về hàm dừng. */
export function pollWhileVisible(fn: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => (timer = setInterval(fn, ms));
  const pause = () => {
    clearInterval(timer);
    timer = undefined;
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') pause();
    else if (timer === undefined) {
      start();
      fn();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (document.visibilityState !== 'hidden') start();
  return () => {
    pause();
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
