import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GameAssets } from '../core/game-assets';
import { GameImage } from './game-image.component';

@Component({ selector: 'app-character-portrait', imports: [GameImage], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="portrait" [class.defense]="tone() === 'defense'" [class.large]="large()"><app-game-image [candidates]="sources()" [alt]="label()" /></div>`,
  styleUrl: './character-portrait.component.scss' })
export class CharacterPortrait {
  private assets = inject(GameAssets);
  className = input<string>(); ascendancy = input<string>(); tone = input<'gold' | 'defense'>('gold'); large = input(false);
  label = computed(() => [this.className(), this.ascendancy()].filter(Boolean).join(', ') || 'Class unavailable');
  sources = computed(() => this.assets.portrait(this.className(), this.ascendancy()));
}
