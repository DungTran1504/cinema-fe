import { TestBed } from '@angular/core/testing';
import { SaveTicketComponent } from './save-ticket';
import { SaveWay, TicketImage } from './ticket-image';

describe('SaveTicketComponent', () => {
  const file = new File(['x'], 've-A.png', { type: 'image/png' });

  async function setup(way: SaveWay) {
    const image = { download: vi.fn(), share: vi.fn().mockResolvedValue(true) };
    TestBed.configureTestingModule({ providers: [{ provide: TicketImage, useValue: image }] });
    const f = TestBed.createComponent(SaveTicketComponent);
    f.componentRef.setInput('picture', { file, way, src: 'data:image/png;base64,AA==', alt: 'Ảnh vé A, ghế F7, F8' });
    const closed = vi.fn();
    f.componentInstance.dismiss.subscribe(closed);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const text = () => el.querySelector('.cb-sheet__body')!.textContent!.replace(/\s+/g, ' ').trim();
    const action = () => el.querySelector<HTMLButtonElement>('.cb-sheet__foot button');
    return { f, el, image, closed, text, action };
  }

  it('hiện ảnh vé, bấm X thì đóng', async () => {
    const { el, closed } = await setup('share');
    const img = el.querySelector('img')!;
    expect([img.getAttribute('src'), img.alt]).toEqual(['data:image/png;base64,AA==', 'Ảnh vé A, ghế F7, F8']);
    el.querySelector<HTMLButtonElement>('[aria-label="Đóng"]')!.click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('iPhone: Lưu ảnh mở bảng chia sẻ', async () => {
    const { image, text, action } = await setup('share');
    expect(text()).toContain('Lưu hình ảnh');
    expect(action()!.textContent!.trim()).toBe('Lưu ảnh');
    action()!.click();
    expect(image.share).toHaveBeenCalledExactlyOnceWith(file);
    expect(image.download).not.toHaveBeenCalled();
  });

  it('Android: Tải ảnh tải thẳng về máy', async () => {
    const { image, text, action } = await setup('download');
    expect(text()).toContain('Tải xuống');
    expect(action()!.textContent!.trim()).toBe('Tải ảnh');
    action()!.click();
    expect(image.download).toHaveBeenCalledExactlyOnceWith(file);
    expect(image.share).not.toHaveBeenCalled();
  });

  it('trình duyệt trong app khác: không có nút, dặn nhấn giữ hoặc chụp màn hình', async () => {
    const { text, action } = await setup('hold');
    expect(action()).toBeNull();
    expect(text()).toMatch(/^Nhấn giữ vào ảnh/);
    expect(text()).toContain('chụp màn hình');
  });

  it('máy không mở được bảng chia sẻ thì nói ngay, ảnh vẫn còn', async () => {
    const { f, el, image, text, action } = await setup('share');
    expect(text()).not.toContain('Máy không mở được');
    image.share.mockResolvedValueOnce(false);
    action()!.click();
    await f.whenStable();
    // Nằm trên ảnh: ở dưới thì màn nhỏ không thấy, khách tưởng bấm không ra gì.
    expect(text()).toMatch(/^Máy không mở được bảng lưu ảnh\. Bạn nhấn giữ vào ảnh hoặc chụp màn hình/);
    expect(el.querySelector('[role=status]')!.nextElementSibling!.tagName).toBe('IMG');
    // Có bản iOS mở được bảng nhưng lời gọi không bao giờ trả về.
    image.share.mockReturnValueOnce(new Promise(() => undefined));
    action()!.click();
    await f.whenStable();
    expect(text()).not.toContain('Máy không mở được');
  });
});
