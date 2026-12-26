import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, Injector, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminCinemaView, RoomView, StaffApi } from '@cinema/api-client';
import { LiveIndicatorComponent } from '@cinema/seat-map';
import { ActionsSlotDirective, ButtonComponent, EmptyStateComponent, ErrorStateComponent, IconDirective, SkeletonComponent, StatusBadgeComponent } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { RapStore } from '../../core/rap.store';
import { SessionStore } from '../../core/session.store';
import { LiveData } from '../../shared/live-data';
import { loadFailure } from '../../shared/load-failure';
import { StaleBannerComponent } from '../../shared/stale-banner';
import { CinemaFormComponent } from './cinema-form';
import { RoomMiniComponent } from './room-mini';
import { cinemaLine, roomMix } from './rooms.model';

const POLL_MS = 60_000;

/** Các cụm của rạp và phòng của cụm đang xem; cụm đang xem cũng là cụm ở thanh trên. */
@Component({
  selector: 'app-rooms-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CinemaFormComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconDirective,
    LiveIndicatorComponent,
    RoomMiniComponent,
    SkeletonComponent,
    StaleBannerComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './rooms.page.html',
  styleUrl: './rooms.page.css',
})
export class RoomsPage {
  private readonly staff = inject(StaffApi);
  private readonly injector = inject(Injector);
  protected readonly rap = inject(RapStore);
  protected readonly owner = inject(SessionStore).owner;
  protected readonly cinema = this.rap.cinema;
  private readonly cinemaId = computed(() => this.cinema()?.id);

  protected readonly live = new LiveData<RoomView[]>((id) => this.load(id), POLL_MS);
  protected readonly offline = computed(() => this.live.status() === 'offline');
  protected readonly failure = computed(() => loadFailure(this.live.error(), 'danh sách phòng'));
  protected readonly rooms = computed(() => this.live.data()?.map((r) => ({ ...r, ...roomMix(r) })));

  /** Hộp thêm/sửa đang mở; không có `edit` là thêm mới. */
  protected readonly form = signal<{ edit?: AdminCinemaView } | undefined>(undefined);
  private readonly addButton = viewChild('add', { read: ElementRef<HTMLElement> });
  protected readonly line = cinemaLine;

  constructor() {
    effect(() => {
      const id = this.cinemaId();
      if (id) untracked(() => this.live.open(id));
    });
  }

  protected onSaved(c: AdminCinemaView): void {
    this.form.set(undefined);
    this.rap.selectCinema(c.id);
    // Thêm cụm đầu tiên thì nút vừa bấm mất cùng màn trống.
    afterNextRender(() => document.activeElement === document.body && this.addButton()?.nativeElement.focus(), { injector: this.injector });
  }

  private load(id: string): Promise<RoomView[]> {
    // Số phòng, tên cụm người khác vừa sửa. Lỗi thì giữ danh sách đang có.
    this.rap.refreshCinemas().catch(() => undefined);
    return firstValueFrom(this.staff.rooms(id));
  }
}
