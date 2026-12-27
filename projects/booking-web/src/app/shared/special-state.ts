import { IconName } from '@cinema/ui';

export type SpecialKind = 'soldout' | 'paused' | 'notfound';

interface Context {
  time?: string;
  movie?: string;
  cinemaName?: string;
  tenant?: string;
  /** Biết chắc quầy vẫn bán. Rạp bị chủ nền tảng khóa thì quầy cũng ngừng. */
  counter?: boolean;
}

/** Chữ và biểu tượng màn 10 (theo d2-Special). Chưa biết tên rạp thì dùng chữ chung. */
export function specialText(kind: SpecialKind, c: Context): { icon: IconName; title: string; description: string } {
  switch (kind) {
    case 'soldout':
      return { icon: 'ticket', title: `Suất ${c.time} đã hết vé`, description: `${c.movie} · ${c.cinemaName} không còn ghế trống ở suất này.` };
    case 'paused':
      return { icon: 'store', title: 'Rạp tạm ngưng bán vé online', description: `${c.tenant || 'Rạp'} đang tạm dừng bán vé trên trang này.${c.counter ? ' Bạn vẫn mua được vé tại quầy của rạp.' : ''}` };
    case 'notfound':
      return {
        icon: 'map-pin',
        title: 'Không tìm thấy rạp',
        description: 'Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền».',
      };
  }
}
