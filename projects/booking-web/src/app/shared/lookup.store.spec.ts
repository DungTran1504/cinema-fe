import { OrderView } from '@cinema/api-client';
import { lastLookup, saveLookup } from './lookup.store';

const order = { id: 'o1', code: 'MA100001' } as OrderView;

describe('lookup.store', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('lưu rồi đọc lại', () => {
    expect(lastLookup()).toBeNull();
    saveLookup(order);
    expect(lastLookup()).toEqual(order);
  });

  it('JSON hỏng ⇒ null', () => {
    sessionStorage.setItem('cb-lookup', '{hỏng');
    expect(lastLookup()).toBeNull();
    sessionStorage.setItem('cb-lookup', JSON.stringify({ id: 'o1' }));
    expect(lastLookup()).toBeNull();
  });

  it('sessionStorage ném lỗi thì không ném', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => saveLookup(order)).not.toThrow();
    expect(lastLookup()).toBeNull();
  });
});
