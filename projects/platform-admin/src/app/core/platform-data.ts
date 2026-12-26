import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError, PlatformApi, PlatformOverview } from '@cinema/api-client';
import { LiveData, loadFailure, LoadFailure } from '@cinema/staff';
import { firstValueFrom } from 'rxjs';

const EVERY_MS = 60_000;
/** Hơn một nhịp cộng thời gian chờ trả lời. */
const FRESH_MS = 90_000;

/** Chỉ nhận trang web: địa chỉ do server đưa. */
function webUrl(url: string | undefined): string | null {
  return url && URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) ? url : null;
}

/** Số liệu tổng quan, một lượt hỏi cho cả khung và các trang con. PlatformShell cung cấp. */
@Injectable()
export class PlatformData {
  private readonly api = inject(PlatformApi);
  // Giờ máy, không phải `live.at`: giờ server chỉ đo được sau lời trả lời đầu tiên.
  private readonly asked = signal(0);
  private readonly answered = signal(0);

  readonly live = new LiveData<PlatformOverview>(async () => {
    this.asked.set(Date.now());
    const o = await firstValueFrom(this.api.overview());
    this.answered.set(Date.now());
    return o;
  }, EVERY_MS);

  /** Bản đủ mới để nói về lúc này. Mất mạng, hoặc mở lại tab đã ẩn lâu mà chưa hỏi xong thì trống, dù `live.data()` còn bản cũ. */
  readonly fresh = computed(() => (this.live.status() === 'ready' && this.asked() - this.answered() < FRESH_MS ? this.live.data() : undefined));
  /** Trang nút vặn sự cố; null khi đang tắt hẳn. */
  readonly chaosUrl = computed(() => webUrl(this.live.data()?.chaos?.url));

  constructor() {
    this.live.open('overview');
  }
}

/** Như `loadFailure`, riêng câu 403 của nó viết cho nhân viên rạp. */
export function platformFailure(e: ApiError | undefined, what: string): LoadFailure {
  const f = loadFailure(e, what);
  return f.kind === 'forbidden' ? { ...f, description: `Tài khoản này không xem được ${what}. Bạn đăng nhập bằng tài khoản chủ nền tảng nhé.` } : f;
}
