import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconDirective } from '@cinema/ui';
import { problems, Sketch, stats } from './editor.model';

/** Cột phải của trình vẽ: thống kê và kiểm lỗi. */
@Component({
  selector: 'app-editor-side',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  styles: `
    :host { display: contents; }
    section { gap: 10px; }
    .ad-list > li { padding: 8px 0; }
    .ad-list > li > span:nth-child(2) { flex: 1; }
    .is-standard { border: 1.5px solid var(--seat-available-line); background: var(--seat-available); }
    .is-vip { border: 1.5px solid var(--seat-vip); background: var(--seat-vip-soft); }
    .is-couple { border: 1.5px solid var(--seat-couple); background: var(--seat-couple-soft); }
    .is-blocked { background: var(--seat-blocked); }
    .es-total { justify-content: space-between; padding-top: 4px; border-top: 1px solid var(--line); }
    .es-total .ad-num { font-size: 18px; }
    .es-problem { padding: 10px 12px; font: inherit; text-align: left; }
    .es-problem > svg { color: var(--danger); }
    button.es-problem { cursor: pointer; }
    button.es-problem:hover { border-color: var(--danger); }
    button.es-problem:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .es-ok { align-items: flex-start; gap: 8px; }
    .es-ok > svg { flex: none; color: var(--success); }
  `,
  template: `
    <section class="ad-card ad-pad ad-col" aria-labelledby="ed-stat">
      <h2 id="ed-stat" class="ad-h3">Thống kê</h2>
      <ul class="ad-list">
        @for (s of rows(); track s.label) {
          <li><span class="ad-swatch" [class]="s.swatch"></span><span>{{ s.label }}</span><b class="ad-num">{{ s.value }}</b></li>
        }
      </ul>
      <div class="ad-row es-total"><b>Ghế bán được</b><b class="ad-num">{{ counts().sellable }}</b></div>
    </section>
    <section class="ad-card ad-pad ad-col" aria-labelledby="ed-check">
      <h2 id="ed-check" class="ad-h3">Kiểm lỗi</h2>
      @for (p of problems(); track p.text) {
        @if (p.ids.length) {
          <button type="button" class="ad-banner ad-banner--danger es-problem" (click)="pick.emit(p.ids)"><svg cbIcon name="circle-alert" [size]="18"></svg><span>{{ p.text }}</span></button>
        } @else {
          <div class="ad-banner ad-banner--danger es-problem"><svg cbIcon name="circle-alert" [size]="18"></svg><span>{{ p.text }}</span></div>
        }
      }
      @for (text of oks(); track text) {
        <div class="ad-row es-ok"><svg cbIcon name="circle-check" [size]="18"></svg><span>{{ text }}</span></div>
      }
    </section>
  `,
})
export class EditorSideComponent {
  readonly sketch = input.required<Sketch>();
  readonly problems = input.required<ReturnType<typeof problems>>();
  /** Id các ghế của lỗi vừa bấm. */
  readonly pick = output<string[]>();

  protected readonly counts = computed(() => stats(this.sketch()));
  protected readonly rows = computed(() => {
    const n = this.counts();
    return [
      { label: 'Ghế thường', value: n.standard, swatch: 'is-standard' },
      { label: 'Ghế VIP', value: n.vip, swatch: 'is-vip' },
      { label: 'Ghế đôi', value: `${n.couple} (${n.couple * 2} chỗ)`, swatch: 'is-couple' },
      { label: 'Ghế hỏng, không bán', value: n.broken, swatch: 'is-blocked' },
    ];
  });
  protected readonly oks = computed(() => {
    const { labels } = this.sketch();
    return [`Mọi hàng đều có tên (${labels[0]}–${labels.at(-1)})`, 'Số ghế tự đánh lại sau mỗi lần sửa'];
  });
}
