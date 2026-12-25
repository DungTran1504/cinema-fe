import { Component, effect, inject, signal } from '@angular/core';
import {
  ActionsSlotDirective, AgeRatingComponent, BottomSheetComponent, BrandScopeDirective, ButtonComponent, DialogComponent,
  DrawerComponent, EmptyStateComponent, ERROR_KINDS, ErrorStateComponent, FieldComponent, FieldInputDirective,
  FieldSuffixDirective, FooterSlotDirective, IconDirective, IconName, ICONS, Rating, RATINGS, SkeletonComponent,
  STATUSES, StatusBadgeComponent, SwitchComponent, TabItem, TabsComponent, ToastComponent, ToastService, Tone,
} from '@cinema/ui';
import { DsAdmin } from './ds-admin';
import { DsBrowse } from './ds-browse';
import { DsEditor } from './ds-editor';
import { DsSeats } from './ds-seats';
import { DsTicket } from './ds-ticket';

/** Trang xem mọi biến thể component của lib ui, theme tối/sáng. */
@Component({
  selector: 'app-ds-page',
  imports: [
    ActionsSlotDirective, AgeRatingComponent, BottomSheetComponent, BrandScopeDirective, ButtonComponent, DialogComponent,
    DrawerComponent, EmptyStateComponent, ErrorStateComponent, FieldComponent, FieldInputDirective, FieldSuffixDirective,
    FooterSlotDirective, IconDirective, SkeletonComponent, StatusBadgeComponent, SwitchComponent, TabsComponent, ToastComponent,
    DsAdmin,
    DsBrowse,
    DsEditor,
    DsSeats,
    DsTicket,
  ],
  templateUrl: './ds.page.html',
})
export class DsPage {
  private readonly toast = inject(ToastService);

  protected readonly theme = signal<string | undefined>('dark');
  protected readonly themes: TabItem[] = [
    { value: 'dark', label: 'Tối' },
    { value: 'light', label: 'Sáng' },
  ];
  protected readonly icons = Object.keys(ICONS) as IconName[];
  protected readonly variants = ['primary', 'secondary', 'ghost', 'danger'] as const;
  protected readonly sizes = ['sm', 'md', 'lg', 'xl'] as const;
  protected readonly statuses = Object.keys(STATUSES);
  protected readonly ratings = Object.keys(RATINGS) as Rating[];
  protected readonly errorKinds = Object.keys(ERROR_KINDS) as (keyof typeof ERROR_KINDS)[];
  protected readonly tones: Tone[] = ['neutral', 'info', 'success', 'warning', 'danger'];
  protected readonly dialogTones = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
  protected readonly tabItems: TabItem[] = [
    { value: 'dang-chieu', label: 'Đang chiếu', count: 12 },
    { value: 'sap-chieu', label: 'Sắp chiếu', count: 5 },
  ];
  protected readonly payItems: TabItem[] = [
    { value: 'cash', label: 'Tiền mặt', icon: 'banknote' },
    { value: 'card', label: 'Thẻ', icon: 'credit-card' },
  ];

  protected readonly tab = signal<string | undefined>('dang-chieu');
  protected readonly pay = signal<string | undefined>('cash');
  protected readonly online = signal(true);
  protected readonly vibrate = signal(false);
  protected readonly dialogTone = signal<(typeof this.dialogTones)[number]>('warning');
  protected readonly dialogOpen = signal(false);
  protected readonly drawerOpen = signal(false);
  protected readonly sheetOpen = signal(false);

  constructor() {
    effect(() => document.documentElement.setAttribute('data-theme', this.theme() ?? 'dark'));
  }

  protected showToast(tone: Tone): void {
    this.toast.show({ tone, title: 'Ghế F7 vừa có người khác chọn', message: 'Bạn chọn ghế khác nhé.' });
  }
}
