import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CellDirective, DataTableComponent, TableColumn } from './data-table';

interface Row {
  id: string;
  time: string;
  room: string;
  revenue: number;
}

@Component({
  imports: [CellDirective, DataTableComponent],
  template: `
    <cb-data-table caption="Suất chiếu hôm nay" [columns]="columns" [rows]="rows()" [rowKey]="key" [loading]="loading()">
      <ng-template cbCell="revenue" let-row><b>{{ row.revenue / 1000 }} N</b></ng-template>
      <p cbEmpty>Hôm nay chưa có suất nào</p>
    </cb-data-table>
  `,
})
class Host {
  readonly columns: TableColumn[] = [
    { key: 'time', header: 'Giờ', width: '72px', mono: true },
    { key: 'room', header: 'Phòng', muted: true },
    { key: 'revenue', header: 'Doanh thu', align: 'right' },
  ];
  readonly rows = signal<Row[]>([
    { id: 'a', time: '09:30', room: 'Phòng 4', revenue: 6_150_000 },
    { id: 'b', time: '10:15', room: 'Phòng 1', revenue: 4_050_000 },
  ]);
  readonly loading = signal(false);
  readonly key = (r: Row) => r.id;
}

describe('DataTable', () => {
  const render = () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, host: f.componentInstance };
  };
  const cells = (tr: Element) => [...tr.querySelectorAll('td')];

  it('tiêu đề cột và caption cho trình đọc màn hình', () => {
    const { el } = render();
    expect(el.querySelector('caption')!.classList).toContain('cb-sr');
    expect(el.querySelector('caption')!.textContent).toBe('Suất chiếu hôm nay');
    const th = [...el.querySelectorAll('th')];
    expect(th.map((h) => h.textContent)).toEqual(['Giờ', 'Phòng', 'Doanh thu']);
    expect(th.every((h) => h.getAttribute('scope') === 'col')).toBe(true);
    expect(th[0].style.width).toBe('72px');
    expect(th[2].classList).toContain('is-num');
  });

  it('srHeader: tiêu đề chỉ cho trình đọc màn hình', () => {
    const f = TestBed.createComponent(DataTableComponent<Row>);
    f.componentRef.setInput('caption', 'Phim');
    f.componentRef.setInput('columns', [{ key: 'room', header: 'Phòng' }, { key: 'act', header: 'Thao tác', srHeader: true, align: 'right' }]);
    f.componentRef.setInput('rows', []);
    f.componentRef.setInput('rowKey', (r: Row) => r.id);
    f.detectChanges();
    const [room, act] = [...(f.nativeElement as HTMLElement).querySelectorAll('th')];
    expect([room.textContent, room.querySelector('.cb-sr')]).toEqual(['Phòng', null]);
    expect([act.textContent, act.querySelector('.cb-sr')?.textContent, act.className]).toEqual(['Thao tác', 'Thao tác', 'is-num']);
  });

  it('ô theo mẫu, không có mẫu thì in thẳng giá trị', () => {
    const { el } = render();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    const [time, room, revenue] = cells(rows[0]);
    expect([time, room].map((c) => c.textContent!.trim())).toEqual(['09:30', 'Phòng 4']);
    expect(revenue.querySelector('b')!.textContent).toBe('6150 N');
    expect(time.classList).toContain('is-mono');
    expect(room.classList).toContain('cb-table__muted');
    expect(revenue.classList).toContain('is-num');
    expect(cells(rows[1])[2].textContent!.trim()).toBe('4050 N');
  });

  it('đang tải thì 5 dòng khung xương, không có dòng dữ liệu và chưa báo trống', () => {
    const { f, el, host } = render();
    host.loading.set(true);
    f.detectChanges();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(5);
    expect([...rows].every((r) => r.querySelectorAll('td .cb-skel').length === 3)).toBe(true);
    expect(el.querySelector('tbody')!.textContent).not.toContain('09:30');
    host.rows.set([]);
    f.detectChanges();
    expect(el.querySelector('[cbEmpty]')).toBeNull();
  });

  it('hết tải mà không có dòng thì hiện [cbEmpty]', () => {
    const { f, el, host } = render();
    expect(el.querySelector('[cbEmpty]')).toBeNull();
    host.rows.set([]);
    f.detectChanges();
    expect(el.querySelectorAll('tbody tr').length).toBe(0);
    expect(el.querySelector('.cb-table-scroll [cbEmpty]')!.textContent).toBe('Hôm nay chưa có suất nào');
  });

  it('không truyền gì mới thì dòng không bấm được, không có chân bảng', () => {
    const { el } = render();
    const row = el.querySelector('tbody tr')!;
    expect(['class', 'tabindex', 'role', 'aria-selected'].filter((a) => row.hasAttribute(a))).toEqual([]);
    expect(el.querySelector('.cb-table-foot')).toBeNull();
  });
});

