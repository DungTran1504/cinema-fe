import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { feedbackText, GateFeedback } from './feedback';

/** AudioContext giả: ghi lại từng tiếng đã xếp lịch. */
class FakeAudio extends EventTarget {
  static all: FakeAudio[] = [];
  static blocked = true;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 5;
  destination = {};
  tones: { hz: number; from: number; to: number }[] = [];
  constructor() {
    super();
    FakeAudio.all.push(this);
  }
  go(state: 'suspended' | 'running' | 'closed') {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  resume = vi.fn(async () => {
    if (!FakeAudio.blocked) this.go('running');
  });
  close = vi.fn(async () => this.go('closed'));
  createGain() {
    return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), value: 1 }, connect: vi.fn((x: unknown) => x) };
  }
  createOscillator() {
    const tone = { hz: 0, from: 0, to: 0 };
    this.tones.push(tone);
    return {
      type: 'sine',
      frequency: { set value(hz: number) { tone.hz = hz; } },
      connect: vi.fn((x: unknown) => x),
      start: (t: number) => (tone.from = t),
      stop: (t: number) => (tone.to = t),
    };
  }
}

function setup(o: { audio?: boolean; vibrate?: ((p: number[]) => boolean) | undefined; touch?: boolean } = {}) {
  FakeAudio.all = [];
  FakeAudio.blocked = false;
  vi.stubGlobal('AudioContext', o.audio === false ? undefined : FakeAudio);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(any-pointer: coarse)' && o.touch !== false }));
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: o.vibrate });
  const page = createEnvironmentInjector([GateFeedback], TestBed.inject(EnvironmentInjector));
  return { page, feedback: page.get(GateFeedback) };
}

describe('GateFeedback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('hợp lệ một tiếng cao, lỗi hai tiếng trầm; rung theo kết quả', async () => {
    const vibrate = vi.fn(() => true);
    const { feedback } = setup({ vibrate });
    feedback.unlock();
    await Promise.resolve();
    const [ctx] = FakeAudio.all;
    expect(feedback.play(true)).toEqual({ sound: true, vibrate: true });
    const ok = ctx.tones.splice(0);
    expect(feedback.play(false)).toEqual({ sound: true, vibrate: true });
    const bad = ctx.tones;
    expect([ok.length, bad.length]).toEqual([1, 2]);
    expect(Math.max(...bad.map((t) => t.hz))).toBeLessThan(ok[0].hz / 2);
    expect(bad[1].from).toBeGreaterThan(bad[0].to);
    for (const t of [...ok, ...bad]) expect(t.from >= 5 && t.to > t.from).toBe(true);
    expect(vibrate.mock.calls).toEqual([[[80]], [[120, 80, 120]]]);
  });

  it('chưa chạm thì không báo là đã phát, không để tiếng dồn lại', async () => {
    const { feedback } = setup();
    expect(feedback.locked()).toBe(true);
    expect(feedback.play(true)).toEqual({ sound: false, vibrate: false });
    FakeAudio.blocked = true;
    feedback.unlock();
    await Promise.resolve();
    const [ctx] = FakeAudio.all;
    expect(feedback.play(true).sound).toBe(false);
    expect(ctx.tones).toEqual([]);
    expect(feedback.locked()).toBe(true);
    // lần kêu bị lỡ cũng thử mở lại loa
    FakeAudio.blocked = false;
    expect(feedback.play(true).sound).toBe(false);
    await Promise.resolve();
    expect(feedback.locked()).toBe(false);
    expect(feedback.play(true).sound).toBe(true);
    expect(ctx.tones).toHaveLength(1);
  });

  it('máy tắt tiếng giữa chừng thì cần chạm lại; chạm nhiều lần chỉ một AudioContext', async () => {
    const { feedback } = setup();
    feedback.unlock();
    feedback.unlock();
    await Promise.resolve();
    expect([feedback.locked(), FakeAudio.all.length]).toEqual([false, 1]);
    FakeAudio.all[0].go('suspended');
    expect(feedback.locked()).toBe(true);
  });

  it('không có AudioContext, vibrate thì không ném lỗi', () => {
    const { feedback } = setup({ audio: false });
    expect(feedback.locked()).toBe(false);
    feedback.unlock();
    for (const ok of [true, false]) expect(feedback.play(ok)).toEqual({ sound: false, vibrate: false });
  });

  it('AudioContext, vibrate ném lỗi thì coi như không phát được', () => {
    const { feedback } = setup({ vibrate: () => { throw new Error('bị chặn'); } });
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('hết loa'); } });
    feedback.unlock();
    expect(feedback.play(false)).toEqual({ sound: false, vibrate: false });
  });

  it('vibrate trả false hoặc máy không cảm ứng thì không nói là đã rung', () => {
    expect(setup({ vibrate: () => false }).feedback.play(true).vibrate).toBe(false);
    const vibrate = vi.fn(() => true);
    expect(setup({ vibrate, touch: false }).feedback.play(true).vibrate).toBe(false);
    expect(setup({ vibrate }).feedback.play(true).vibrate).toBe(true);
  });

  it('rời trang thì trả lại loa', async () => {
    const { page, feedback } = setup();
    feedback.unlock();
    await Promise.resolve();
    page.destroy();
    expect(FakeAudio.all[0].close).toHaveBeenCalledTimes(1);
    expect(feedback.play(true).sound).toBe(false);
  });
});

describe('feedbackText', () => {
  const text = (sound: boolean, vibrate: boolean) => [true, false].map((ok) => feedbackText(ok, { sound, vibrate }));

  it('chỉ nói điều đã làm được', () => {
    expect(text(true, true)).toEqual(['Đã phát âm báo và rung', 'Đã phát âm báo lỗi và rung 2 lần']);
    expect(text(true, false)).toEqual(['Đã phát âm báo', 'Đã phát âm báo lỗi']);
    expect(text(false, true)).toEqual(['Đã rung', 'Đã rung 2 lần']);
    expect(text(false, false)).toEqual([null, null]);
  });
});
