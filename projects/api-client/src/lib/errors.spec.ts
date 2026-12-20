import { HttpErrorResponse } from '@angular/common/http';
import { ApiError, toApiError } from './errors';

describe('toApiError', () => {
  it('body lỗi của backend', () => {
    const e = toApiError(
      new HttpErrorResponse({ status: 409, error: { code: 'SEAT_UNAVAILABLE', message: 'Ghế vừa có người khác chọn', details: { seatIds: ['s1'] } } }),
    );
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(409);
    expect(e.code).toBe('SEAT_UNAVAILABLE');
    expect(e.message).toBe('Ghế vừa có người khác chọn');
    expect(e.details['seatIds']).toEqual(['s1']);
  });

  it('mất mạng', () => {
    const e = toApiError(new HttpErrorResponse({ status: 0 }));
    expect(e.code).toBe('NETWORK');
    expect(e.message).toBe('Mất kết nối mạng. Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.');
  });

  it('body không phải JSON', () => {
    const e = toApiError(new HttpErrorResponse({ status: 502, error: '<html>Bad gateway</html>' }));
    expect(e.code).toBe('HTTP_502');
    expect(e.message).toBe('Có lỗi xảy ra phía chúng tôi. Bạn thử lại sau ít phút nhé.');
    expect(e.details).toEqual({});
  });

  it('lỗi khác', () => {
    expect(toApiError(new Error('x')).code).toBe('UNKNOWN');
  });
});
