import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Equipment } from '../core/game-identity';
import { GameAssets } from '../core/game-assets';
import { GameImage } from './game-image.component';

@Component({
  selector: 'app-equipment-slot', imports: [GameImage], changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equipment-slot.component.html', styleUrl: './equipment-slot.component.scss',
})
export class EquipmentSlot {
  readonly assets = inject(GameAssets);
  readonly slot = input.required<string>();
  readonly item = input<Equipment>();
  readonly size = input<'primary' | 'accessory' | 'flask' | 'other'>('primary');
  readonly open = signal(false);
  readonly position = signal({ left: 12, top: 12 });
  readonly rarityClass = computed(() => `rarity-${(this.item()?.rarity || 'normal').toLowerCase()}`);
  readonly base = computed(() => this.item()?.base || this.assets.baseName(this.item()?.name || ''));

  show(event: Event): void {
    if (!this.item()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
    const height = Math.min(330, window.innerHeight - 24);
    const top = rect.bottom + 8 + height <= window.innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - height - 8);
    this.position.set({ left, top });
    this.open.set(true);
  }
  hide(): void { this.open.set(false); }
}
