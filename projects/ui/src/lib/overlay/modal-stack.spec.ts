import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActionsSlotDirective } from '../slots';
import { DialogComponent } from './dialog';
import { DrawerComponent } from './drawer';

@Component({
  imports: [DialogComponent, DrawerComponent, ActionsSlotDirective],
  template: `
    <button id="open" type="button">Mở</button>
    @if (drawer()) {
      <cb-drawer title="Đơn" (dismiss)="drawerCloses = drawerCloses + 1"><button id="refund" type="button">Hoàn tiền</button></cb-drawer>
    }
    @if (dialog()) {
      <cb-dialog title="Xác nhận" [dismissible]="dismissible()" [contained]="contained()" (dismiss)="dialogCloses = dialogCloses + 1">
        <button cbActions id="d1" type="button">Huỷ</button>
        <button cbActions id="d2" type="button">Đồng ý</button>
        @if (field()) {
          <input id="first" data-autofocus />
        }
        @if (late()) {
          <p id="late">Lỗi rồi</p>
        }
      </cb-dialog>
    }
  `,
})
class Host {
  drawer = signal(false);
  dialog = signal(false);
  dismissible = signal(true);
  contained = signal(false);
  late = signal(false);
  field = signal(false);
  drawerCloses = 0;
  dialogCloses = 0;
}

let f: ComponentFixture<Host>;
const q = (s: string) => f.nativeElement.querySelector(s) as HTMLElement;
const key = (k: string, shift = false) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));

function setup(set: (h: Host) => void) {
  f = TestBed.createComponent(Host);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  q('#open').focus();
  set(f.componentInstance);
  f.detectChanges();
}
afterEach(() => f?.destroy());

describe('Lớp phủ chồng nhau', () => {
  it('Esc chỉ đóng lớp trên cùng', () => {
    setup((h) => h.drawer.set(true));
    f.componentInstance.dialog.set(true);
    f.detectChanges();
    key('Escape');
    expect(f.componentInstance.dialogCloses).toBe(1);
    expect(f.componentInstance.drawerCloses).toBe(0);
  });

  it('hộp không đóng được nằm trên drawer: Esc không đóng drawer, focus ở lại trong hộp', () => {
    setup((h) => {
      h.drawer.set(true);
      h.dismissible.set(false);
    });
    f.componentInstance.dialog.set(true);
    f.detectChanges();
    key('Escape');
    expect(f.componentInstance.drawerCloses).toBe(0);
    expect(f.componentInstance.dialogCloses).toBe(0);
    expect(q('.cb-dialog').contains(document.activeElement)).toBe(true);
  });

  it('lớp contained không bẫy Tab', () => {
    setup((h) => {
      h.contained.set(true);
      h.dialog.set(true);
    });
    q('#d2').focus();
    key('Tab');
    expect(document.activeElement).toBe(q('#d2'));
  });

  it('Tab khi focus ở ngoài hộp thì kéo vào trong', () => {
    setup((h) => h.dialog.set(true));
    q('#open').focus();
    key('Tab');
    expect(q('.cb-dialog').contains(document.activeElement)).toBe(true);
  });

  it('ô data-autofocus trong thân nhận focus lúc thân đã hiện (trình duyệt không focus vào khối đang ẩn)', () => {
    let hidden: string | undefined;
    const seen = (e: FocusEvent) => {
      if ((e.target as HTMLElement).id === 'first') hidden = q('.cb-dialog__body').style.display;
    };
    document.addEventListener('focusin', seen);
    setup((h) => {
      h.field.set(true);
      h.dialog.set(true);
    });
    document.removeEventListener('focusin', seen);
    expect([hidden, document.activeElement?.id]).toEqual(['', 'first']);
  });

  it('nội dung thân xuất hiện sau khi mở vẫn hiện', async () => {
    setup((h) => h.dialog.set(true));
    await f.whenStable();
    const body = q('.cb-dialog__body');
    expect(body.style.display).toBe('none');
    f.componentInstance.late.set(true);
    f.detectChanges();
    await f.whenStable();
    await new Promise((r) => setTimeout(r));
    f.detectChanges();
    expect(q('#late')).not.toBeNull();
    expect(body.style.display).toBe('');
  });
});
