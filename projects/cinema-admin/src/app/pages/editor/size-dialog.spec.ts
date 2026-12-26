import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LAYOUTS } from './editor.fixture';
import { filled, fromLayout, resize, Sketch, stats, template } from './editor.model';
import { SizeDialogComponent } from './size-dialog';

@Component({
  imports: [SizeDialogComponent],
  template: `<app-size-dialog [mode]="mode()" [name]="'Phòng 6'" [sketch]="sketch()" (picked)="picked.push($event)" (dismiss)="closed = closed + 1" />`,
})
class Host {
  mode = signal<'start' | 'resize'>('start');
  sketch = signal<Sketch | undefined>(undefined);
  picked: Sketch[] = [];
  closed = 0;
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function setup(mode: 'start' | 'resize' = 'start', sketch?: Sketch) {
  const f = TestBed.createComponent(Host);
  const h = f.componentInstance;
  h.mode.set(mode);
  h.sketch.set(sketch);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...el.querySelectorAll<T>(sel)];
  const radios = () => $$<HTMLButtonElement>('[role="radio"]');
  const field = (label: string) => $$('.cb-field').find((x) => text(x.querySelector('label')) === label)!;
  const input = (label: string) => field(label).querySelector('input')!;
  const type = (label: string, value: string) => {
    input(label).value = value;
    input(label).dispatchEvent(new Event('input', { bubbles: true }));
    f.detectChanges();
  };
  /** Phím thật: hai ô chữ mà không có nút submit thì trình duyệt không tự gửi biểu mẫu. */
  const enter = (label = 'Số cột') => {
    input(label).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    f.detectChanges();
  };
  const actions = () => $$<HTMLButtonElement>('.cb-dialog__actions button');
  const main = () => actions()[1];
  const click = (b: HTMLElement) => {
    b.click();
    f.detectChanges();
  };
  const errors = () => $$('.cb-field--error').map((x) => [text(x.querySelector('label')), text(x.querySelector('.cb-field__hint'))]);
  return { f, h, el, $$, radios, input, type, enter, actions, main, click, errors, checked: () => radios().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => text(r.querySelector('b'))) };
}

