import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UnsavedChanges } from './unsaved-changes';
import { UnsavedDialogComponent } from './unsaved-dialog';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function setup() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const unsaved = TestBed.inject(UnsavedChanges);
  unsaved.track(signal(true), TestBed.inject(DestroyRef), signal('Bảng giá chưa lưu.'));
  const f = TestBed.createComponent(UnsavedDialogComponent);
  const root = f.nativeElement as HTMLElement;
  document.body.appendChild(root);
  await f.whenStable();
  const ask = async () => {
    const leave = unsaved.confirm();
    await f.whenStable();
    return { leave };
  };
  const press = (label: string) => [...root.querySelectorAll('button')].find((b) => text(b) === label)!.click();
  return { f, root, ask, press };
}

describe('UnsavedDialogComponent', () => {
  afterEach(() => document.body.replaceChildren());

  it('không hỏi thì không có gì; hỏi thì nói chỗ chưa lưu, focus Ở lại', async () => {
    const { root, ask } = await setup();
    expect(root.querySelector('.cb-dialog')).toBeNull();
    await ask();
    expect(text(root.querySelector('.cb-dialog__title'))).toBe('Bạn có thay đổi chưa lưu');
    expect(text(root.querySelector('.cb-dialog__desc'))).toBe('Bảng giá chưa lưu. Rời trang này thì mất các thay đổi vừa làm.');
    expect(text(document.activeElement)).toBe('Ở lại');
  });

  it('Ở lại và Esc thì không rời, Rời trang thì rời; trả lời xong hộp đóng', async () => {
    const { f, root, ask, press } = await setup();
    for (const [act, want] of [
      [() => press('Ở lại'), false],
      [() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), false],
      [() => press('Rời trang'), true],
    ] as [() => void, boolean][]) {
      const { leave } = await ask();
      act();
      expect(await leave).toBe(want);
      await f.whenStable();
      expect(root.querySelector('.cb-dialog')).toBeNull();
    }
  });
});
