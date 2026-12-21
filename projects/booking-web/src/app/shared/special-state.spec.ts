import { specialText } from './special-state';

describe('specialText', () => {
  it('hết vé', () => {
    expect(specialText('soldout', { time: '19:30', movie: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1' })).toEqual({
      icon: 'ticket',
      title: 'Suất 19:30 đã hết vé',
      description: 'Hành Tinh Cuối Cùng · Mây Xanh Quận 1 không còn ghế trống ở suất này.',
    });
  });

  it('tạm ngưng: có tên rạp, thiếu tên thì như rạp bị khóa', () => {
    const p = specialText('paused', { tenant: 'Rạp Mây Xanh' });
    expect(p.icon).toBe('store');
    expect(p.title).toBe('Rạp tạm ngưng bán vé online');
    expect(p.description).toBe('Rạp Mây Xanh đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.');
    expect(specialText('paused', {})).toEqual(specialText('locked', {}));
  });

  it('rạp bị khóa', () => {
    expect(specialText('locked', {})).toEqual({
      icon: 'store',
      title: 'Rạp tạm ngưng bán vé online',
      description: 'Rạp đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.',
    });
  });

  it('không tìm thấy rạp', () => {
    expect(specialText('notfound', {})).toEqual({
      icon: 'map-pin',
      title: 'Không tìm thấy rạp',
      description: 'Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền».',
    });
  });
});
