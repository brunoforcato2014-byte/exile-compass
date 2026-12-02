import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Build, VariantSelection } from '../../core/models';
import { equipmentFor, fixedEquipmentFor, fixedFlasksFor, fixedSlots, gemGroupsFor } from '../../core/game-identity';
import { EquipmentSlot } from '../../shared/equipment-slot.component';
import { GemGroupComponent } from '../../shared/gem-group.component';

@Component({ selector: 'app-game-loadout', imports: [EquipmentSlot, GemGroupComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './game-loadout.component.html', styleUrl: './game-loadout.component.scss' })
export class GameLoadout {
  build = input.required<Build>(); selection = input.required<VariantSelection>();
  equipment = computed(() => equipmentFor(this.build(), this.selection()));
  mainEquipment = computed(() => fixedEquipmentFor(this.build(), this.selection()).slice(0, 6));
  accessories = computed(() => fixedEquipmentFor(this.build(), this.selection()).slice(6));
  flasks = computed(() => fixedFlasksFor(this.build(), this.selection()));
  other = computed(() => this.equipment().filter(item => !fixedSlots.includes(item.slot as typeof fixedSlots[number]) && !/^Flask [1-5]$/.test(item.slot)));
  gemGroups = computed(() => gemGroupsFor(this.build(), this.selection()));
  mainGroup = computed(() => this.gemGroups().find(group => group.main));
  secondaryGroups = computed(() => this.gemGroups().filter(group => !group.main));
}
