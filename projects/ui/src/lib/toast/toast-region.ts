import { Component, inject } from '@angular/core';
import { ToastComponent } from './toast';
import { ToastService } from './toast.service';

/** Vùng hiển thị toast; đặt một lần trong App của mỗi ứng dụng. */
@Component({
  selector: 'cb-toast-region',
  imports: [ToastComponent],
  host: { class: 'cb-toast-region' },
  template: `
    @for (t of svc.toasts(); track t.id) {
      <cb-toast [tone]="t.tone ?? 'neutral'" [icon]="t.icon" [title]="t.title" [message]="t.message" [action]="t.action"
        (actionClick)="svc.act(t.id)" (dismiss)="svc.dismiss(t.id)" />
    }
  `,
})
export class ToastRegionComponent {
  protected readonly svc = inject(ToastService);
}
