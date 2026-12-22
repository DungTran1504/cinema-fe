import { enterAction, EnterContext, enterTarget } from './pos-keys';

const C: EnterContext = {
  repeat: false, dialog: false, view: 'selling', sinceDoneMs: 0, target: 'none', byKeyboard: false, hasQuery: false, payable: true,
};
const act = (p: Partial<EnterContext>) => enterAction({ ...C, ...p });

describe('enterAction', () => {
  it('hộp thoại đang mở thì để nút của hộp thoại nhận, kể cả phím lặp', () => {
    expect(act({ dialog: true })).toBe('native');
    expect(act({ dialog: true, repeat: true, view: 'done' })).toBe('native');
  });

  it('giữ phím thì bỏ qua', () => {
    expect(act({ repeat: true })).toBe('ignore');
    expect(act({ repeat: true, target: 'control', byKeyboard: true })).toBe('ignore');
    expect(act({ repeat: true, view: 'done', sinceDoneMs: 5000 })).toBe('ignore');
  });

  it('đi bằng mũi tên rồi Enter là chọn ghế', () => {
    expect(act({ target: 'control', byKeyboard: true })).toBe('native');
    expect(act({ target: 'control', byKeyboard: true, view: 'done', sinceDoneMs: 5000 })).toBe('native');
  });

  it('vừa bấm ghế bằng chuột rồi Enter là xác nhận', () => {
    expect(act({ target: 'control' })).toBe('confirm');
  });

  it('đã thanh toán: 600 ms đầu bỏ qua, sau đó mở đơn mới', () => {
    expect(act({ view: 'done', sinceDoneMs: 599 })).toBe('ignore');
    expect(act({ view: 'done', sinceDoneMs: 600 })).toBe('newOrder');
    expect(act({ view: 'done', sinceDoneMs: 600, target: 'search', hasQuery: true })).toBe('newOrder');
  });

  it('ô tìm có chữ thì chọn suất đầu, trống thì xác nhận', () => {
    expect(act({ target: 'search', hasQuery: true })).toBe('pickFirst');
    expect(act({ target: 'search', hasQuery: true, byKeyboard: true })).toBe('pickFirst');
    expect(act({ target: 'search' })).toBe('confirm');
    // chữ tìm còn đó nhưng con trỏ đã ở chỗ khác
    expect(act({ target: 'money', hasQuery: true })).toBe('confirm');
  });

  it('chưa trả đủ thì bỏ qua', () => {
    expect(act({ target: 'money', byKeyboard: true })).toBe('confirm');
    expect(act({ payable: false })).toBe('ignore');
    expect(act({ payable: false, target: 'money' })).toBe('ignore');
  });
});

describe('enterTarget', () => {
  it('ô tiền, ô tìm, điều khiển khác, ngoài mọi điều khiển', () => {
    const box = document.createElement('div');
    box.innerHTML = '<input class="money"><input class="search"><button><svg></svg></button><span tabindex="0"></span><p></p>';
    const $ = (s: string) => box.querySelector(s)!;
    const at = (t: EventTarget | null) => enterTarget(t, $('.money'), $('.search'));
    expect(['.money', '.search', 'button', 'svg', 'span', 'p'].map((s) => at($(s)))).toEqual(['money', 'search', 'control', 'control', 'control', 'none']);
    expect([at(document), at(null)]).toEqual(['none', 'none']);
    // ô tiền không có trên màn
    expect(enterTarget(null, undefined, $('.search'))).toBe('none');
  });
});