@Component({
  imports: [CellDirective, DataTableComponent],
  template: `
    <cb-data-table caption="Đơn hàng" [columns]="columns" [rows]="rows()" [rowKey]="key" [clickable]="true" [selectedKey]="selected()"
      [page]="page()" [pageSize]="pageSize()" [total]="total()" (rowClick)="opened.push($event.id)" (pageChange)="pages.push($event)">
      <ng-template cbCell="act" let-row>
        <button type="button" (click)="acted.push(row.id)"><svg><path /></svg></button>
        <a href="#x">Xem</a>
      </ng-template>
    </cb-data-table>
  `,
})
class OrdersHost {
  readonly columns: TableColumn[] = [{ key: 'room', header: 'Mã đơn' }, { key: 'time', header: 'Giờ' }, { key: 'act', header: 'Thao tác', srHeader: true }];
  readonly rows = signal<Row[]>([
    { id: 'a', time: '19:04', room: 'MX-7K3Q9P', revenue: 0 },
    { id: 'b', time: '19:13', room: 'MX-Q2-0418', revenue: 0 },
  ]);
  readonly selected = signal<string | undefined>(undefined);
  readonly page = signal<number | undefined>(1);
  readonly pageSize = signal(20);
  readonly total = signal<number | undefined>(286);
  readonly key = (r: Row) => r.id;
  readonly opened: string[] = [];
  readonly acted: string[] = [];
  readonly pages: number[] = [];
}

