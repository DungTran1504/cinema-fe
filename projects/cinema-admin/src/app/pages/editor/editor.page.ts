import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, RoomView, StaffApi } from '@cinema/api-client';
import { PaintCell, SEAT_TYPES, SeatMapComponent } from '@cinema/seat-map';
import { ActionsSlotDirective, ButtonComponent, DialogComponent, ErrorStateComponent, FieldComponent, FieldInputDirective, IconDirective, SkeletonComponent, ToastService } from '@cinema/ui';
import { Subscription } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { loadFailure } from '../../shared/load-failure';
import { tidy } from '../../shared/name-key';
import { UnsavedChanges } from '../../shared/unsaved-changes';
import { CustomerPreviewComponent, NO_PRICES } from './customer-preview';
import { EditorSideComponent } from './editor-side';
import { EditorToolsComponent, TOOLS } from './editor-tools';
import { changedCells, Direction, fromLayout, History, paint, problems, Sketch, stats, Tool, toLayout, toRoom } from './editor.model';
import { nextRoomName, RoomSaver, sameRoom } from './room-save';
import { SizeDialogComponent } from './size-dialog';

/** Một bước hoàn tác. */
interface Drawing {
  sketch: Sketch;
  dir: Direction;
}

/** Lưới trống phía sau hộp Bắt đầu sơ đồ. */
const BLANK: Drawing = { sketch: { labels: [...'ABCDEFGHIJ'], cells: Array.from({ length: 10 }, () => Array(14).fill(null)) }, dir: 'ltr' };

/** Vẽ sơ đồ ghế của một phòng. Không tự hỏi lại server: chỉ so phiên bản lúc lưu. */
@Component({
  selector: 'app-editor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)', '(window:online)': 'online.set(true)', '(window:offline)': 'online.set(false)' },
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CustomerPreviewComponent,
    DialogComponent,
    EditorSideComponent,
    EditorToolsComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    IconDirective,
    SeatMapComponent,
    SizeDialogComponent,
    SkeletonComponent,
  ],
  templateUrl: './editor.page.html',
  styleUrl: './editor.page.css',
})
export class EditorPage {
  /** Sửa phòng này; trống là thêm phòng vào `cinemaId`. */
  readonly roomId = input<string>();
  readonly cinemaId = input<string>();

