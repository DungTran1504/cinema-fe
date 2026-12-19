import { clampView, ensureVisible, fitScale, zoomAt } from './viewport';

describe('viewport', () => {
  it('fitScale chừa lề 96px cho cụm nút phóng', () => {
    expect(fitScale(390, { w: 600, h: 400 }, 560, 'customer')).toBeCloseTo((390 - 96) / 600);
    expect(fitScale(390, { w: 600, h: 400 }, 560, 'cashier')).toBeCloseTo(0.49);
  });

  it('fitScale trình vẽ không chừa lề', () => {
    expect(fitScale(390, { w: 600, h: 400 }, 560, 'editor')).toBeCloseTo(0.65);
  });

  it('fitScale vừa khung thì 1', () => {
    expect(fitScale(1440, { w: 600, h: 400 }, 560, 'customer')).toBe(1);
    expect(fitScale(390, { w: 0, h: 0 }, 560, 'customer')).toBe(1);
  });

  it('fitScale khung hẹp ≤ 240 không chừa lề', () => {
    expect(fitScale(200, { w: 400, h: 100 }, 560, 'customer')).toBeCloseTo(0.5);
  });

  it('fitScale theo chiều cao', () => {
    expect(fitScale(1440, { w: 600, h: 1120 }, 560, 'customer')).toBeCloseTo(0.5);
  });

  it('clampView canh giữa khi nhỏ hơn khung', () => {
    expect(clampView(1, 50, 0, { w: 300, h: 200 }, 400, 300)).toEqual({ k: 1, x: 50, y: 50 });
  });

  it('clampView kẹp khi lớn hơn khung', () => {
    const v = clampView(2, 10, -500, { w: 300, h: 200 }, 400, 300);
    expect(v.x).toBe(0);
    expect(v.y).toBe(-100);
  });

  it('zoomAt giữ điểm đứng yên', () => {
    const nat = { w: 400, h: 300 };
    const v = zoomAt({ k: 1, x: 0, y: 0 }, 2, 100, 100, 1, 3, nat, 400, 300);
    expect(v.k).toBe(2);
    expect((100 - v.x) / v.k).toBeCloseTo(100);
    expect((100 - v.y) / v.k).toBeCloseTo(100);
    expect(v.fit).toBe(false);
  });

  it('zoomAt kẹp trong [fitK, maxK]', () => {
    const nat = { w: 400, h: 300 };
    expect(zoomAt({ k: 1, x: 0, y: 0 }, 10, 0, 0, 1, 3, nat, 400, 300).k).toBe(3);
    const back = zoomAt({ k: 2, x: -100, y: -100 }, 0.2, 0, 0, 1, 3, nat, 400, 300);
    expect(back.k).toBe(1);
    expect(back.fit).toBe(true);
  });

  it('ensureVisible đẩy ghế vào khung', () => {
    const p = { x: 900, y: 10, w: 28, h: 28 };
    const v = ensureVisible({ k: 1, x: 0, y: 0 }, p, 400, 300, { w: 1000, h: 300 });
    const sx = p.x * v.k + v.x;
    expect(sx).toBeGreaterThanOrEqual(8);
    expect(sx + p.w * v.k).toBeLessThanOrEqual(400 - 8);
  });
});
