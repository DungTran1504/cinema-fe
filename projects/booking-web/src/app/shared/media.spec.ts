import { TestBed } from '@angular/core/testing';
import { mediaSignal } from './media';

describe('mediaSignal', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('không có matchMedia thì false', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(TestBed.runInInjectionContext(() => mediaSignal('(min-width: 960px)'))()).toBe(false);
  });

  it('nghe change', () => {
    let handler: ((e: { matches: boolean }) => void) | undefined;
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: (_: string, h: typeof handler) => (handler = h), removeEventListener: () => undefined }));
    const s = TestBed.runInInjectionContext(() => mediaSignal('(min-width: 960px)'));
    expect(s()).toBe(false);
    handler!({ matches: true });
    expect(s()).toBe(true);
  });
});