describe('DataTable: dòng bấm được, chân bảng', () => {
  afterEach(() => getSelection()?.removeAllRanges());

  const render = (init?: (h: OrdersHost) => void) => {
    const f = TestBed.createComponent(OrdersHost);
    init?.(f.componentInstance);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return {
      f, el, host: f.componentInstance,
      row: (i: number) => el.querySelectorAll<HTMLElement>('tbody tr')[i],
      /** Trả về sự kiện để xem có bị chặn hành vi mặc định không. */
      press: (target: Element, key: string) => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        return e;
      },
      foot: () => el.querySelector('.cb-table-wrap > .cb-table-foot'),
      pager: () => [...el.querySelectorAll('.cb-pager > *')].map((b) => b.textContent!.trim() || b.getAttribute('aria-label')),
      btn: (name: string) => [...el.querySelectorAll<HTMLButtonElement>('.cb-pager button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!,
    };
  };

  it('bấm chuột, Enter, Space phát đúng dòng; Space không cuộn trang', () => {
    const { host, row, press } = render();
    row(1).querySelector('td')!.click();
    expect(host.opened).toEqual(['b']);
    const enter = press(row(0), 'Enter');
    const space = press(row(1), ' ');
    expect([host.opened, enter.defaultPrevented, space.defaultPrevented]).toEqual([['b', 'a', 'b'], true, true]);
    press(row(0), 'Tab');
    press(row(0), 'x');
    expect(host.opened).toHaveLength(3);
  });

  it('dòng nhận Tab mà vẫn là dòng của bảng', () => {
    const { row } = render();
    expect([row(0).tabIndex, row(0).getAttribute('role'), row(0).className]).toEqual([0, null, 'is-clickable']);
    expect(row(0).querySelectorAll('td').length).toBe(3);
  });

  it('nút và link trong dòng tự xử lý, không phát thêm rowClick, bằng chuột hay bàn phím', () => {
    const { host, row, press } = render();
    const button = row(0).querySelector('button')!;
    const link = row(0).querySelector('a')!;
    button.click();
    button.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    link.click();
    const keys = [press(button, 'Enter'), press(button, ' '), press(link, 'Enter')];
    // chặn mặc định ở đây thì nút không nhận Enter, Space nữa
    expect([host.opened, host.acted, keys.map((e) => e.defaultPrevented)]).toEqual([[], ['a', 'a'], [false, false, false]]);
    row(0).querySelector('td')!.click();
    expect(host.opened).toEqual(['a']);
  });

  it('bôi chọn chữ trong dòng thì không mở; bấm lên chữ đang chọn thì mở', () => {
    const { host, row } = render();
    const td = row(0).querySelector('td')!;
    const down = () => td.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    down();
    getSelection()!.selectAllChildren(td);
    td.click();
    expect(host.opened).toEqual([]);
    // trình duyệt chỉ bỏ vùng chọn sau khi đã phát click
    down();
    td.click();
    expect(host.opened).toEqual(['a']);
  });

  it('selectedKey đánh dấu dòng đang mở; không truyền thì không có aria-selected', () => {
    const { f, host, row } = render();
    expect(row(0).hasAttribute('aria-selected')).toBe(false);
    host.selected.set('b');
    f.detectChanges();
    expect([0, 1].map((i) => row(i).getAttribute('aria-selected'))).toEqual(['false', 'true']);
  });

  it('chân bảng trang đầu: khoảng dòng, số trang, nút trước bị khóa', () => {
    const { foot, pager, btn, host } = render();
    expect(foot()!.querySelector('.cb-num')!.textContent).toBe('1–20 trên 286');
    expect(foot()!.querySelector('nav')!.getAttribute('aria-label')).toBe('Phân trang');
    expect(pager()).toEqual(['Trang trước', '1', '2', '…', '15', 'Trang sau']);
    expect([btn('Trang trước').disabled, btn('Trang sau').disabled, btn('1').getAttribute('aria-current'), btn('2').getAttribute('aria-current')]).toEqual([true, false, 'page', null]);
    btn('Trang sau').click();
    btn('15').click();
    expect(host.pages).toEqual([2, 15]);
  });

  it('trang giữa và trang cuối; đổi cỡ trang; tổng có dấu chấm', () => {
    const { f, foot, pager, btn, host } = render((h) => h.page.set(8));
    const range = () => foot()!.querySelector('.cb-num')!.textContent;
    expect([range(), pager()]).toEqual(['141–160 trên 286', ['Trang trước', '1', '…', '7', '8', '9', '…', '15', 'Trang sau']]);
    btn('Trang trước').click();
    expect(host.pages).toEqual([7]);
    host.page.set(15);
    f.detectChanges();
    expect([range(), btn('Trang trước').disabled, btn('Trang sau').disabled]).toEqual(['281–286 trên 286', false, true]);
    host.page.set(2);
    host.pageSize.set(100);
    host.total.set(1_286);
    f.detectChanges();
    expect(range()).toBe('101–200 trên 1.286');
  });

  it('không truyền page hoặc không có dòng thì không có chân', () => {
    const { f, foot, host } = render();
    expect(foot()).not.toBeNull();
    host.page.set(undefined);
    f.detectChanges();
    expect(foot()).toBeNull();
    host.page.set(1);
    host.rows.set([]);
    f.detectChanges();
    expect(foot()).toBeNull();
  });
});
