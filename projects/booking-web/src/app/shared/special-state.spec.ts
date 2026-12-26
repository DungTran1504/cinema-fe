import { specialText } from './special-state';

describe('specialText', () => {
  it('hết vé', () => {
    expect(specialText('soldout', { time: '19:30', movie: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1' })).toEqual({
      icon: 'ticket',
      title: 'Suất 19:30 đã hết vé',
      description: 'Hành Tinh Cuối Cùng · Mây Xanh Quận 1 không còn ghế trống ở suất này.',
    });
  });

  it('tạm ngưng: có tên rạp; chưa biết tên thì chữ chung', () => {
    const p = specialText('paused', { tenant: 'Rạp Mây Xanh' });
    expect(p.icon).toBe('store');
    expect(p.title).toBe('Rạp tạm ngưng bán vé online');
    expect(p.description).toBe('Rạp Mây Xanh đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.');
    expect(specialText('paused', {})).toEqual({ ...p, description: 'Rạp đang tạm dừng bán vé trên trang này. Bạn vẫn mua được vé tại quầy của rạp.' });
  });

  it('rạp bị khóa: quầy cũng ngừng bán nên không mời ra quầy', () => {
    const open = specialText('paused', { tenant: 'Rạp Mây Xanh' });
    expect(specialText('paused', { tenant: 'Rạp Mây Xanh', locked: true })).toEqual({ ...open, description: 'Rạp Mây Xanh đang tạm dừng bán vé trên trang này.' });
  });

  it('không tìm thấy rạp', () => {
    expect(specialText('notfound', {})).toEqual({
      icon: 'map-pin',
      title: 'Không tìm thấy rạp',
      description: 'Địa chỉ này không khớp với rạp nào. Kiểm tra lại tên rạp trong đường dẫn, ví dụ mayxanh.«tên-miền».',
    });
  });
});
