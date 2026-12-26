import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, contentChildren, Directive, inject, input, output, TemplateRef } from '@angular/core';
import { formatVND } from '../format/format';
import { IconDirective } from '../icon/icon';
import { SkeletonComponent } from '../state/skeleton';
import { pagesOf } from './pages-of';

export interface TableColumn {
  key: string;
  header: string;
  /** Tiêu đề chỉ cho trình đọc màn hình (cột nút thao tác). */
  srHeader?: boolean;
  align?: 'right';
  mono?: boolean;
  muted?: boolean;
  width?: string;
}

export interface CellContext<T> {
  $implicit: T;
}

/** Mẫu ô của một cột: <ng-template cbCell="key" [cbCellOf]="rows" let-row>. cbCellOf chỉ để let-row có kiểu của dòng, bỏ được. */
@Directive({ selector: 'ng-template[cbCell]' })
export class CellDirective<T> {
  readonly cbCell = input.required<string>();
  readonly cbCellOf = input<readonly T[]>();
  readonly template = inject<TemplateRef<CellContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T>(_dir: CellDirective<T>, ctx: unknown): ctx is CellContext<T> {
    return !!ctx;
  }
}

/** Phần tử trong dòng tự xử lý cú bấm của nó. */
const OWN_ACTION = 'a, button, input, select, textarea, label, summary, [tabindex]';

/**
 * Bảng dữ liệu quản trị; hết tải mà không có dòng thì hiện nội dung [cbEmpty].
 * `clickable`: cả dòng bấm được. Truyền `page` (từ 1) và `total` thì có chân bảng phân trang.
 */
@Component({
  selector: 'cb-data-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective, NgTemplateOutlet, SkeletonComponent],
  // Viền focus của bundle.css là bóng trên <tr>, bị nền ô che mất ở dòng đang mở và dòng đang rê chuột.
  styles: `
    :host { display: contents; }
    .cb-table tbody tr.is-clickable:focus-visible { outline: 2px solid var(--brand-ink); outline-offset: -2px; box-shadow: none; }
  `,
  template: `
    <div class="cb-table-wrap">
      <div class="cb-table-scroll">
        <table class="cb-table">
          <caption class="cb-sr">{{ caption() }}</caption>
          <thead>
            <tr>
              @for (c of columns(); track c.key) {
                <th scope="col" [class.is-num]="c.align === 'right'" [style.width]="c.width">
                  @if (c.srHeader) {
                    <span class="cb-sr">{{ c.header }}</span>
                  } @else {
                    <ng-container>{{ c.header }}</ng-container>
                  }
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @if (loading()) {
              @for (i of skeletonRows; track i) {
                <tr>
                  @for (c of columns(); track c.key) {
                    <td><cb-skeleton [width]="c.align === 'right' ? '60%' : '80%'" /></td>
                  }
                </tr>
              }
            } @else {
              <!-- Tách hai nhánh: dòng có listener click thì trình đọc màn hình báo "bấm được". -->
              @for (row of rows(); track rowKey()(row)) {
                @if (clickable()) {
                  <tr class="is-clickable" tabindex="0" [attr.aria-selected]="selected(row)" (mousedown)="textBefore = selectedText()"
                    (click)="clickRow($event, row)" (keydown.enter)="pressRow($event, row)" (keydown.space)="pressRow($event, row)">
                    <ng-container [ngTemplateOutlet]="tds" [ngTemplateOutletContext]="{ $implicit: row }" />
                  </tr>
                } @else {
                  <tr [attr.aria-selected]="selected(row)">
                    <ng-container [ngTemplateOutlet]="tds" [ngTemplateOutletContext]="{ $implicit: row }" />
                  </tr>
                }
              }
            }
          </tbody>
        </table>
        @if (!loading() && rows().length === 0) {
          <ng-content select="[cbEmpty]" />
        }
      </div>
      @if (foot(); as f) {
        <div class="cb-table-foot">
          <span class="cb-num">{{ f.from }}–{{ f.to }} trên {{ f.total }}</span>
          <nav class="cb-pager" aria-label="Phân trang">
            <button type="button" class="cb-pager__btn" aria-label="Trang trước" [disabled]="f.page <= 1" (click)="pageChange.emit(f.page - 1)">
              <svg cbIcon name="chevron-left" [size]="18"></svg>
            </button>
            @for (p of f.pages; track p === '…' ? '…' + $index : p) {
              @if (p === '…') {
                <span class="cb-pager__btn" aria-hidden="true">…</span>
              } @else {
                <button type="button" class="cb-pager__btn" [attr.aria-current]="p === f.page ? 'page' : null" (click)="pageChange.emit(p)">{{ p }}</button>
              }
            }
            <button type="button" class="cb-pager__btn" aria-label="Trang sau" [disabled]="f.page >= f.count" (click)="pageChange.emit(f.page + 1)">
              <svg cbIcon name="chevron-right" [size]="18"></svg>
            </button>
          </nav>
        </div>
      }
    </div>
    <ng-template #tds let-row>
      @for (c of columns(); track c.key) {
        <td [class.is-num]="c.align === 'right'" [class.is-mono]="c.mono" [class.cb-table__muted]="c.muted">
          @if (cells().get(c.key); as cell) {
            <ng-container [ngTemplateOutlet]="cell" [ngTemplateOutletContext]="{ $implicit: row }" />
          } @else {
            {{ text(row, c.key) }}
          }
        </td>
      }
    </ng-template>
  `,
})
export class DataTableComponent<T> {
  readonly columns = input.required<TableColumn[]>();
  readonly rows = input.required<T[]>();
  readonly rowKey = input.required<(row: T) => string>();
  readonly loading = input(false);
  readonly caption = input.required<string>();
  readonly clickable = input(false);
  /** Khóa của dòng đang mở. */
  readonly selectedKey = input<string>();
  /** Từ 1. */
  readonly page = input<number>();
  readonly pageSize = input(20);
  readonly total = input<number>();
  readonly rowClick = output<T>();
  readonly pageChange = output<number>();

