import { ApiError } from '@cinema/api-client';
import { createLoader } from './loader';

describe('createLoader', () => {
  it('lần gọi cuối thắng', async () => {
    const l = createLoader<string>();
    expect(l.state().status).toBe('loading');
    let resolveA!: (v: string) => void;
    let resolveB!: (v: string) => void;
    const a = l.run(() => new Promise((r) => (resolveA = r)));
    const b = l.run(() => new Promise((r) => (resolveB = r)));
    resolveB('B');
    await b;
    resolveA('A');
    await a;
    expect(l.state()).toEqual({ status: 'ready', value: 'B' });
  });

  it('lỗi thành ApiError', async () => {
    const l = createLoader<string>();
    await l.run(() => Promise.reject(new Error('x')));
    const s = l.state();
    expect(s.status).toBe('error');
    expect(s.status === 'error' && s.error).toBeInstanceOf(ApiError);
  });
});
