import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastRegionComponent } from '@cinema/ui';
import { SessionExpiredComponent } from './core/session-expired';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SessionExpiredComponent, ToastRegionComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
