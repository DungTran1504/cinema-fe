import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';

/** Đọc mã QR trong ảnh RGBA; không thấy thì null. */
export type QrDecode = (data: Uint8ClampedArray, width: number, height: number) => string | null;
export type CameraState = 'starting' | 'on' | 'denied' | 'none' | 'insecure' | 'error';

const SIZE = 480;
const EVERY_MS = 120;
const LOAD_MS = 15_000;
const CAMERA: MediaStreamConstraints = { video: { facingMode: { ideal: 'environment' } }, audio: false };
const REASONS: Record<string, CameraState> = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none' };

/** Hàm tải bộ giải mã, chỉ gọi khi mở camera; lỗi thì lần mở sau tải lại. */
export const QR_DECODER = new InjectionToken<() => Promise<QrDecode>>('QR_DECODER', {
  providedIn: 'root',
  factory: () => async () => {
    const { default: jsQR } = await import('jsqr');
    return (data, width, height) => jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  },
});

/** Một lượt mở camera. Tắt hay mở lại thì lượt cũ thôi là `run`, phần còn dở của nó tự dừng. */
interface Run {
  stream?: MediaStream;
  timer?: ReturnType<typeof setTimeout>;
}

class CameraFailure extends Error {
  constructor(readonly state: CameraState) {
    super(state);
  }
}

/** Camera quét QR liên tục, tự tắt khi tab ẩn. Cung cấp ở trang. */
@Injectable()
export class QrScanner {
  private readonly loadDecoder = inject(QR_DECODER);
  private readonly destroyRef = inject(DestroyRef);
  private readonly stateSig = signal<CameraState>('starting');
  /** 'on' khi camera đã phát và bộ giải mã đã tải xong. */
  readonly state = this.stateSig.asReadonly();

  private target?: { video: HTMLVideoElement; onSeen: (text: string) => void };
  private run?: Run;
  private asking: Promise<unknown> = Promise.resolve();

  constructor() {
    this.destroyRef.onDestroy(() => this.stop());
  }

  /** Mở camera; đang mở thì mở lại từ đầu. Xong hay lỗi đều xem ở `state`. */
  start(video: HTMLVideoElement, onSeen: (text: string) => void): Promise<void> {
    this.stop();
    if (this.destroyRef.destroyed) return Promise.resolve();
    this.target = { video, onSeen };
    document.addEventListener('visibilitychange', this.onVisibility);
    return document.visibilityState === 'hidden' ? Promise.resolve() : this.open();
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.close('starting');
    this.target = undefined;
  }

  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') this.close('starting');
    else if (!this.run) void this.open();
  };

  private async open(): Promise<void> {
    const { video } = this.target!;
    const run: Run = (this.run = {});
    this.stateSig.set('starting');
    try {
      const [stream, decode] = await Promise.all([this.camera(run), this.decoder()]);
      if (this.run !== run) return;
      video.srcObject = stream;
      await video.play();
      if (this.run !== run) return;
      this.read(run, decode);
      this.stateSig.set('on');
    } catch (e) {
      if (this.run === run) this.close(e instanceof CameraFailure ? e.state : 'error');
    }
  }

  private close(state: CameraState): void {
    const run = this.run;
    this.run = undefined;
    clearTimeout(run?.timer);
    if (run?.stream) release(run.stream);
    if (this.target) this.target.video.srcObject = null;
    this.stateSig.set(state);
  }

  /** Chờ lần xin trước có kết quả rồi mới xin: không mở hai camera, không hỏi quyền hai lần. */
  private camera(run: Run): Promise<MediaStream> {
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!media) throw new CameraFailure('insecure');
    const ask = this.asking.then(async () => {
      if (this.run !== run) throw new CameraFailure('starting');
      const stream = await media.getUserMedia(CAMERA).catch((e: { name?: string }) => {
        throw new CameraFailure(REASONS[e.name ?? ''] ?? 'error');
      });
      if (this.run !== run) {
        release(stream);
        throw new CameraFailure('starting');
      }
      // Rút camera, thu quyền giữa chừng.
      for (const t of stream.getTracks()) t.addEventListener('ended', () => this.run === run && this.close('error'));
      return (run.stream = stream);
    });
    this.asking = ask.catch(() => undefined);
    return ask;
  }

  private async decoder(): Promise<QrDecode> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new CameraFailure('error')), LOAD_MS)));
    try {
      return await Promise.race([this.loadDecoder(), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  private read(run: Run, decode: QrDecode): void {
    const { video, onSeen } = this.target!;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new CameraFailure('error');
    const tick = () => {
      let text: string | null = null;
      try {
        text = scan(video, ctx, decode);
      } catch {
        // khung hỏng: đọc khung sau
      }
      run.timer = setTimeout(tick, EVERY_MS);
      if (text) onSeen(text);
    };
    run.timer = setTimeout(tick, EVERY_MS);
  }
}

const release = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

/** Đọc hình vuông giữa khung hình. */
function scan(video: HTMLVideoElement, ctx: CanvasRenderingContext2D, decode: QrDecode): string | null {
  const { videoWidth: w, videoHeight: h } = video;
  const side = Math.min(w, h);
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !side) return null;
  ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return decode(ctx.getImageData(0, 0, SIZE, SIZE).data, SIZE, SIZE);
}
