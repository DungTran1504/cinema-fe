import { Component, signal } from '@angular/core';
import { makeRoom, PaintCell, SeatData, SeatMapComponent } from '@cinema/seat-map';

/** Mẫu trình vẽ trên /_ds: phòng đổi thật sau mỗi lần tô, để thử bàn phím và chỗ đứng của focus. */
@Component({
  selector: 'app-ds-editor',
  imports: [SeatMapComponent],
  template: `
    <section class="cbd-col">
      <h2 class="cbd-label">Trình vẽ sơ đồ ghế</h2>
      <p class="cbd-note">Bấm ô trống thành ghế, bấm ghế thành ô trống. Bàn phím: mũi tên, Home, End, Enter, Space.</p>
      <cb-seat-map mode="editor" [room]="room()" (paint)="onPaint($event)" />
    </section>
  `,
})
export class DsEditor {
  protected readonly room = signal(makeRoom({ name: 'Phòng mẫu', rows: 4, seatsPerRow: 8, aisleAfter: [4], coupleRows: ['D'] }));

  protected onPaint(at: PaintCell[]) {
    const gone = new Set(at.map((c) => c.seatId));
    const added = (row: string) => at.filter((c) => c.row === row && !c.seatId).map((c) => this.seat(row, c.col));
    this.room.update((room) => ({
      ...room,
      rows: room.rows.map((r) => ({
        ...r,
        cells: [...r.cells.filter((s) => !gone.has(s.id)), ...added(r.label)].sort((a, b) => a.col - b.col),
      })),
    }));
  }

  private seat(row: string, col: number): SeatData {
    return { id: `${row}:${col}`, label: row + (col + 1), row, number: col + 1, type: 'standard', status: 'available', col, span: 1 };
  }
}
