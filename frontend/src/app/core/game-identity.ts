import { Build, VariantSelection } from './models';

type RawNode = { name: string; attributes: Record<string, string>; children: RawNode[]; text?: string };
export type Equipment = { slot: string; name: string; base?: string; rarity: string; modifiers: string[] };
export type GemGroup = { slot: string; label?: string; enabled: boolean; main: boolean; gems: { name: string; id?: string; kind: 'skill' | 'support'; level?: string; quality?: string; enabled: boolean; main: boolean }[] };

const children = (node: RawNode | undefined, name: string) => node?.children?.filter(child => child.name === name) ?? [];
const lines = (value?: string) => (value ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const nonMod = /^(Rarity:|Item Level:|LevelReq:|Quality:|Sockets:|Requirements:|Implicits:|Prefixes:|Suffixes:|Unique ID:|Armour:|Evasion:|Energy Shield:|Ward:|Block:|Physical Damage:|Elemental Damage:|Critical Strike Chance:|Attacks per Second:|Range:|Map Tier:|Radius:|Limited to:|Corrupted$|Mirrored$|Unidentified$|Crafted:|Fractured:|Split$|Item Level|\w+BasePercentile:)/i;

export function equipmentFor(build: Build, selection: VariantSelection): Equipment[] {
  const set = build.itemSets?.find(value => String(value.id) === selection.itemSet);
  const catalog = new Map((build.itemCatalog ?? []).map(item => [String(item.id), item]));
  return children(set?.raw, 'Slot').flatMap(slot => {
    const item = catalog.get(slot.attributes['itemId']);
    if (!item || slot.attributes['itemId'] === '0') return [];
    const text = lines(item.raw?.text);
    const rarity = text.find((line: string) => line.startsWith('Rarity:'))?.slice(7).trim().toUpperCase() ?? 'UNKNOWN';
    const name = item.name || text[1] || text[0] || 'Unnamed item';
    const candidate = item.baseName || text[2];
    const flaskBase = name.match(/\b(?:[A-Z][a-z]+ (?:Life |Mana |Hybrid )?Flask)\b/)?.[0];
    const base = rarity === 'NORMAL' ? name : candidate && !nonMod.test(candidate) ? candidate : flaskBase;
    const description = new Set([name, base, text[0]]);
    const modifiers = text.filter((line: string) => !description.has(line) && !nonMod.test(line) && !/^[-]+$/.test(line) && !/^\d+$/.test(line));
    return [{ slot: slot.attributes['name'] || 'Unknown slot', name, base, rarity, modifiers }];
  });
}

export function gemGroupsFor(build: Build, selection: VariantSelection): GemGroup[] {
  const set = build.skillSets?.find(value => String(value.id) === selection.skillSet);
  const mainSocketGroup = build.raw?.children?.find((node: RawNode) => node.name === 'Build')?.attributes?.['mainSocketGroup'];
  return children(set?.raw, 'Skill').map((group, index) => ({
    slot: group.attributes['slot'] || 'Unassigned', label: group.attributes['label'] || undefined,
    enabled: group.attributes['enabled'] !== 'false', main: mainSocketGroup === String(index + 1),
    gems: children(group, 'Gem').map((gem, gemIndex) => ({
      name: gem.attributes['nameSpec'] || gem.attributes['skillId'] || 'Unnamed gem',
      id: gem.attributes['gemId'],
      kind: /SupportGem/i.test(gem.attributes['gemId'] ?? '') || /^Support/.test(gem.attributes['skillId'] ?? '') ? 'support' as const : 'skill' as const,
      level: gem.attributes['level'], quality: gem.attributes['quality'], enabled: gem.attributes['enabled'] !== 'false',
      main: mainSocketGroup === String(index + 1) && Number(group.attributes['mainActiveSkill'] || '1') === gemIndex + 1,
    })),
  })).filter(group => group.gems.length);
}
