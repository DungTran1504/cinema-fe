import { Type } from '@angular/core';
import { HoldTimerComponent } from './hold-timer';
import { LiveIndicatorComponent } from './live-indicator';
import { SeatComponent } from './seat';
import { SeatLegendComponent } from './seat-legend';
import { SeatMapComponent } from './seat-map';
import { SummaryBarComponent } from './summary-bar';

// Sơ đồ có ~400 ghế: mỗi nhịp đồng hồ / pointermove không được kiểm lại cả cây.
describe('OnPush', () => {
  const all: Type<unknown>[] = [SeatComponent, SeatLegendComponent, SeatMapComponent, LiveIndicatorComponent, HoldTimerComponent, SummaryBarComponent];
  it('mọi component của seat-map dùng OnPush', () => {
    const notOnPush = all.filter((c) => !(c as unknown as { ɵcmp: { onPush: boolean } }).ɵcmp.onPush).map((c) => c.name);
    expect(notOnPush).toEqual([]);
  });
});
