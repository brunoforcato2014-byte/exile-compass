import { Component, inject, signal, ViewEncapsulation } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideAngularModule, Compass, LayoutDashboard, Swords, FlaskConical, Sparkles, MoreHorizontal, Activity, Settings, PanelLeftClose, PanelLeftOpen, X } from 'lucide-angular';
import { AppState } from './core/app-state.service';
import { ApiService } from './core/api.service';
import { standaloneMode } from './core/runtime-mode';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, LucideAngularModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  encapsulation: ViewEncapsulation.None
})
export class App {
  state = inject(AppState);
  private api = inject(ApiService);
  readonly standalone = standaloneMode();
  health = signal<'checking' | 'online' | 'offline'>('checking');
  collapsed = signal(false);
  moreOpen = signal(false);
  readonly icons = { Compass, MoreHorizontal, PanelLeftClose, PanelLeftOpen, X };
  readonly nav = [
    ['dashboard', 'Overview', LayoutDashboard],
    ['builds', 'Builds', Swords],
    ['simulator', 'Simulator', FlaskConical],
    ['recommendations', 'Recommendations', Sparkles],
    ['comparison', 'Comparison', Activity],
    ['settings', 'Settings', Settings]
  ] as const;

  constructor() {
    if (!this.standalone) this.api.health().subscribe({ next: () => this.health.set('online'), error: () => this.health.set('offline') });
  }
}
