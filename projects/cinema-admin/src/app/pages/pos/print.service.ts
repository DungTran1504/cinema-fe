import { createComponent, DestroyRef, EnvironmentInjector, inject, Injectable } from '@angular/core';
import { PrintTicket, TicketPrintComponent } from '@cinema/ui';

const FONTS_MS = 2000;
const nothing = () => undefined;

/** In vé khổ 80 mm bằng hộp thoại in của trình duyệt. Cung cấp ở trang; rời trang thì gỡ hết. */
@Injectable()
export class PrintService {
  private readonly injector = inject(EnvironmentInjector);
  private clear: () => void = nothing;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  /** Mỗi vé một tờ. Lần in sau thay lần in trước còn dở. */
  async print(tickets: PrintTicket[]): Promise<void> {
    this.clear();
    const area = document.createElement('div');
    area.className = 'print-area';
    const page = document.createElement('style');
    const refs = tickets.map((ticket) => {
      const ref = createComponent(TicketPrintComponent, { environmentInjector: this.injector });
      ref.setInput('ticket', ticket);
      ref.changeDetectorRef.detectChanges();
      area.append(ref.location.nativeElement);
      return ref;
    });
    const clear = () => {
      window.removeEventListener('afterprint', clear);
      refs.forEach((ref) => ref.destroy());
      area.remove();
      page.remove();
      if (this.clear === clear) this.clear = nothing;
    };
    this.clear = clear;
    document.body.append(area);
    try {
      await fontsReady();
      if (this.clear !== clear) return;
      // `80mm auto` không hợp lệ, trình duyệt bỏ cả dòng và in khổ A4: phải tự đo.
      const px = Math.max(...refs.map((ref) => (ref.location.nativeElement as HTMLElement).getBoundingClientRect().height));
      page.textContent = `@page { size: 80mm ${Math.ceil((px * 25.4) / 96) + 2}mm; margin: 0 }`;
      document.head.append(page);
      window.addEventListener('afterprint', clear);
      window.print();
    } catch (e) {
      clear();
      throw e;
    }
  }
}

/** Phông chữ tải mãi không xong thì in bằng phông dự phòng. */
async function fontsReady(): Promise<void> {
  const fonts = (document as Partial<Document>).fonts;
  if (!fonts) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([fonts.ready, new Promise((done) => (timer = setTimeout(done, FONTS_MS)))]);
  clearTimeout(timer);
}
