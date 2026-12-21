import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, Injector, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, BookingApi, OrderView, toApiError } from '@cinema/api-client';
import {
  AgeRatingComponent,
  ButtonComponent,
  CinemaLogoComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  FieldComponent,
  FieldInputDirective,
  IconDirective,
  PosterComponent,
  StatusBadgeComponent,
  toRating,
} from '@cinema/ui';
import { firstValueFrom } from 'rxjs';
import { TenantStore } from '../../core/tenant.store';
import { lastLookup, saveLookup } from '../../shared/lookup.store';
import { lookupSeatLines, LookupErrors, normalizeCode, resultMeta, validateLookup } from './lookup.model';

type Result = { kind: 'none' } | { kind: 'ok'; order: OrderView } | { kind: 'error'; error: ApiError };

/** Màn 9 — Tra cứu vé bằng mã đơn + SĐT; kết quả giữ ở sessionStorage để mở vé không cần token. */
@Component({
  selector: 'app-lookup-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AgeRatingComponent,
    ButtonComponent,
    CinemaLogoComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FieldComponent,
    FieldInputDirective,
    IconDirective,
    PosterComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './lookup.page.html',
  styleUrl: './lookup.page.css',
})
export class LookupPage {
  /** Query ?ma= — chỉ mã đơn, không bao giờ có SĐT. */
  readonly ma = input<string>();

  private readonly booking = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly tenant = inject(TenantStore).tenant;

  protected readonly code = signal('');
  protected readonly phone = signal('');
  protected readonly errors = signal<LookupErrors>({});
  protected readonly busy = signal(false);
  protected readonly result = signal<Result>({ kind: 'none' });
  private seq = 0;

  protected readonly order = computed(() => {
    const r = this.result();
    return r.kind === 'ok' ? r.order : undefined;
  });
  protected readonly meta = computed(() => {
    const o = this.order();
    return o ? resultMeta(o) : undefined;
  });
  protected readonly lines = computed(() => {
    const o = this.order();
    return o ? lookupSeatLines(o) : [];
  });
  protected readonly err = computed(() => {
    const r = this.result();
    return r.kind === 'error' ? r.error : undefined;
  });

  constructor() {
    effect(() => {
      const ma = this.ma();
      untracked(() => this.fromQuery(ma));
    });
  }

  protected toRating = toRating;

  protected set(field: 'code' | 'phone', e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    (field === 'code' ? this.code : this.phone).set(v);
    if (this.errors()[field]) this.errors.update((x) => ({ ...x, [field]: undefined }));
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const f = { code: this.code(), phone: this.phone() };
    const errs = validateLookup(f);
    this.errors.set(errs);
    const first = errs.code ? '#lk-code' : errs.phone ? '#lk-phone' : null;
    if (first) {
      this.host.querySelector<HTMLInputElement>(first)?.focus();
      return;
    }
    const my = ++this.seq;
    const code = normalizeCode(f.code);
    this.busy.set(true);
    try {
      const o = await firstValueFrom(this.booking.lookup(code, f.phone.trim()));
      if (my !== this.seq) return;
      saveLookup(o);
      this.result.set({ kind: 'ok', order: o });
      void this.router.navigate([], { queryParams: { ma: code }, replaceUrl: true });
    } catch (e) {
      if (my !== this.seq) return;
      this.result.set({ kind: 'error', error: toApiError(e) });
    } finally {
      if (my === this.seq) this.busy.set(false);
    }
  }

  protected open(o: OrderView): void {
    saveLookup(o);
    void this.router.navigate(['/don', o.id, 've']);
  }

  private fromQuery(ma: string | undefined): void {
    const code = normalizeCode(ma ?? '');
    if (!code || code === normalizeCode(this.code())) return;
    this.code.set(code);
    const last = lastLookup();
    if (last && normalizeCode(last.code) === code) this.result.set({ kind: 'ok', order: last });
    afterNextRender(() => this.host.querySelector<HTMLInputElement>('#lk-phone')?.focus(), { injector: this.injector });
  }
}
