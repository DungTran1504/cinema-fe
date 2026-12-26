import { shopHost } from './shop-host';

describe('shopHost', () => {
  it.each([
    ['admin.rapchieu.vn', 'may-xanh.rapchieu.vn'],
    ['localhost:4201', 'may-xanh.localhost:4200'],
    ['admin.localhost:4201', 'may-xanh.localhost:4200'],
    ['admin.rapchieu.vn:8443', 'may-xanh.rapchieu.vn:8443'],
    ['127.0.0.1:4201', 'may-xanh'],
    ['quan-tri.vn', 'may-xanh'],
    ['admin.x.vn', 'may-xanh.x.vn'],
    ['platform.x.vn', 'may-xanh.x.vn'],
    ['platform.cinema.localhost:8088', 'may-xanh.cinema.localhost:8088'],
    ['localhost:4202', 'may-xanh.localhost:4200'],
    ['platform.localhost:4202', 'may-xanh.localhost:4200'],
    ['localhost:4203', 'may-xanh'],
    ['platforms.x.vn', 'may-xanh'],
  ])('%s ⇒ %s', (host, want) => {
    expect(shopHost('may-xanh', host)).toBe(want);
  });
});