  private readonly staff = inject(StaffApi);
  private readonly rap = inject(RapStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly tools = viewChild(EditorToolsComponent);

  private loads = Subscription.EMPTY;
  protected readonly view = signal<'loading' | 'editor' | 'missing' | 'error'>('loading');
  private readonly loadError = signal<ApiError | undefined>(undefined);
  protected readonly loadFailure = computed(() => loadFailure(this.loadError(), 'sơ đồ phòng'));
  protected readonly online = signal(navigator.onLine);

  /** Đổi mỗi lần mở phòng: việc đang chờ của phòng cũ thì bỏ. */
  private readonly saver = signal<RoomSaver | undefined>(undefined);
  protected readonly base = computed(() => this.saver()?.base());
  /** Cụm của phòng, không theo ô chọn cụm ở thanh trên. */
  protected readonly cinemaOf = computed(() => this.saver()?.cinemaId ?? '');
  protected readonly cinemaName = computed(() => this.rap.cinemas().find((c) => c.id === this.cinemaOf())?.name);

  protected readonly name = signal('');
  protected readonly history = signal(new History(BLANK));
  protected readonly sketch = computed(() => this.history().value.sketch);
  protected readonly dir = computed(() => this.history().value.dir);
  protected readonly tool = signal<Tool>('select');
  /** Đang ở hộp Bắt đầu sơ đồ. */
  protected readonly starting = signal(false);
  protected readonly sizing = signal(false);
  protected readonly previewing = signal(false);
  protected readonly saving = signal(false);

  private readonly layout = computed(() => toLayout(this.sketch(), this.dir()));
  private readonly body = computed(() => ({ name: tidy(this.name()), layout: this.layout() }));
  private readonly original = computed(() => {
    const base = this.base();
    if (!base) return undefined;
    const { sketch, dir, custom } = fromLayout(base.layout);
    return { custom, body: { name: tidy(base.name), layout: toLayout(sketch, dir) } };
  });
  protected readonly custom = computed(() => !!this.original()?.custom);
  private readonly dirty = computed(() => {
    if (this.view() !== 'editor' || this.starting()) return false;
    // Hoàn tác về đầu cũng chưa xong: server có thể đang giữ bản vừa gửi.
    if (this.saver()?.unclear()) return true;
    const before = this.original();
    return !before || !sameRoom(before.body, this.body());
  });

  protected readonly problems = computed(() => (this.starting() ? [] : problems(this.sketch(), this.dir())));
  protected readonly nameError = computed(() => {
    const name = tidy(this.name());
    if (!name) return 'Bạn nhập tên phòng nhé';
    const other = this.saver()?.taken(name);
    return other && `Cụm này đã có ${other.name}`;
  });
  private readonly failed = signal<string | undefined>(undefined);
  protected readonly failure = computed(() => this.failed() ?? (this.online() ? undefined : 'Mất kết nối mạng. Nút lưu mở lại khi có mạng.'));
  /** Bản người khác vừa lưu. */
  protected readonly moved = signal<RoomView | undefined>(undefined);
  protected readonly replacing = signal(false);
  protected readonly ready = computed(() => !this.saving() && this.online() && !this.nameError() && !this.problems().length);
  protected readonly canSave = computed(() => this.ready() && this.dirty() && !this.moved());

  protected readonly heading = computed(() => {
    const name = this.view() === 'editor' && (this.base()?.name ?? (tidy(this.name()) || 'Phòng mới'));
    return `Trình vẽ sơ đồ ghế${name ? ` · ${name}` : ''}`;
  });
  /** Không kèm tên phòng, để gõ tên không vẽ lại cả sơ đồ. */
  protected readonly room = computed(() => toRoom('', this.sketch(), this.dir()));
  /** Id của cb-seat-map; ô đổi loại thì id đổi, nên hễ sơ đồ đổi là bỏ chọn. */
  protected readonly selection = linkedSignal<Sketch, ReadonlySet<string>>({ source: this.sketch, computation: () => new Set() });
  protected readonly marked = computed(() => new Set(this.selection().size ? this.selection() : this.problems().flatMap((p) => p.ids)));
  protected readonly selected = computed(() => {
    const ids = this.selection();
    const seats = this.room().rows.flatMap((r) => r.cells).filter((s) => ids.has(s.id));
    if (!ids.size) return undefined;
    if (ids.size > 1 || !seats.length) return `Đang chọn ${ids.size + seats.filter((s) => s.span === 2).length} ô`;
    const [{ label, type, status }] = seats;
    return `Đang chọn ${label} · ${SEAT_TYPES[type]}${status === 'blocked' ? ' · hỏng' : ''}`;
  });
  protected readonly spoken = signal('');

  protected readonly mapHeight = 540;
  protected readonly noPrices = NO_PRICES;

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(UnsavedChanges).track(this.dirty, destroyRef);
    destroyRef.onDestroy(() => this.leave());
    // /cum-rap/phong/a sang /cum-rap/phong/b vẫn là component này.
    effect(() => {
      this.roomId();
      this.cinemaId();
      untracked(() => this.open());
    });
  }

