import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GemGroup, groupRole } from '../core/game-identity';
import { GameAssets } from '../core/game-assets';
import { GameImage } from './game-image.component';

@Component({ selector: 'app-gem-group', imports: [GameImage], changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gem-group.component.html', styleUrl: './gem-group.component.scss' })
export class GemGroupComponent {
  readonly assets = inject(GameAssets);
  readonly group = input.required<GemGroup>();
  readonly role = computed(() => groupRole(this.group()));
  readonly mainGem = computed(() => this.group().gems.find(gem => gem.main));
  readonly supports = computed(() => this.group().gems.filter(gem => gem.kind === 'support'));
  readonly otherGems = computed(() => this.group().gems.filter(gem => !gem.main && gem.kind !== 'support'));
}
