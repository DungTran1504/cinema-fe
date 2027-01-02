import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BottomSheetComponent, ButtonComponent, FooterSlotDirective } from '@cinema/ui';
import { TicketImage, TicketPicture } from './ticket-image';

/** Ảnh vé trên điện thoại: thấy ảnh rồi mới lưu, máy không tải được thì khách vẫn nhấn giữ hoặc chụp màn hình. */
@Component({
  selector: 'app-save-ticket',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheetComponent, ButtonComponent, FooterSlotDirective],
  styles: `
    .st { display: flex; flex-direction: column; gap: var(--space-3); text-align: center; }
    .st p { margin: 0; }
    .st-else { color: var(--ink-muted); font-size: 14px; line-height: 20px; }
    .st-img { display: block; width: min(100%, 260px); margin: 0 auto; border-radius: var(--radius-md); }
  `,
  template: `
    <cb-bottom-sheet title="Ảnh vé" (dismiss)="dismiss.emit()">
      <div class="st">
        <p>{{ how() }}</p>
        <img class="st-img" [src]="picture().src" [alt]="picture().alt" />
        <p class="st-else" role="status">{{ otherwise() }}</p>
      </div>
      @if (picture().way !== 'hold') {
        <button cbButton cbFooter variant="primary" size="lg" icon="download" [block]="true" (click)="save()">{{ picture().way === 'share' ? 'Lưu ảnh' : 'Tải ảnh' }}</button>
      }
    </cb-bottom-sheet>
  `,
})
export class SaveTicketComponent {
  readonly picture = input.required<TicketPicture>();
  readonly dismiss = output<void>();

  private readonly image = inject(TicketImage);
  private readonly failed = signal(false);

  protected readonly how = computed(() => {
    switch (this.picture().way) {
      case 'share':
        return 'Bấm Lưu ảnh rồi chọn “Lưu hình ảnh”, vé sẽ nằm trong ứng dụng Ảnh.';
      case 'hold':
        return 'Nhấn giữ vào ảnh rồi chọn lưu ảnh.';
      default:
        return 'Bấm Tải ảnh, vé sẽ nằm trong thư mục Tải xuống.';
    }
  });
  protected readonly otherwise = computed(() => {
    if (this.picture().way === 'hold') return 'Không lưu được thì bạn chụp màn hình, mã vẫn soát vé được.';
    return `${this.failed() ? 'Máy không mở được bảng lưu ảnh. Bạn' : 'Không lưu được thì bạn'} nhấn giữ vào ảnh hoặc chụp màn hình, mã vẫn soát vé được.`;
  });

  protected async save(): Promise<void> {
    const { file, way } = this.picture();
    if (way !== 'share') return this.image.download(file);
    this.failed.set(false);
    // Không khóa nút trong lúc chờ: có bản iOS lưu xong mà lời gọi không bao giờ trả về.
    this.failed.set(!(await this.image.share(file)));
  }
}
