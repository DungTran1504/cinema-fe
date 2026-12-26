import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective } from '@cinema/ui';
import { filled, MAX_COLS, MAX_ROWS, resize, seatsLost, Sketch, template } from './editor.model';

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

type Dot = 'is-gap' | 'is-vip' | 'is-couple' | '';

/** Hình của mẫu chỉ gợi dáng phòng, không vẽ đủ ghế. */
function card(id: 'small' | 'medium' | 'large', name: string, size: string, rows: number, cols: number, dot: (r: number, c: number) => Dot) {
  return { id, name, size, cols, dots: Array.from({ length: rows * cols }, (_, i) => dot(Math.floor(i / cols), i % cols)) };
}
const CARDS = [
  card('small', 'Nhỏ', '8 hàng × 12 ghế', 6, 8, (r) => (r === 5 ? 'is-couple' : '')),
  card('medium', 'Vừa', '12 hàng × 18 ghế', 6, 10, (r, c) => (c === 2 || c === 7 ? 'is-gap' : r === 5 ? 'is-couple' : (r === 2 || r === 3) && c > 2 && c < 7 ? 'is-vip' : '')),
  card('large', 'Lớn', '16 hàng × 24 ghế', 7, 12, (r, c) => (c === 3 || c === 8 ? 'is-gap' : r === 6 ? 'is-couple' : (r === 3 || r === 4) && c > 3 && c < 8 ? 'is-vip' : '')),
];

const count = (text: string, max: number) => (/^\s*\d+\s*$/.test(text) && +text >= 1 && +text <= max ? +text : undefined);

/** Hộp chọn mẫu cho phòng mới (`start`), hoặc đổi số hàng, số cột của `sketch` (`resize`). */
@Component({
  selector: 'app-size-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsSlotDirective, ButtonComponent, DialogComponent, FieldComponent, FieldInputDirective, IconDirective],
  styles: `
    :host { display: contents; }
    .sd-form { display: flex; flex-direction: column; gap: 14px; margin-top: 4px; text-align: left; }
    .sd-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .sd-card { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; border: 1.5px solid var(--line); border-radius: var(--radius-md); background: var(--surface-raised); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .sd-card[aria-checked='true'] { border-color: var(--brand); box-shadow: inset 0 0 0 1px var(--brand); }
    .sd-card:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .sd-card b { font-size: 14px; }
    .sd-dots { display: grid; align-content: center; gap: 2px; width: 100%; aspect-ratio: 3 / 2; }
    .sd-dots i { display: block; aspect-ratio: 1; border-radius: 1px; background: var(--seat-available-line); }
    .sd-dots .is-vip { background: var(--seat-vip); }
    .sd-dots .is-couple { background: var(--seat-couple); }
    .sd-dots .is-gap { background: transparent; }
    .sd-size { align-items: flex-start; gap: 10px; }
    .sd-size cb-text-field { width: 120px; }
    /* Ngang với ô nhập, nằm dưới nhãn. */
    .sd-by, .sd-size .ad-cap { display: flex; align-items: center; min-height: var(--control-sm); margin-top: 26px; }
    .sd-size .ad-cap { flex: 1; }
    .sd-bad { color: var(--danger); }
  `,
  template: `
    <cb-dialog icon="square-dashed" [title]="(start() ? 'Bắt đầu sơ đồ ' : 'Đổi kích thước ') + name()" [backdropDismiss]="false" (dismiss)="dismiss.emit()"
      [description]="start() ? 'Chọn một mẫu gần giống rồi sửa tiếp, hoặc tự nhập số hàng và số cột.' : 'Thêm hoặc bớt ở mép phải và mép dưới, phần còn lại giữ nguyên.'">
      <form id="sd-form" class="sd-form" novalidate (submit)="$event.preventDefault(); enter()">
        @if (start()) {
          <div class="sd-cards" role="radiogroup" aria-label="Mẫu phòng">
            @for (c of cards; track c.id; let i = $index) {
              <button type="button" role="radio" class="sd-card" [attr.data-autofocus]="c.id === 'medium' ? '' : null" [attr.aria-checked]="c.id === picking()"
                [tabindex]="c.id === picking() || (!picking() && !i) ? 0 : -1" (click)="picking.set(c.id)" (keydown)="onArrow($event)">
                <span class="sd-dots" aria-hidden="true" [style.grid-template-columns]="'repeat(' + c.cols + ', 1fr)'">
                  @for (d of c.dots; track $index) {
                    <i [class]="d"></i>
                  }
                </span>
                <b>{{ c.name }}</b>
                <span class="ad-cap">{{ c.size }}</span>
              </button>
            }
          </div>
        }
        <div class="ad-row sd-size">
          <cb-text-field label="Số hàng" size="sm" [error]="errors().rows">
            <input #rowsBox cbInput type="text" inputmode="numeric" maxlength="4" autocomplete="off" [attr.data-autofocus]="start() ? null : ''" [value]="rowsText()" (input)="type(rowsText, rowsBox.value)" />
          </cb-text-field>
          <span class="sd-by" aria-hidden="true">×</span>
          <cb-text-field label="Số cột" size="sm" [error]="errors().cols">
            <input #colsBox cbInput type="text" inputmode="numeric" maxlength="4" autocomplete="off" [value]="colsText()" (input)="type(colsText, colsBox.value)" />
          </cb-text-field>
          <span class="ad-cap">Tối đa {{ maxRows() }} hàng × {{ maxCols }} cột</span>
        </div>
        @if (lost(); as n) {
          <div class="ad-banner ad-banner--danger" role="alert">
            <svg cbIcon name="triangle-alert" [size]="20" class="sd-bad"></svg>
            <span>Bỏ {{ n }} ghế nằm ngoài khung mới?</span>
          </div>
        }
      </form>
      <ng-container cbActions>
        <button cbButton variant="ghost" (click)="dismiss.emit()">Để sau</button>
        <button #main cbButton icon="check" [variant]="lost() ? 'danger' : 'primary'" [disabled]="!size()" (click)="apply()">{{ start() ? 'Tạo sơ đồ' : lost() ? 'Vẫn đổi' : 'Đổi kích thước' }}</button>
      </ng-container>
    </cb-dialog>
  `,
})
export class SizeDialogComponent {
  readonly mode = input.required<'start' | 'resize'>();
  readonly name = input.required<string>();
  /** Sơ đồ đang đổi cỡ, chỉ dùng cho `resize`. */
  readonly sketch = input<Sketch>();
  readonly picked = output<Sketch>();
  readonly dismiss = output<void>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly main = viewChild.required('main', { read: ElementRef<HTMLElement> });