  private readonly templates = contentChildren<CellDirective<T>>(CellDirective);
  protected readonly cells = computed(() => new Map(this.templates().map((t) => [t.cbCell(), t.template])));
  protected readonly skeletonRows = [0, 1, 2, 3, 4];
  protected readonly foot = computed(() => {
    const page = this.page();
    const total = this.total();
    if (page === undefined || total === undefined || this.rows().length === 0) return null;
    const size = this.pageSize();
    const count = Math.max(1, Math.ceil(total / size));
    return { page, count, from: (page - 1) * size + 1, to: Math.min(total, page * size), total: formatVND(total, { unit: false }), pages: pagesOf(page, count) };
  });
  /** Chữ đang bôi chọn lúc nhấn chuột xuống. */
  protected textBefore = '';

  protected text(row: T, key: string): unknown {
    return (row as Record<string, unknown>)[key];
  }

  protected selected(row: T): boolean | null {
    const key = this.selectedKey();
    return key === undefined ? null : key === this.rowKey()(row);
  }

  protected selectedText(): string {
    return getSelection()?.toString() ?? '';
  }

  protected clickRow(e: MouseEvent, row: T): void {
    if ((e.target as Element).closest(OWN_ACTION) !== e.currentTarget) return;
    // Cú bấm vừa bôi chọn chữ là để chép, không phải để mở.
    const text = this.selectedText();
    if (text && text !== this.textBefore) return;
    this.rowClick.emit(row);
  }

  protected pressRow(e: Event, row: T): void {
    if (e.target !== e.currentTarget) return;
    // Space không cuộn trang; Enter không rơi tiếp vào nút vừa nhận focus.
    e.preventDefault();
    this.rowClick.emit(row);
  }
}
