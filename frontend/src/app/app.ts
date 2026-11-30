import { Component, inject, signal, ViewEncapsulation } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideAngularModule, Compass, LayoutDashboard, Swords, FlaskConical, Sparkles, MoreHorizontal, Activity } from 'lucide-angular';
import { AppState } from './core/app-state.service';
import { ApiService } from './core/api.service';
@Component({ selector:'app-root', imports:[RouterLink, RouterLinkActive, RouterOutlet, LucideAngularModule], templateUrl:'./app.html', styleUrl:'./app.scss', encapsulation:ViewEncapsulation.None })
export class App {
  state=inject(AppState); api=inject(ApiService); health=signal<'checking'|'online'|'offline'>('checking');
  readonly icons={Compass,LayoutDashboard,Swords,FlaskConical,Sparkles,MoreHorizontal,Activity};
  nav=[['dashboard','Overview',LayoutDashboard],['builds','Builds',Swords],['simulator','Simulator',FlaskConical],['recommendations','Recommendations',Sparkles],['comparison','Comparison',Activity],['settings','Settings',MoreHorizontal]] as const;
  constructor(){ this.api.health().subscribe({next:()=>this.health.set('online'),error:()=>this.health.set('offline')}); }
}