describe('SizeDialogComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  describe('bắt đầu sơ đồ', () => {
    it('đủ chữ như bản thiết kế, chọn sẵn mẫu Vừa', () => {
      const { el, radios, checked, input, actions, main } = setup();
      expect([text(el.querySelector('h2')), text(el.querySelector('.cb-dialog__desc'))]).toEqual([
        'Bắt đầu sơ đồ Phòng 6', 'Chọn một mẫu gần giống rồi sửa tiếp, hoặc tự nhập số hàng và số cột.',
      ]);
      expect(radios().map(text)).toEqual(['Nhỏ8 hàng × 12 ghế', 'Vừa12 hàng × 18 ghế', 'Lớn16 hàng × 24 ghế']);
      expect([checked(), input('Số hàng').value, input('Số cột').value]).toEqual([['Vừa'], '10', '14']);
      expect(text(el.querySelector('.sd-form'))).toContain('Tối đa 26 hàng × 40 cột');
      expect([actions().map(text), main().disabled]).toEqual([['Để sau', 'Tạo sơ đồ'], false]);
      expect(document.activeElement).toBe(radios()[1]);
    });

    it('chọn mẫu thì ra đúng mẫu đó', () => {
      const { h, radios, click, main } = setup();
      click(main());
      click(radios()[0]);
      click(main());
      click(radios()[2]);
      click(main());
      expect(h.picked).toEqual([template('medium'), template('small'), template('large')]);
    });

    it('đi giữa các mẫu bằng mũi tên, vòng lại ở hai đầu; một điểm dừng Tab', () => {
      const { f, radios, checked } = setup();
      const press = (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        f.detectChanges();
      };
      press('ArrowRight');
      expect([checked(), document.activeElement === radios()[2], radios().map((r) => r.tabIndex)]).toEqual([['Lớn'], true, [-1, -1, 0]]);
      press('ArrowDown');
      expect(checked()).toEqual(['Nhỏ']);
      press('ArrowLeft');
      expect(checked()).toEqual(['Lớn']);
    });

    it('gõ 10 × 14 thì bỏ chọn mẫu, ra 140 ghế thường; bấm Enter cũng được', () => {
      const { h, type, checked, enter, radios, click, main } = setup();
      type('Số hàng', '10');
      type('Số cột', ' 14 ');
      expect([checked(), radios().map((r) => r.tabIndex)]).toEqual([[], [0, -1, -1]]);
      enter();
      expect(h.picked).toEqual([filled(10, 14)]);
      expect(stats(h.picked[0]).standard).toBe(140);
      click(radios()[0]);
      click(main());
      expect(h.picked[1]).toEqual(template('small'));
    });

    it.each([['27', '14', 'Số hàng', 'Từ 1 đến 26'], ['10', '41', 'Số cột', 'Từ 1 đến 40'], ['0', '14', 'Số hàng', 'Từ 1 đến 26'], ['10', 'abc', 'Số cột', 'Từ 1 đến 40'], ['1.5', '14', 'Số hàng', 'Từ 1 đến 26'], ['', '14', 'Số hàng', 'Từ 1 đến 26']])(
      '%s × %s thì báo lỗi và khóa nút',
      (rows, cols, label, message) => {
        const { h, type, main, enter, errors, radios, click } = setup();
        type('Số hàng', rows);
        type('Số cột', cols);
        expect([errors(), main().disabled]).toEqual([[[label, message]], true]);
        enter();
        expect(h.picked).toEqual([]);
        // chọn mẫu thì hai ô số không còn tác dụng
        click(radios()[1]);
        expect([errors(), main().disabled]).toEqual([[], false]);
      },
    );

    it('1 × 1 và 26 × 40 là hợp lệ', () => {
      const { h, type, enter } = setup();
      type('Số hàng', '1');
      type('Số cột', '1');
      enter();
      type('Số hàng', '26');
      type('Số cột', '40');
      enter('Số hàng');
      expect(h.picked.map((s) => [s.cells.length, s.cells[0].length])).toEqual([[1, 1], [26, 40]]);
    });

    it('Để sau, Esc thì đóng; bấm nền thì không', () => {
      const { h, el, actions, click } = setup();
      click(el.querySelector<HTMLElement>('.cb-scrim')!);
      expect(h.closed).toBe(0);
      click(actions()[0]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect([h.closed, h.picked]).toEqual([2, []]);
    });
  });

  describe('đổi kích thước', () => {
    const p1 = fromLayout(LAYOUTS.p1).sketch;

    it('điền sẵn cỡ đang có, không có mẫu', () => {
      const { el, radios, input, actions, main } = setup('resize', p1);
      expect([text(el.querySelector('h2')), radios(), input('Số hàng').value, input('Số cột').value]).toEqual(['Đổi kích thước Phòng 6', [], '8', '12']);
      expect([actions().map(text), main().disabled, document.activeElement === input('Số hàng')]).toEqual([['Để sau', 'Đổi kích thước'], false, true]);
    });

    it('thêm hàng, thêm cột thì đổi luôn', () => {
      const { h, el, type, enter } = setup('resize', p1);
      type('Số hàng', '9');
      type('Số cột', '14');
      expect(text(el)).not.toContain('ngoài khung mới');
      enter();
      expect(h.picked).toEqual([resize(p1, 9, 14)]);
    });

    it('bớt cột mất 12 ghế thì phải bấm Vẫn đổi, Enter chưa đổi', () => {
      const seats = filled(12, 5);
      const { h, el, type, enter, main, click } = setup('resize', seats);
      type('Số cột', '4');
      expect([text(el.querySelector('[role="alert"]')), text(main())]).toEqual(['Bỏ 12 ghế nằm ngoài khung mới?', 'Vẫn đổi']);
      enter();
      expect([h.picked, document.activeElement === main()]).toEqual([[], true]);
      click(main());
      expect(h.picked).toEqual([resize(seats, 12, 4)]);
      type('Số cột', '5');
      expect([el.querySelector('[role="alert"]'), text(main())]).toEqual([null, 'Đổi kích thước']);
    });

    it('ô số sai thì khóa nút', () => {
      const { type, main, errors } = setup('resize', p1);
      type('Số hàng', '27');
      expect([errors(), main().disabled]).toEqual([[['Số hàng', 'Từ 1 đến 26']], true]);
    });

    it('phòng cũ 28 hàng thì giữ được 28, không thêm được', () => {
      const labels = Array.from({ length: 28 }, (_, i) => `H${i}`);
      const old: Sketch = { labels, cells: labels.map(() => [{ type: 'standard', broken: false }]) };
      const { h, type, enter, errors } = setup('resize', old);
      type('Số cột', '3');
      enter();
      expect(h.picked.map((s) => [s.cells.length, s.cells[0].length])).toEqual([[28, 3]]);
      type('Số hàng', '29');
      expect(errors()).toEqual([['Số hàng', 'Từ 1 đến 28']]);
    });
  });
});
