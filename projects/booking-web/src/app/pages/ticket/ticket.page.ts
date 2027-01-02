import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BookingApi, OrderView, toApiError } from '@cinema/api-client';
import {
  ActionsSlotDirective,
  ButtonComponent,
  CinemaLogoComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  IconDirective,
  PosterComponent,
  SkeletonComponent,
  TicketCardComponent,
  TicketCardData,
  ToastService,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { OfflineStateComponent } from '../../shared/offline-state';
import { NO_ACCESS, orderLink, orderStep } from '../../shared/order-step';
import { lastLookup, saveLookup } from '../../shared/lookup.store';
import { loadOrder } from '../../shared/order.store';
import { NoSeatComponent } from './no-seat';
import { SaveTicketComponent } from './save-ticket';
import { TicketImage, TicketPicture } from './ticket-image';
import { ticketCards } from './ticket.model';

type View =
  | { kind: 'loading' }
  | { kind: 'ticket'; order: OrderView }
  | { kind: 'noseat'; order: OrderView }
  | { kind: 'noaccess' }
  | { kind: 'error'; offline: boolean };

/** Màn 6 — Vé điện tử: một QR cho cả đơn hoặc tách từng vé, Lưu vé thành ảnh. */
@Component({
  selector: 'app-ticket-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsSlotDirective,
    ButtonComponent,
    CinemaLogoComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    OfflineStateComponent,
    IconDirective,
    PosterComponent,
    SkeletonComponent,
    TicketCardComponent,
    NoSeatComponent,
    SaveTicketComponent,
  ],
  templateUrl: './ticket.page.html',
  styleUrl: './ticket.page.css',
})
export class TicketPage {
  /** Route param :id — mã đơn. */
  readonly id = input.required<string>();

  private readonly booking = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly image = inject(TicketImage);
  private readonly toast = inject(ToastService);
  protected readonly tenant = inject(TenantStore).tenant;
  protected readonly noAccessText = NO_ACCESS;

  protected readonly view = signal<View>({ kind: 'loading' });
  protected readonly split = signal(false);
  /** Ảnh vé đang mở cho khách lưu (điện thoại). */
  protected readonly picture = signal<TicketPicture | undefined>(undefined);
  private seq = 0;

  protected readonly order = computed(() => {
    const v = this.view();
    return v.kind === 'ticket' ? v.order : undefined;
  });
  protected readonly noSeatOrder = computed(() => {
    const v = this.view();
    return v.kind === 'noseat' ? v.order : undefined;
  });
  protected readonly seatCount = computed(() => this.order()?.seats.length ?? 0);
  protected readonly canSplit = computed(() => (this.order()?.tickets.length ?? 0) > 1);
  protected readonly cards = computed(() => {
    const o = this.order();
    return o ? ticketCards(o, this.tenant()?.name ?? '', this.split()) : [];
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.split.set(false);
        this.picture.set(undefined);
        void this.load(id);
      });
    });
  }

  protected offline(v: View): boolean {
    return v.kind === 'error' && v.offline;
  }

  protected retry(): void {
    void this.load(this.id());
  }

  protected async save(card: TicketCardData): Promise<void> {
    const name = card.page ? `ve-${card.code}-${card.seats[0]}.png` : `ve-${card.code}.png`;
    const id = this.id();
    try {
      const picture = await this.image.make(card, name);
      // Trong lúc tạo ảnh, khách đã sang vé khác hoặc rạp đã hủy đơn.
      if (this.id() !== id || !this.order()) return;
      if (picture.way === 'direct') this.image.download(picture.file);
      else this.picture.set(picture);
    } catch {
      this.toast.show({ tone: 'danger', message: 'Không lưu được vé. Bạn chụp màn hình vé thay thế nhé.' });
    }
  }

  private show(order: OrderView): void {
    this.view.set({ kind: order.status === 'PAID' ? 'ticket' : 'noseat', order });
  }

  /** Bản lưu của Tra cứu có thể đã cũ (rạp vừa hủy đơn): tra lại đúng một lần. Lỗi hay tra cứu quá nhiều thì vẫn dùng bản lưu. */
  private async recheck(old: OrderView, my: number): Promise<void> {
    if (!old.phone) return;
    const now = await firstValueFrom(this.booking.lookup(old.code, old.phone)).catch(() => undefined);
    // Trong lúc chờ khách đã mở hoặc tra cứu đơn khác.
    if (!now || my !== this.seq || lastLookup()?.id !== now.id) return;
    saveLookup(now);
    if (orderStep(now.status) === 'ticket') this.show(now);
  }

  private async load(id: string): Promise<void> {
    const my = ++this.seq;
    this.view.set({ kind: 'loading' });
    const stored = loadOrder(id);
    const looked = stored ? null : lastLookup();
    if (!stored && looked?.id !== id) {
      this.view.set({ kind: 'noaccess' });
      return;
    }
    try {
      // Mở từ tra cứu: đơn đã có sẵn, không cần token.
      const o = stored ? await firstValueFrom(this.booking.getOrder(id, stored.holdToken)) : looked!;
      if (my !== this.seq) return;
      const step = orderStep(o.status);
      if (step !== 'ticket') {
        void this.router.navigate(orderLink(id, step), { replaceUrl: true });
        return;
      }
      this.show(o);
      if (!stored) void this.recheck(o, my);
    } catch (e) {
      if (my !== this.seq) return;
      const err = toApiError(e);
      this.view.set(err.status === 403 || err.status === 404 ? { kind: 'noaccess' } : { kind: 'error', offline: err.code === 'NETWORK' });
    }
  }
}
