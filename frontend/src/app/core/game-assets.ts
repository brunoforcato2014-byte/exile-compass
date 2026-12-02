import { Injectable, signal } from '@angular/core';

type ArtMap = { bases: Record<string, string>; uniques: Record<string, string> };
type GemColors = Record<string, 'red' | 'green' | 'blue' | 'white'>;
const root = 'game-assets';

@Injectable({ providedIn: 'root' })
export class GameAssets {
  private failed = new Set<string>();
  private art = signal<ArtMap | null>(null);
  private colors = signal<GemColors | null>(null);
  private requested = false;
  private cache = new Map<string, string[]>();

  portrait(className?: string, ascendancy?: string): string[] {
    return [ascendancy, className].filter(Boolean).map(name => `${root}/ascendants/${name!.toLowerCase().replace(/[^a-z]/g, '')}.jpeg`);
  }

  equipment(name: string, base: string | undefined, rarity: string, slot: string): string[] {
    this.ensureManifest();
    const map = this.art();
    const resolvedBase = base || this.baseName(name);
    const key = ['item', name, base, rarity, slot, map ? 'mapped' : 'loading'].join('|');
    return this.memo(key, () => [
      ...(rarity === 'UNIQUE' ? this.cdn(map?.uniques[name]) : []),
      ...this.cdn(map?.bases[resolvedBase || name]),
      this.slot(slot),
    ]);
  }

  baseName(name: string): string | undefined {
    this.ensureManifest();
    const bases = this.art()?.bases;
    if (!bases) return undefined;
    const stem = name.replace(/ of .+$/, '');
    const words = stem.split(' ');
    for (let index = 0; index < words.length; index++) {
      const candidate = words.slice(index).join(' ');
      if (bases[candidate]) return candidate;
    }
    return undefined;
  }

  gem(name: string, id?: string): string[] {
    this.ensureManifest();
    const map = this.art();
    const baseName = name.replace(/ of .+$/, '');
    const key = ['gem', name, id, map ? 'mapped' : 'loading'].join('|');
    return this.memo(key, () => [
      ...this.cdn(map?.bases[name] || map?.bases[`${name} Support`] || map?.bases[baseName] || map?.bases[`${baseName} Support`]),
    ]);
  }

  gemColor(id?: string): string {
    this.ensureManifest();
    return id && this.colors()?.[id] || 'unknown';
  }

  available(urls: string[]): string[] { return urls.filter(url => !this.failed.has(url)); }
  markFailed(url: string): void { this.failed.add(url); }

  private ensureManifest(): void {
    if (this.requested) return;
    this.requested = true;
    void fetch(`${root}/art-map.json`).then(response => response.ok ? response.json() : null).then(map => this.art.set(map)).catch(() => this.art.set(null));
    void fetch(`${root}/gem-colors.json`).then(response => response.ok ? response.json() : null).then(map => this.colors.set(map)).catch(() => this.colors.set(null));
  }

  private cdn(path?: string): string[] {
    return path?.startsWith('Art/') ? [`https://web.poecdn.com/image/${path.replace(/\.webp$/, '.png')}`] : [];
  }
  private memo(key: string, create: () => string[]): string[] {
    if (!this.cache.has(key)) this.cache.set(key, [...new Set(create())]);
    return this.cache.get(key)!;
  }
  private slot(slot: string): string {
    const icon = /flask/i.test(slot) ? 'flask' : /jewel/i.test(slot) ? 'jewel' : /helmet|head/i.test(slot) ? 'helmet' : /body|armour/i.test(slot) ? 'body_armour' : /gloves|arm/i.test(slot) ? 'gloves' : /boots|leg/i.test(slot) ? 'boots' : /belt/i.test(slot) ? 'belt' : /amulet/i.test(slot) ? 'amulet' : /ring/i.test(slot) ? 'ring' : /quiver/i.test(slot) ? 'quiver' : /shield/i.test(slot) ? 'shield' : 'weapon';
    return `${root}/slots/icon_${icon}.png`;
  }
}