  protected readonly cards = CARDS;
  protected readonly maxCols = MAX_COLS;
  protected readonly start = computed(() => this.mode() === 'start');
  protected readonly picking = signal<(typeof CARDS)[number]['id'] | undefined>('medium');
  protected readonly rowsText = linkedSignal(() => String(this.sketch()?.cells.length ?? 10));
  protected readonly colsText = linkedSignal(() => String(this.sketch()?.cells[0]?.length ?? 14));
  /** Phòng cũ quá 26 hàng thì giữ được, chỉ không thêm. */
  protected readonly maxRows = computed(() => Math.max(MAX_ROWS, this.sketch()?.cells.length ?? 0));

  private readonly rows = computed(() => count(this.rowsText(), this.maxRows()));
  private readonly cols = computed(() => count(this.colsText(), MAX_COLS));
  /** Đang theo mẫu thì hai ô số không có tác dụng. */
  private readonly byCard = computed(() => this.start() && !!this.picking());
  protected readonly errors = computed(() => {
    if (this.byCard()) return {};
    return { rows: this.rows() ? undefined : `Từ 1 đến ${this.maxRows()}`, cols: this.cols() ? undefined : `Từ 1 đến ${MAX_COLS}` };
  });
  protected readonly size = computed(() => this.byCard() || (!!this.rows() && !!this.cols()));
  protected readonly lost = computed(() => {
    const [sketch, rows, cols] = [this.sketch(), this.rows(), this.cols()];
    return !this.start() && sketch && rows && cols ? seatsLost(sketch, rows, cols) : 0;
  });

  protected type(box: { set(v: string): void }, value: string): void {
    box.set(value);
    this.picking.set(undefined);
  }

  protected onArrow(e: KeyboardEvent): void {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const radios = [...this.host.querySelectorAll<HTMLElement>('[role="radio"]')];
    const i = (radios.indexOf(document.activeElement as HTMLElement) + step + CARDS.length) % CARDS.length;
    this.picking.set(CARDS[i].id);
    radios[i].focus();
  }

  /** Enter trong ô số. Mất ghế thì chưa đổi, đưa tới nút Vẫn đổi. */
  protected enter(): void {
    if (this.lost()) afterNextRender(() => this.main().nativeElement.focus(), { injector: this.injector });
    else this.apply();
  }

  protected apply(): void {
    const [card, sketch] = [this.start() && this.picking(), this.sketch()];
    if (!this.size()) return;
    if (card) return this.picked.emit(template(card));
    const [rows, cols] = [this.rows()!, this.cols()!];
    this.picked.emit(this.start() || !sketch ? filled(rows, cols) : resize(sketch, rows, cols));
  }
}
