import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, input, model, output } from '@angular/core';
import { IconDirective, IconName } from '@cinema/ui';
import { Direction, Tool } from './editor.model';

export const TOOLS: { id: Tool; label: string; icon: IconName; hint: string }[] = [
  { id: 'select', label: 'Chọn', icon: 'mouse-pointer-2', hint: 'Chọn ô để xem' },
  { id: 'standard', label: 'Thường', icon: 'armchair', hint: 'Vẽ ghế thường' },
  { id: 'vip', label: 'VIP', icon: 'star', hint: 'Vẽ ghế VIP' },
  { id: 'couple', label: 'Đôi', icon: 'heart', hint: 'Vẽ ghế đôi, chiếm 2 ô liền' },
  { id: 'aisle', label: 'Lối đi', icon: 'eraser', hint: 'Xóa ô thành lối đi' },
  { id: 'blocked', label: 'Ghế hỏng', icon: 'ban', hint: 'Đánh dấu ghế hỏng, không bán' },
];

/** Thanh công cụ của trình vẽ: công cụ, hoàn tác, chiều đánh số. */
@Component({
  selector: 'app-editor-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: `
    :host { display: contents; }
    .et-row { gap: 10px; }
    .et-dir { font-weight: 600; }
    button:disabled { opacity: 0.45; cursor: default; }
  `,
  template: `
    <div class="ad-row ad-wrap et-row">
      <div class="ad-seg ad-wrap" role="toolbar" aria-label="Công cụ vẽ">
        @for (t of tools; track t.id) {
          <button type="button" [attr.aria-pressed]="t.id === tool()" [title]="t.hint" [tabindex]="t.id === tool() ? 0 : -1" [disabled]="locked()" (click)="tool.set(t.id)" (keydown)="onArrow($event)">
            <svg cbIcon [name]="t.icon" [size]="16"></svg>{{ t.label }}
          </button>
        }
      </div>
      <button type="button" class="ad-iconbtn" aria-label="Hoàn tác" title="Hoàn tác (Ctrl Z)" [disabled]="locked() || !canUndo()" (click)="step(undo)"><svg cbIcon name="undo-2" [size]="18"></svg></button>
      <button type="button" class="ad-iconbtn" aria-label="Làm lại" title="Làm lại (Ctrl Shift Z)" [disabled]="locked() || !canRedo()" (click)="step(redo)"><svg cbIcon name="redo-2" [size]="18"></svg></button>
      <span class="ad-spacer"></span>
      <div class="ad-row et-row">
        <span class="ad-cap et-dir">Đánh số</span>
        <div class="ad-seg" role="group" aria-label="Chiều đánh số ghế">
          <button type="button" [attr.aria-pressed]="dir() === 'ltr'" [disabled]="locked()" (click)="direct.emit('ltr')">Trái → phải</button>
          <button type="button" [attr.aria-pressed]="dir() === 'rtl'" [disabled]="locked()" (click)="direct.emit('rtl')">Phải → trái</button>
        </div>
      </div>
    </div>
  `,
})
export class EditorToolsComponent {
  readonly tool = model.required<Tool>();
  readonly dir = input.required<Direction>();
  readonly canUndo = input(false);
  readonly canRedo = input(false);
  /** Đang lưu hoặc đang xem như khách. */
  readonly locked = input(false);
  readonly undo = output<void>();
  readonly redo = output<void>();
  readonly direct = output<Direction>();

  protected readonly tools = TOOLS;
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  focusTool(): void {
    this.host.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]')?.focus();
  }

  protected onArrow(e: KeyboardEvent): void {
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (TOOLS.findIndex((t) => t.id === this.tool()) + step + TOOLS.length) % TOOLS.length;
    this.tool.set(TOOLS[i].id);
    this.host.querySelectorAll<HTMLElement>('[role="toolbar"] button')[i].focus();
  }

  /** Hết bước thì nút vừa bấm bị khóa: chuyển focus sang nút kia. */
  protected step(kind: { emit(): void }): void {
    kind.emit();
    afterNextRender(() => {
      const at = document.activeElement;
      if (at === document.body || at?.matches(':disabled')) this.host.querySelector<HTMLElement>('.ad-iconbtn:not(:disabled)')?.focus();
    }, { injector: this.injector });
  }
}
