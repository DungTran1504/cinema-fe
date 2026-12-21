import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BookingApi, OrderView } from '@cinema/api-client';
import { ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, EmptyStateComponent, formatTime, formatVND, IconDirective } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { OrderPoller, POLL_TIMING } from '../../shared/order-poller';
import { NO_ACCESS, orderLink, orderStep } from '../../shared/order-step';
import { loadOrder } from '../../shared/order.store';

/** Màn 5 — Đang xác nhận: quay về từ cổng, hỏi trạng thái đơn tới khi có kết quả rồi sang vé hoặc thất bại. */
@Component({
  selector: 'app-confirm-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsSlotDirective, ButtonComponent, CinemaLogoComponent, EmptyStateComponent, IconDirective],
  templateUrl: './confirm.page.html',
  styleUrl: './confirm.page.css',
})
export class ConfirmPage {
  /** Route param :id — mã đơn. */
  readonly id = input.required<string>();

  private readonly booking = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly timing = inject(POLL_TIMING);
  protected readonly tenant = inject(TenantStore).tenant;
  protected readonly noAccessText = NO_ACCESS;

  protected readonly order = signal<OrderView | undefined>(undefined);
  protected readonly late = signal(false);
  protected readonly noAccess = signal(false);
  private poller?: OrderPoller;

  protected readonly movieLine = computed(() => {
    const o = this.order();
    return o ? `${o.showtime.movieTitle} · ${formatTime(new Date(o.showtime.startsAt))}` : '';
  });
  protected readonly seatText = computed(() => (this.order()?.seats ?? []).map((s) => s.label).join(', '));
  protected readonly amount = computed(() => formatVND(this.order()?.amount ?? 0));
  protected readonly lookupParams = computed(() => {
    const o = this.order();
    return o ? { ma: o.code } : {};
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.id();
      untracked(() => {
        const p = this.start(id);
        onCleanup(() => p?.stop());
      });
    });
    const onVisibility = () => (document.visibilityState === 'hidden' ? this.poller?.pause() : this.poller?.resume());
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  private start(id: string): OrderPoller | undefined {
    this.order.set(undefined);
    this.late.set(false);
    this.noAccess.set(false);
    const stored = loadOrder(id);
    if (!stored) {
      this.noAccess.set(true);
      return undefined;
    }
    const p: OrderPoller = new OrderPoller(() => firstValueFrom(this.booking.getOrder(id, stored.holdToken)), this.timing, {
      order: (o) => {
        const step = orderStep(o.status);
        if (step === 'wait') {
          this.order.set(o);
          return;
        }
        p.stop();
        void this.router.navigate(orderLink(id, step), { replaceUrl: true });
      },
      denied: () => this.noAccess.set(true),
      late: () => this.late.set(true),
    });
    this.poller = p;
    p.start();
    return p;
  }
}
