import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SessionExpiredComponent } from '@cinema/staff';
import { ToastRegionComponent } from '@cinema/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SessionExpiredComponent, ToastRegionComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
