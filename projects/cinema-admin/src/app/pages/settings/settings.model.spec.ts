import { contrast, deriveBrand } from '@cinema/ui';
import { rapSettings } from './settings.fixture';
import { applied, brandReport, holdOptions, parseHex, parseSeats, PRESETS, rebaseDraft, sameColor, sameDraft, shopHost, toDraft, toSettingsInput } from './settings.model';

const RULE = 'Mã màu gồm 6 ký tự 0–9, A–F';
const aa = (ratio: string) => `Chữ trên nút đạt ${ratio} : 1, đủ chuẩn AA.`;
const on = (ground: 'nền sáng' | 'nền tối' | 'cả nền sáng và nền tối', hex: string) => ` Ở ${ground}, nút được chỉnh thành ${hex} để đọc rõ.`;

describe('brandReport', () => {
  it('sáu màu gợi ý như bản thiết kế', () => {
    expect(PRESETS.map((p) => [p.hex, p.label])).toEqual([
      ['2f80ed', 'Xanh dương'], ['f2542d', 'Cam đỏ'], ['12a594', 'Xanh ngọc'], ['8e4ec6', 'Tím'], ['e5484d', 'Đỏ'], ['f5d90a', 'Vàng chanh'],
    ]);
  });

  it.each([
    ['2f80ed', aa('4,6') + on('cả nền sáng và nền tối', '#2073df')],
    ['f2542d', aa('4,6') + on('cả nền sáng và nền tối', '#d93b0c')],
    ['12a594', aa('5,9') + on('nền sáng', '#009f8e')],
    ['8e4ec6', aa('5,2')],
    ['e5484d', aa('4,5') + on('cả nền sáng và nền tối', '#d83b43')],
    ['f5d90a', aa('5,8') + on('nền sáng', '#a08d00')],
  ])('màu gợi ý %s', (hex, want) => {
    expect(brandReport(hex)).toEqual({ text: want });
  });

  it('mỗi nền chỉnh một màu: tỉ lệ là số thấp hơn của hai nền, nói cả màu ở trang bán vé nền tối', () => {
    // riêng nền sáng đạt 20,7 : 1
    expect(brandReport('000000')).toEqual({ text: aa('4,5') + on('nền sáng', '#020202') + on('nền tối', '#7a7a7a') });
    expect(brandReport('0000ff')).toEqual({ text: aa('4,6') + on('nền tối', '#3670ff') });
  });

  it('có dấu # và chữ hoa cũng như nhau', () => {
    expect([brandReport('#2F80ED'), brandReport('2F80ED')]).toEqual(Array(2).fill({ text: aa('4,6') + on('cả nền sáng và nền tối', '#2073df') }));
  });

  it.each(['2f8', '#2f8', '', '2f80e', '2f80edd', 'xanh12', 'rgb(47'])('%j: báo lỗi', (hex) => {
    expect(brandReport(hex)).toEqual({ error: RULE });
  });

  it('nói đủ chuẩn thì ở cả hai nền chữ trên nút đều từ 4,5 : 1', () => {
    for (const hex of [...PRESETS.map((p) => p.hex), '000000', 'ffffff', '808080', 'f8f8f8', '00ff00']) {
      expect(brandReport(hex).text, hex).toContain('đủ chuẩn AA');
      for (const t of ['dark', 'light'] as const) {
        const b = deriveBrand(`#${hex}`, t);
        expect(contrast(b['on-brand'], b.brand), `${hex} ${t}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('parseHex', () => {
  it.each([
    ['2f80ed', '2f80ed'], ['#2f8', '2f8'], ['2F80ED', '2F80ED'], [' #2F80ED \n', '2F80ED'], ['2f 80 ed', '2f80ed'], ['color: #2f80ed;', '2f80ed'],
    ['2f80eda', '2f80ed'], ['#2f80edff', '2f80ed'], ['', ''],
  ])('%j ⇒ %j', (text, want) => {
    expect(parseHex(text)).toBe(want);
  });

  it.each(['rgb(47, 128, 237)', 'xanh dương', 'Màu cam'])('%j: không đoán ra một màu', (text) => {
    expect(brandReport(parseHex(text)).error).toBe(RULE);
  });
});

describe('shopHost', () => {
  it.each([
    ['admin.rapchieu.vn', 'may-xanh.rapchieu.vn'],
    ['localhost:4201', 'may-xanh.localhost:4200'],
    ['admin.localhost:4201', 'may-xanh.localhost:4200'],
    ['admin.rapchieu.vn:8443', 'may-xanh.rapchieu.vn:8443'],
    ['127.0.0.1:4201', 'may-xanh'],
    ['quan-tri.vn', 'may-xanh'],
  ])('%s ⇒ %s', (host, want) => {
    expect(shopHost('may-xanh', host)).toBe(want);
  });
});

describe('holdOptions', () => {
  it.each([[10, [5, 7, 10, 15]], [12, [5, 7, 10, 12, 15]], [20, [5, 7, 10, 15, 20]]])('đang lưu %i phút', (current, want) => {
    expect(holdOptions(current)).toEqual(want);
  });
});

describe('parseSeats', () => {
  it.each<[string, number | null]>([
    ['1', 1], ['10', 10], [' 8 ', 8], ['08', 8], ['0', null], ['11', null], ['', null], ['  ', null], ['tám', null], ['8.5', null], ['-3', null], ['1e1', null], ['100', null],
  ])('%j ⇒ %j', (text, want) => {
    expect(parseSeats(text)).toBe(want);
  });
});

describe('bản đang sửa', () => {
  const saved = rapSettings();
  const draft = (over = {}) => ({ ...toDraft(saved), ...over });

  it('toDraft: màu không có dấu #, giữ kiểu chữ; rạp chưa có màu là trống', () => {
    expect(toDraft(rapSettings({ brandColor: '#2F80ED', logoUrl: '/l' }))).toEqual({ logoUrl: '/l', color: '2F80ED', holdMinutes: 10, seats: '8', online: true });
    expect(toDraft(rapSettings({ brandColor: null })).color).toBe('');
  });

  it('sameColor không kể chữ hoa', () => {
    expect([sameColor('2F80ED', '2f80ed'), sameColor('', ''), sameColor('2f80ed', '2f80ee'), sameColor('', '2f80ed')]).toEqual([true, true, false, false]);
  });

  it('đổi rồi trả lại như cũ thì hết khác', () => {
    expect([draft(), draft({ color: '2F80ED' }), draft({ seats: '08 ' })].map((d) => sameDraft(d, draft()))).toEqual([true, true, true]);
    const others = [{ color: '2f8' }, { color: '' }, { seats: '' }, { seats: '9' }, { holdMinutes: 15 }, { online: false }, { logoUrl: '/l' }];
    expect(others.map((o) => sameDraft(draft(o), draft()))).toEqual(others.map(() => false));
  });

  it('toSettingsInput: gửi đủ bốn ô, không có cờ bán online khi chưa gạt', () => {
    expect(toSettingsInput(saved, draft({ color: 'F2542D', seats: ' 06' }))).toEqual({ logoUrl: null, brandColor: '#f2542d', holdMinutes: 10, maxSeatsPerHold: 6 });
    expect('onlineSalesEnabled' in toSettingsInput(saved, draft({ color: 'f2542d' }))).toBe(false);
    const paused = rapSettings({ onlineSalesEnabled: false });
    expect('onlineSalesEnabled' in toSettingsInput(paused, { ...toDraft(paused), seats: '6' })).toBe(false);
  });

  it('toSettingsInput: gạt khác bản đang lưu thì gửi cờ', () => {
    expect(toSettingsInput(saved, draft({ online: false })).onlineSalesEnabled).toBe(false);
    const paused = rapSettings({ onlineSalesEnabled: false });
    expect(toSettingsInput(paused, { ...toDraft(paused), online: true }).onlineSalesEnabled).toBe(true);
  });

  it('toSettingsInput: rạp chưa có màu thì vẫn là null; màu không đổi thì gửi y nguyên bản đang lưu', () => {
    const none = rapSettings({ brandColor: null });
    expect(toSettingsInput(none, { ...toDraft(none), holdMinutes: 15 }).brandColor).toBeNull();
    const upper = rapSettings({ brandColor: '#2F80ED' });
    expect(toSettingsInput(upper, { ...toDraft(upper), color: '2f80ed' }).brandColor).toBe('#2F80ED');
  });

  it('rebaseDraft: ô chưa đụng tới theo bản mới, ô đã đổi thì giữ', () => {
    const now = rapSettings({ logoUrl: '/moi', brandColor: '#12a594', holdMinutes: 7, maxSeatsPerHold: 4, onlineSalesEnabled: false });
    expect(rebaseDraft(draft({ color: 'f2542d' }), saved, now)).toEqual({ logoUrl: '/moi', color: 'f2542d', holdMinutes: 7, seats: '4', online: false });
    expect(rebaseDraft(draft({ online: false, seats: '3', holdMinutes: 15, logoUrl: '/cua-toi' }), saved, rapSettings({ brandColor: null }))).toEqual({
      logoUrl: '/cua-toi', color: '', holdMinutes: 15, seats: '3', online: false,
    });
  });

  it('rebaseDraft: ô mà lần gửi chưa rõ kết quả đã đổi thì giữ theo màn, ô khác theo bản mới', () => {
    const lost = draft({ color: 'f2542d', seats: '6' });
    const now = rapSettings({ brandColor: '#f2542d', maxSeatsPerHold: 6, holdMinutes: 7, onlineSalesEnabled: false });
    expect(rebaseDraft(draft(), saved, now, lost)).toEqual({ logoUrl: null, color: '2f80ed', holdMinutes: 7, seats: '8', online: false });
  });

  it('applied: đối chiếu từng trường đã gửi, cờ không gửi thì không xét', () => {
    const sent = toSettingsInput(saved, draft({ color: 'f2542d' }));
    const now = rapSettings({ brandColor: '#f2542d', onlineSalesEnabled: false });
    expect(applied(now, sent)).toBe(true);
    expect([{ brandColor: '#2f80ed' }, { logoUrl: '/x' }, { holdMinutes: 5 }, { maxSeatsPerHold: 1 }].map((o) => applied({ ...now, ...o }, sent))).toEqual([false, false, false, false]);
    expect(applied(now, { ...sent, onlineSalesEnabled: true })).toBe(false);
  });
});
