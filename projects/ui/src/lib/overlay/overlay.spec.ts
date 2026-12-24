import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActionsSlotDirective, FooterSlotDirective } from '../slots';
import { BottomSheetComponent } from './bottom-sheet';
import { DialogComponent } from './dialog';
import { DrawerComponent } from './drawer';

@Component({
  imports: [DialogComponent, DrawerComponent, BottomSheetComponent, ActionsSlotDirective, FooterSlotDirective],
  template: `
    <button id="open" type="button">Mở</button>
    @if (open()) {
      <cb-dialog [tone]="tone()" title="Hết thời gian giữ ghế" description="Ghế đã được nhả." [dismissible]="dismissible()" [backdropDismiss]="backdropDismiss()" [contained]="contained()" (dismiss)="closes = closes + 1">
        <button cbActions id="a1" type="button">Để sau</button>
        <button cbActions id="a2" type="button">Chọn lại</button>
      </cb-dialog>
    }
    @if (two()) {
      <cb-dialog title="Hộp thứ hai" [contained]="true" />
    }
    @if (drawer()) {
      <cb-drawer title="Đơn MX7K2Q9P" (dismiss)="closes = closes + 1"><p>Chi tiết</p></cb-drawer>
    }
    @if (sheet()) {
      <cb-bottom-sheet title="Nhập mã tay" [contained]="true"><p>Nội dung</p><button cbFooter type="button">Kiểm tra</button></cb-bottom-sheet>
    }
  `,
})
class Host {
  open = signal(false);
  two = signal(false);
  drawer = signal(false);
  sheet = signal(false);
  tone = signal<'neutral' | 'danger' | 'info'>('neutral');
  dismissible = signal(true);
  backdropDismiss = signal(true);
  contained = signal(false);
  closes = 0;
}

let f: ComponentFixture<Host>;
const q = (s: string) => f.nativeElement.querySelector(s) as HTMLElement;
const key = (k: string, shift = false) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true }));

function openWith(set: (h: Host) => void = () => undefined) {
  f = TestBed.createComponent(Host);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  q('#open').focus();
  set(f.componentInstance);
  f.componentInstance.open.set(true);
  f.detectChanges();
}

afterEach(() => f?.destroy());

describe('Dialog', () => {
  it('mở thì focus vào trong, đóng thì trả focus', () => {
    openWith();
    expect(q('.cb-dialog').contains(document.activeElement)).toBe(true);
    f.componentInstance.open.set(false);
    f.detectChanges();
    expect(document.activeElement).toBe(q('#open'));
  });

  it('Tab xoay vòng', () => {
    openWith();
    const first = q('.cb-dialog__close');
    const last = q('#a2');
    last.focus();
    key('Tab');
    expect(document.activeElement).toBe(first);
    key('Tab', true);
    expect(document.activeElement).toBe(last);
  });

  it('Esc đóng', () => {
    openWith();
    key('Escape');
    expect(f.componentInstance.closes).toBe(1);
  });

  it('không đóng được', () => {
    openWith((h) => h.dismissible.set(false));
    expect(q('.cb-dialog__close')).toBeNull();
    key('Escape');
    q('.cb-scrim').click();
    expect(f.componentInstance.closes).toBe(0);
  });

  it('bấm đúp nút mở: cú thứ hai rơi vào nền không đóng; bấm nền một cú thì đóng', () => {
    openWith((h) => h.drawer.set(true));
    const scrims = [...f.nativeElement.querySelectorAll('.cb-scrim')] as HTMLElement[];
    const click = (detail: number) => scrims.forEach((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail })));
    expect(scrims).toHaveLength(2);
    click(2);
    expect(f.componentInstance.closes).toBe(0);
    click(1);
    expect(f.componentInstance.closes).toBe(2);
  });

  it('backdropDismiss=false: bấm nền không đóng, Esc và nút đóng vẫn đóng', () => {
    openWith((h) => h.backdropDismiss.set(false));
    q('.cb-scrim').click();
    expect(f.componentInstance.closes).toBe(0);
    key('Escape');
    q('.cb-dialog__close').click();
    expect(f.componentInstance.closes).toBe(2);
  });

  it('role theo tone', () => {
    openWith((h) => h.tone.set('danger'));
    expect(q('.cb-dialog').getAttribute('role')).toBe('alertdialog');
    f.componentInstance.tone.set('info');
    f.detectChanges();
    expect(q('.cb-dialog').getAttribute('role')).toBe('dialog');
  });

  it('hai dialog không trùng id', () => {
    openWith((h) => h.two.set(true));
    const dialogs = [...f.nativeElement.querySelectorAll('.cb-dialog')] as HTMLElement[];
    expect(dialogs.length).toBe(2);
    const ids = dialogs.map((d) => d.getAttribute('aria-labelledby'));
    expect(ids[0]).not.toBe(ids[1]);
    dialogs.forEach((d) => expect(d.querySelector('h2.cb-dialog__title')?.id).toBe(d.getAttribute('aria-labelledby')));
  });

  it('không có thân thì ẩn khối thân', async () => {
    openWith((h) => h.two.set(true));
    await f.whenStable();
    const second = [...f.nativeElement.querySelectorAll('.cb-dialog')][1] as HTMLElement;
    const body = second.querySelector('.cb-dialog__body') as HTMLElement;
    expect(body).not.toBeNull();
    expect(body.style.display).toBe('none');
    expect(second.querySelector('.cb-dialog__actions')).toBeNull();
  });

  it('contained không cướp focus', () => {
    openWith((h) => h.contained.set(true));
    expect(q('.cb-layer').classList.contains('cb-layer--contained')).toBe(true);
    expect(document.activeElement).toBe(q('#open'));
  });
});

describe('Drawer và BottomSheet', () => {
  it('drawer và sheet', () => {
    openWith((h) => {
      h.drawer.set(true);
      h.sheet.set(true);
    });
    f.componentInstance.open.set(false);
    f.detectChanges();
    const aside = q('aside.cb-drawer');
    expect(aside.getAttribute('aria-label')).toBe('Đơn MX7K2Q9P');
    expect(aside.getAttribute('role')).toBe('dialog');
    key('Escape');
    expect(f.componentInstance.closes).toBe(1);
    expect(q('.cb-sheet__handle').getAttribute('aria-hidden')).toBe('true');
    expect(q('.cb-sheet__foot button')?.textContent).toBe('Kiểm tra');
  });
});
