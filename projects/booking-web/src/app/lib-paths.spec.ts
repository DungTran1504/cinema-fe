import * as ui from '@cinema/ui';
import * as seatMap from '@cinema/seat-map';
import * as apiClient from '@cinema/api-client';
import * as realtime from '@cinema/realtime';

describe('workspace', () => {
  it('nối được 4 thư viện qua paths', () => {
    expect([ui, seatMap, apiClient, realtime].every((m) => typeof m === 'object')).toBe(true);
  });
});
