import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, contentChildren, Directive, inject, input, TemplateRef } from '@angular/core';
import { SkeletonComponent } from '../state/skeleton';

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

/** Bảng dữ liệu quản trị; hết tải mà không có dòng thì hiện nội dung [cbEmpty]. */
@Component({
  selector: 'cb-data-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, SkeletonComponent],
  styles: ':host { display: contents; }',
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
              @for (row of rows(); track rowKey()(row)) {
                <tr>
                  @for (c of columns(); track c.key) {
                    <td [class.is-num]="c.align === 'right'" [class.is-mono]="c.mono" [class.cb-table__muted]="c.muted">
                      @if (cells().get(c.key); as cell) {
                        <ng-container [ngTemplateOutlet]="cell" [ngTemplateOutletContext]="{ $implicit: row }" />
                      } @else {
                        {{ text(row, c.key) }}
                      }
                    </td>
                  }
                </tr>
              }
            }
          </tbody>
        </table>
        @if (!loading() && rows().length === 0) {
          <ng-content select="[cbEmpty]" />
        }
      </div>
    </div>
  `,
})
export class DataTableComponent<T> {
  readonly columns = input.required<TableColumn[]>();
  readonly rows = input.required<T[]>();
  readonly rowKey = input.required<(row: T) => string>();
  readonly loading = input(false);
  readonly caption = input.required<string>();

  private readonly templates = contentChildren<CellDirective<T>>(CellDirective);
  protected readonly cells = computed(() => new Map(this.templates().map((t) => [t.cbCell(), t.template])));
  protected readonly skeletonRows = [0, 1, 2, 3, 4];

  protected text(row: T, key: string): unknown {
    return (row as Record<string, unknown>)[key];
  }
}
