import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { GameAssets } from '../core/game-assets';

@Component({ selector: 'app-game-image', changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.fallback]': "!!source()?.includes('/slots/')" },
  template: `@if(source();as url){<img [src]="url" [alt]="alt()" loading="lazy" decoding="async" (error)="failed(url)" />}@else{<span class="image-fallback" [attr.aria-label]="alt()"></span>}`,
  styles: [`:host{display:grid;place-items:center;overflow:hidden}img{display:block;width:100%;height:100%;object-fit:contain}:host(.fallback) img{opacity:.34;filter:grayscale(1) brightness(.7)}.image-fallback{display:block;width:55%;height:55%;border:1px solid currentColor;border-radius:4px;opacity:.22;transform:rotate(45deg)}`] })
export class GameImage {
  private assets = inject(GameAssets);
  candidates = input.required<string[]>(); alt = input.required<string>();
  private revision = signal(0);
  source = computed(() => { this.revision(); return this.assets.available(this.candidates())[0]; });
  failed(url: string) { this.assets.markFailed(url); this.revision.update(value => value + 1); }
}
