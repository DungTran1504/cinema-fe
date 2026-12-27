import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, viewChild } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';

export interface TimelineRoom {
  id: string;
  name: string;
  sub?: string;
}

/** start: phút từ 00:00 của ngày đang xem (được ≥ 1440); duration: phút phim, không gồm dọn phòng; color: 1–6. */
export interface TimelineShow {
  id: string;
  roomId: string;
  title: string;
  start: number;
  duration: number;
  color: number;
  status: 'draft' | 'on_sale' | 'closed' | 'cancelled';
  format: string;
  /** Suất đang bán mà khách không mua online được. */
  counterOnly?: boolean;
}

const DAY_MIN = 1440;
const STATUS_TEXT: Record<TimelineShow['status'], string> = { draft: 'Nháp', on_sale: 'Đang bán', closed: 'Đã đóng', cancelled: 'Đã hủy' };
const STATUS_ICON: Partial<Record<TimelineShow['status'], IconName>> = { draft: 'pencil', closed: 'lock' };

const pad = (n: number) => String(n).padStart(2, '0');
/** 1305 ⇒ "21:45", 1455 ⇒ "00:15" */
const clock = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(Math.floor(min % 60))}`;

/** Trục 8–24, nới tới giờ chẵn để bao hết mọi suất kể cả phần dọn phòng. */
export function timelineAxis(shows: TimelineShow[], cleanup = 15): { startHour: number; endHour: number } {
  return {
    startHour: Math.min(8, ...shows.map((s) => Math.floor(s.start / 60))),
    endHour: Math.max(24, ...shows.map((s) => Math.ceil((s.start + s.duration + cleanup) / 60))),
  };
}

/** Lịch chiếu một ngày: mỗi hàng một phòng, mỗi suất một khối dài bằng phim cộng phần sọc dọn phòng. */
@Component({
  selector: 'cb-schedule-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: `
    :host { display: contents; }
    /* Khung rộng hơn trục giờ thì lưới giãn cho kín; phần dư không bấm tạo suất được nên không vẽ vạch, không đổi con trỏ. */
    .cb-tl__lane::after { content: ''; position: absolute; inset: 0 0 0 calc(var(--hours) * var(--hour) + 1px); background: var(--surface-raised); cursor: default; }
    .cb-tl__grid { min-width: 100%; grid-template-columns: var(--rooms) minmax(calc(var(--hours) * var(--hour)), 1fr); }
    /* Suất đang focus không nằm dưới cột phòng dính trái. */
    .cb-tl__scroll { scroll-padding: 0 6px 0 calc(var(--rooms) + 6px); }
    /* Viền chọn và viền focus giống hệt nhau: thêm một lớp để thấy suất vừa được chọn bằng bàn phím. */
    .cb-tl__show--selected:focus-visible { outline: 2px solid var(--ink); outline-offset: 4px; }
  `,
  template: `
    <div class="cb-tl" [style.--hour]="hourWidth() + 'px'" [style.--hours]="hours().length">
      <div class="cb-tl__scroll" #scroller>
        <div class="cb-tl__grid" role="grid" aria-label="Lịch chiếu theo phòng">
          <div class="cb-tl__corner">Phòng</div>
          <div class="cb-tl__hours" aria-hidden="true">
            @for (h of hours(); track h.left) {
              <span class="cb-tl__hour" [style.left.px]="h.left">{{ h.label }}</span>
            }
          </div>
          @for (r of rows(); track r.room.id; let first = $first) {
            <div role="row" style="display: contents">
              <div class="cb-tl__room" role="rowheader">
                <b>{{ r.room.name }}</b>
                @if (r.room.sub) {
                  <span>{{ r.room.sub }}</span>
                }
              </div>
              <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- bấm chỗ trống chỉ là lối tắt cho chuột; bàn phím dùng nút Tạo suất của trang -->
              <div class="cb-tl__lane" role="gridcell" [attr.title]="disabled() ? null : 'Bấm vào chỗ trống để tạo suất'"
                [style.cursor]="disabled() ? 'default' : null" (click)="laneClick($event, r.room.id)"
              >
                @for (b of r.blocks; track b.id) {
                  <button type="button" class="cb-tl__show" [class]="'cb-tl__show--' + b.status" [class.cb-tl__show--selected]="selected().has(b.id)"
                    [style.left.px]="b.left" [style.--mc]="b.color" [attr.aria-pressed]="b.status === 'draft' ? selected().has(b.id) : null"
                    [attr.aria-label]="b.aria" (click)="pick.emit({ id: b.id, multi: $event.shiftKey || $event.ctrlKey || $event.metaKey })"
                    (keydown)="modEnter($event, b.id)" (focus)="reveal($event)"
                  >
                    <span class="cb-tl__main" [style.width.px]="b.width">
                      <span class="cb-tl__title">
                        @if (b.icon; as icon) {
                          <svg cbIcon [name]="icon" [size]="12" [strokeWidth]="2.25"></svg>
                        }
                        {{ b.title }}
                      </span>
                      <span class="cb-tl__time">{{ b.time }}</span>
                    </span>
                    <span class="cb-tl__clean" [style.width.px]="cleanWidth()" [attr.title]="'Dọn phòng ' + cleanup() + ' phút'"></span>
                  </button>
                }
                @if (nowLine(); as n) {
                  <span class="cb-tl__now" [style.left.px]="n.left" aria-hidden="true">
                    @if (first) {
                      <span>{{ n.label }}</span>
                    }
                  </span>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class ScheduleTimelineComponent {
  readonly rooms = input.required<TimelineRoom[]>();
  readonly shows = input.required<TimelineShow[]>();
  readonly hourWidth = input(60);
  readonly cleanup = input(15);
  /** Phút từ 00:00 của ngày đang xem; bỏ trống thì không vẽ vạch giờ hiện tại. */
  readonly now = input<number>();
  readonly selected = input<ReadonlySet<string>>(new Set());
  readonly disabled = input(false);
  readonly pick = output<{ id: string; multi: boolean }>();
  readonly createAt = output<{ roomId: string; start: number }>();

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly axis = computed(() => timelineAxis(this.shows(), this.cleanup()));

  protected readonly hours = computed(() => {
    const { startHour, endHour } = this.axis();
    return Array.from({ length: endHour - startHour }, (_, i) => ({ left: i * this.hourWidth(), label: clock((startHour + i) * 60) }));
  });
  protected readonly cleanWidth = computed(() => this.px(this.cleanup()));
  protected readonly rows = computed(() => this.rooms().map((room) => ({ room, blocks: this.drawn(room.id).map((s) => this.block(s, room.name)) })));
  protected readonly nowLine = computed(() => {
    const now = this.now();
    const { startHour, endHour } = this.axis();
    return now === undefined || now < startHour * 60 || now > endHour * 60 ? undefined : { left: this.x(now), label: clock(now) };
  });

  constructor() {
    afterNextRender(() => {
      const line = this.nowLine();
      if (line) this.scroller().nativeElement.scrollLeft = Math.max(0, line.left - 2 * this.hourWidth());
    });
  }

  protected laneClick(e: MouseEvent, roomId: string): void {
    const lane = e.currentTarget as HTMLElement;
    if (this.disabled() || e.target !== lane) return;
    const min = ((e.clientX - lane.getBoundingClientRect().left) / this.hourWidth()) * 60;
    const start = this.axis().startHour * 60 + Math.round(min / 5) * 5;
    if (start < DAY_MIN) this.createAt.emit({ roomId, start });
  }

  /** Trình duyệt chỉ chắc chắn đổi Enter, Space, Shift + Enter thành click; Ctrl/⌘ + Enter phải tự bắt. */
  protected modEnter(e: KeyboardEvent, id: string): void {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (!e.repeat) this.pick.emit({ id, multi: true });
  }

  /** Chrome không tự cuộn khi suất chỉ ló một phần. Bỏ qua focus bằng chuột: khối dời đi giữa cú bấm thì thành bấm chỗ trống. */
  protected reveal(e: FocusEvent): void {
    const el = e.currentTarget as HTMLElement;
    if (el.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Suất hủy nằm dưới, và chỉ vẽ khi không bị suất còn hiệu lực cùng phòng đè giờ. */
  private drawn(roomId: string): TimelineShow[] {
    const list = this.shows().filter((s) => s.roomId === roomId).sort((a, b) => a.start - b.start);
    const live = list.filter((s) => s.status !== 'cancelled');
    const end = (s: TimelineShow) => s.start + s.duration + this.cleanup();
    const free = (c: TimelineShow) => !live.some((s) => s.start < end(c) && c.start < end(s));
    return [...list.filter((s) => s.status === 'cancelled' && free(s)), ...live];
  }

  private block(s: TimelineShow, roomName: string) {
    const [from, to] = [clock(s.start), clock(s.start + s.duration)];
    return {
      id: s.id,
      title: s.title,
      status: s.status,
      icon: s.counterOnly ? 'store' : STATUS_ICON[s.status],
      left: this.x(s.start),
      width: this.px(s.duration),
      color: `var(--movie-${s.color})`,
      time: `${from}–${to}${s.format ? ' · ' + s.format : ''}${s.status === 'draft' ? ' · Nháp' : ''}`,
      aria: `${s.title}, ${roomName}, ${from} đến ${to}, ${STATUS_TEXT[s.status]}${s.counterOnly ? ', chỉ bán ở quầy' : ''}`,
    };
  }

  private px(min: number): number {
    return (min / 60) * this.hourWidth();
  }

  private x(min: number): number {
    return this.px(min - this.axis().startHour * 60);
  }
}
