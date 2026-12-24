import { Component, computed, contentChild, effect, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { IconDirective } from '../icon/icon';
import { IconName } from '../icon/icons-data';
import { ActionsSlotDirective } from '../slots';
import { ModalDirective } from './modal';

type DialogTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';
const TONE_ICON: Record<DialogTone, IconName> = { warning: 'clock', danger: 'circle-alert', success: 'circle-check', info: 'info', neutral: 'info' };
let uid = 0;

/** Hộp thoại xác nhận/thông báo. dismissible=false: không có nút đóng, Esc và nền không đóng. */
@Component({
  selector: 'cb-dialog',
  imports: [IconDirective, ModalDirective],
  styles: ':host { display: contents; }',
  template: `
    @if (open()) {
      <div class="cb-layer cb-dialog-layer" [class.cb-layer--contained]="contained()">
        <!-- detail > 1: cú thứ hai của lần bấm đúp nút mở. -->
        <div class="cb-scrim" (click)="$event.detail < 2 && dismissible() && backdropDismiss() && dismiss.emit()" aria-hidden="true"></div>
        <div cbModal [cbModalContained]="contained()" [cbModalDismissible]="dismissible()" (cbModalDismiss)="dismiss.emit()"
          class="cb-dialog" [class]="'cb-dialog--' + tone()" [attr.role]="role()" aria-modal="true"
          [attr.aria-labelledby]="id + '-t'" [attr.aria-describedby]="description() ? id + '-d' : null">
          @if (dismissible()) {
            <button type="button" class="cb-iconbtn cb-dialog__close" aria-label="Đóng" (click)="dismiss.emit()">
              <svg cbIcon name="x" [size]="20"></svg>
            </button>
          }
          <div class="cb-dialog__icon"><svg cbIcon [name]="icon() ?? toneIcon()" [size]="24"></svg></div>
          <h2 class="cb-dialog__title" [id]="id + '-t'">{{ title() }}</h2>
          @if (description()) {
            <p class="cb-dialog__desc" [id]="id + '-d'">{{ description() }}</p>
          }
          <div #body class="cb-dialog__body" [style.display]="hasBody() ? null : 'none'"><ng-content /></div>
          @if (actions()) {
            <div class="cb-dialog__actions"><ng-content select="[cbActions]" /></div>
          }
        </div>
      </div>
    }
  `,
})
export class DialogComponent {
  readonly open = input(true);
  readonly tone = input<DialogTone>('neutral');
  readonly icon = input<IconName>();
  readonly title = input.required<string>();
  readonly description = input<string>();
  readonly dismissible = input(true);
  /** false: bấm nền không đóng (hộp có ô đang điền); Esc và nút đóng vẫn đóng. */
  readonly backdropDismiss = input(true);
  readonly contained = input(false);
  readonly dismiss = output<void>();

  protected readonly id = `cb-dlg${++uid}`;
  protected readonly actions = contentChild(ActionsSlotDirective);
  protected readonly role = computed(() => (this.tone() === 'danger' || this.tone() === 'warning' ? 'alertdialog' : 'dialog'));
  protected readonly toneIcon = computed(() => TONE_ICON[this.tone()]);
  // Hiện sẵn, để ô data-autofocus trong thân nhận được focus ngay khi mở.
  protected readonly hasBody = signal(true);
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  constructor() {
    // .cb-dialog__body có margin-top: không có nội dung thì ẩn; theo dõi để nội dung hiện muộn vẫn thấy.
    effect((onCleanup) => {
      const el = this.body()?.nativeElement;
      if (!el) return;
      const check = () => this.hasBody.set([...el.childNodes].some((n) => n.nodeType === 1 || (n.nodeType === 3 && !!n.textContent?.trim())));
      check();
      const watch = new MutationObserver(check);
      watch.observe(el, { childList: true, subtree: true, characterData: true });
      onCleanup(() => watch.disconnect());
    });
  }
}
