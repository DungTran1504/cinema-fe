import { Directive } from '@angular/core';

/** Đánh dấu nút hành động chiếu vào khối actions (EmptyState, ErrorState, Dialog). */
@Directive({ selector: '[cbActions]' })
export class ActionsSlotDirective {}

/** Đánh dấu nội dung chân (Drawer, BottomSheet). */
@Directive({ selector: '[cbFooter]' })
export class FooterSlotDirective {}
