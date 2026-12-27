import '@angular/compiler';

// import() để trình biên dịch nạp xong trước: file này chạy trước cả TestBed.
const { STAFF_APP } = await import('@cinema/staff');
const { CINEMA_APP } = await import('./app/core/cinema-app');

/** Spec nào dùng SessionStore cũng cần; app thật khai ở app.config.ts. */
export default [{ provide: STAFF_APP, useValue: CINEMA_APP }];