  protected open(): void {
    this.leave();
    this.view.set('loading');
    this.tool.set('select');
    const [roomId, cinemaId] = [this.roomId(), this.cinemaId()];
    if (roomId) this.loads = this.staff.room(roomId).subscribe({ next: (room) => this.openRoom(room), error: (e: ApiError) => this.refuse(e) });
    else if (cinemaId && this.rap.cinemas().some((c) => c.id === cinemaId))
      this.loads = this.staff.rooms(cinemaId).subscribe({ next: (rooms) => this.startRoom(cinemaId, rooms), error: (e: ApiError) => this.refuse(e) });
    else this.view.set('missing');
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.altKey || this.view() !== 'editor') return;
    // Trong ô chữ thì trình duyệt tự hoàn tác; đang mở hộp thoại thì trang phía sau đứng yên.
    if ((e.target as Element).closest?.('input, textarea, select, [aria-modal="true"]')) return;
    e.preventDefault();
    if (e.shiftKey) this.redo();
    else this.undo();
  }

  protected undo(): void {
    if (!this.locked()) this.history.update((h) => h.undo());
  }

  protected redo(): void {
    if (!this.locked()) this.history.update((h) => h.redo());
  }

  protected direct(dir: Direction): void {
    this.push({ sketch: this.sketch(), dir });
  }

  protected locked(): boolean {
    return this.saving() || this.previewing();
  }

  protected onPaint(at: PaintCell[]): void {
    if (this.saving()) return;
    const tool = this.tool();
    if (tool === 'select') {
      this.selection.set(new Set(at.map((c) => c.seatId ?? `cell:${c.row}:${c.col}`)));
      return this.say(this.selected()!);
    }
    const before = this.sketch();
    const after = paint(before, tool, at);
    if (after === before) return;
    this.push({ sketch: after, dir: this.dir() });
    const n = changedCells(before, after);
    if (tool === 'blocked' && stats(after).broken < stats(before).broken) this.say(`Đã bỏ dấu hỏng ${n} ô`);
    else this.say(`Đã tô ${n} ô: ${TOOLS.find((t) => t.id === tool)!.label}`);
  }

  protected pick(ids: string[]): void {
    this.previewing.set(false);
    this.selection.set(new Set(ids));
  }

  protected begin(sketch: Sketch): void {
    this.starting.set(false);
    this.history.set(new History({ sketch, dir: 'ltr' }));
    this.focusTool();
  }

  protected resize(sketch: Sketch): void {
    this.sizing.set(false);
    this.push({ sketch, dir: this.dir() });
  }

  protected toList(): void {
    void this.router.navigateByUrl('/cum-rap');
  }

  protected async save(): Promise<void> {
    const saver = this.saver();
    if (!saver || !this.canSave()) return;
    this.failed.set(undefined);
    this.saving.set(true);
    const { saved, moved, failed } = await saver.save(this.body());
    if (saved) this.toast.show({ tone: 'success', message: `Đã lưu ${saved.name}` });
    if (this.saver() !== saver) return;
    this.saving.set(false);
    this.moved.set(moved);
    this.failed.set(failed);
    if (!saved) return this.focusProblem();
    // Hết thay đổi rồi mới chuyển trang, không thì bị hỏi.
    this.edit(saved);
    this.rap.selectCinema(saver.cinemaId);
    this.toList();
  }

  protected overwrite(): void {
    const theirs = this.moved();
    if (!theirs || !this.ready()) return;
    this.saver()?.overwrite(theirs);
    this.moved.set(undefined);
    void this.save();
  }

  protected takeNew(): void {
    const theirs = this.moved();
    if (!theirs) return;
    const rooms = this.saver()?.rooms() ?? [];
    this.edit(theirs, rooms);
    this.focusTool();
  }

  private openRoom(room: RoomView): void {
    this.edit(room);
    this.view.set('editor');
    const saver = this.saver();
    // Chỉ để báo trùng tên; lỗi thì thôi.
    this.loads = this.staff.rooms(room.cinemaId).subscribe({ next: (rooms) => saver?.rooms.set(rooms), error: () => undefined });
  }

  private startRoom(cinemaId: string, rooms: RoomView[]): void {
    this.reset(new RoomSaver(this.staff, cinemaId), rooms, nextRoomName(rooms), BLANK);
    this.starting.set(true);
    this.view.set('editor');
  }

  /** Bắt đầu lại từ bản `room` của server. */
  private edit(room: RoomView, rooms: RoomView[] = []): void {
    const { sketch, dir } = fromLayout(room.layout);
    this.reset(new RoomSaver(this.staff, room.cinemaId, room), rooms, room.name, { sketch, dir });
  }

  private reset(saver: RoomSaver, rooms: RoomView[], name: string, drawing: Drawing): void {
    saver.rooms.set(rooms);
    this.saver.set(saver);
    this.name.set(name);
    this.history.set(new History(drawing));
    for (const s of [this.failed, this.moved]) s.set(undefined);
    for (const s of [this.starting, this.sizing, this.previewing, this.replacing, this.saving]) s.set(false);
  }

  private refuse(e: ApiError): void {
    this.loadError.set(e);
    // 400: địa chỉ không phải mã phòng.
    this.view.set(e.status === 404 || e.status === 400 ? 'missing' : 'error');
  }

  private leave(): void {
    this.loads.unsubscribe();
    this.saver()?.stop();
    this.saver.set(undefined);
  }

  /** Không đổi gì thì không thành một bước hoàn tác. */
  private push(d: Drawing): void {
    const { sketch, dir } = this.history().value;
    if (d.sketch !== sketch || d.dir !== dir) this.history.update((h) => h.push(d));
  }

  /** Trùng câu trước thì thêm một dấu cách, không thì trình đọc màn hình im lặng. */
  private say(text: string): void {
    this.spoken.update((old) => (old === text ? `${text}\u00a0` : text));
  }

  private focusTool(): void {
    afterNextRender(() => this.tools()?.focusTool(), { injector: this.injector });
  }

  /** Nút Lưu vừa khóa làm rơi focus: về ô tên khi tên sai, không thì về nút dùng tiếp được. */
  private focusProblem(): void {
    const $ = (sel: string) => this.host.querySelector<HTMLElement>(sel);
    afterNextRender(
      () => {
        if (document.activeElement === document.body || document.activeElement?.matches(':disabled')) ($('[aria-invalid="true"]') ?? $('.ed-take') ?? $('.ed-save'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
