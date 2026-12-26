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
});
