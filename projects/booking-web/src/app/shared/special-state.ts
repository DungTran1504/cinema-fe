import { IconName } from '@cinema/ui';

export type SpecialKind = 'soldout' | 'paused' | 'locked' | 'notfound';

interface Context {
  time?: string;
  movie?: string;
  cinemaName?: string;
  tenant?: string;
}

const COUNTER = 'đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.';

/** Chữ và biểu tượng màn 10 (theo d2-Special). Rạp bị khóa dùng chữ chung vì không có tên rạp. */
export function specialText(kind: SpecialKind, c: Context): { icon: IconName; title: string; description: string } {
  switch (kind) {
    case 'soldout':
      return { icon: 'ticket', title: `Suất ${c.time} đã hết vé`, description: `${c.movie} · ${c.cinemaName} không còn ghế trống ở suất này.` };
    case 'paused':
      if (c.tenant) return { icon: 'store', title: 'Rạp tạm ngưng bán vé online', description: `${c.tenant} ${COUNTER}` };
      return specialText('locked', c);
    case 'locked':
      return { icon: 'store', title: 'Rạp tạm ngưng bán vé online', description: `Rạp ${COUNTER}` };
    case 'notfound':
      return {
        icon: 'map-pin',
        title: 'Không tìm thấy rạp',
        description: 'Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền».',
      };
  }
}
