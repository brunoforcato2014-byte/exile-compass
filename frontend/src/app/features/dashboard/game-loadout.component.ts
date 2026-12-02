import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Build, VariantSelection } from '../../core/models';
import { Equipment, equipmentFor, gemGroupsFor } from '../../core/game-identity';
import { GameAssets } from '../../core/game-assets';
import { GameImage } from '../../shared/game-image.component';

const primarySlots = ['Weapon 1', 'Helmet', 'Weapon 2', 'Gloves', 'Body Armour', 'Boots'];

@Component({ selector: 'app-game-loadout', imports: [GameImage], changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './game-loadout.component.html', styleUrl: './game-loadout.component.scss' })
export class GameLoadout {
  assets = inject(GameAssets);
  build = input.required<Build>(); selection = input.required<VariantSelection>();
  equipment = computed(() => equipmentFor(this.build(), this.selection()));
  mainEquipment = computed(() => primarySlots.map(slot => ({ slot, item: this.equipment().find(item => item.slot === slot) })));
  accessories = computed(() => this.equipment().filter(item => /^(Amulet|Ring [123]|Belt)$/.test(item.slot)));
  flasks = computed(() => this.equipment().filter(item => /^Flask /i.test(item.slot)));
  jewels = computed(() => this.equipment().filter(item => /jewel|abyssal socket/i.test(item.slot)));
  other = computed(() => this.equipment().filter(item => !primarySlots.includes(item.slot) && !this.accessories().includes(item) && !this.flasks().includes(item) && !this.jewels().includes(item)));
  gemGroups = computed(() => gemGroupsFor(this.build(), this.selection()));
  rarity(item: Equipment): string { return `rarity-${item.rarity.toLowerCase()}`; }
}
