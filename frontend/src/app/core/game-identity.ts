import { Build, VariantSelection } from './models';

type RawNode = { name: string; attributes: Record<string, string>; children: RawNode[]; text?: string };
export type Equipment = { slot: string; name: string; base?: string; rarity: string; modifiers: string[] };
export type GemGroup = { slot: string; label?: string; enabled: boolean; main: boolean; gems: { name: string; id?: string; kind: 'skill' | 'support'; level?: string; quality?: string; enabled: boolean; main: boolean }[] };
export const fixedSlots = ['Weapon 1', 'Helmet', 'Weapon 2', 'Gloves', 'Body Armour', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt'] as const;
export type EquipmentEntry = { slot: string; item?: Equipment };
const auraNames = new Set(['Anger', 'Arctic Armour', 'Blood and Sand', 'Clarity', 'Determination', 'Discipline', 'Flesh and Stone', 'Grace', 'Haste', 'Hatred', 'Herald of Agony', 'Herald of Ash', 'Herald of Ice', 'Herald of Purity', 'Herald of Thunder', 'Malevolence', 'Pride', 'Precision', 'Purity of Elements', 'Purity of Fire', 'Purity of Ice', 'Purity of Lightning', 'Vitality', 'Wrath', 'Zealotry']);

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

export function fixedEquipmentFor(build: Build, selection: VariantSelection): EquipmentEntry[] {
  const equipped = equipmentFor(build, selection);
  return fixedSlots.map(slot => ({ slot, item: equipped.find(item => item.slot === slot) }));
}

export function fixedFlasksFor(build: Build, selection: VariantSelection): EquipmentEntry[] {
  const equipped = equipmentFor(build, selection);
  return Array.from({ length: 5 }, (_, index) => {
    const slot = `Flask ${index + 1}`;
    return { slot, item: equipped.find(item => item.slot === slot) };
  });
}

export function groupRole(group: GemGroup): 'main' | 'aura' | 'linked' | 'utility' {
  if (group.main) return 'main';
  const skills = group.gems.filter(gem => gem.kind === 'skill');
  if (skills.length && skills.filter(gem => auraNames.has(gem.name)).length > skills.length / 2) return 'aura';
  if (group.gems.some(gem => gem.kind === 'support')) return 'linked';
  return 'utility';
}

export function gemGroupsFor(build: Build, selection: VariantSelection): GemGroup[] {
  const set = build.skillSets?.find(value => String(value.id) === selection.skillSet);
  const mainSocketGroup = build.raw?.children?.find((node: RawNode) => node.name === 'Build')?.attributes?.['mainSocketGroup'];
  return children(set?.raw, 'Skill').map((group, index) => {
    const gems = children(group, 'Gem').map(gem => ({
      name: gem.attributes['nameSpec'] || gem.attributes['skillId'] || 'Unnamed gem',
      id: gem.attributes['gemId'],
      kind: /SupportGem/i.test(gem.attributes['gemId'] ?? '') || /^Support/.test(gem.attributes['skillId'] ?? '') ? 'support' as const : 'skill' as const,
      level: gem.attributes['level'], quality: gem.attributes['quality'], enabled: gem.attributes['enabled'] !== 'false',
    }));
    const active = gems.filter(gem => gem.kind === 'skill');
    const selectedIndex = Number(group.attributes['mainActiveSkill'] || '1') - 1;
    const selected = active[selectedIndex] ?? active[0];
    const main = mainSocketGroup === String(index + 1);
    return {
      slot: group.attributes['slot'] || 'Unassigned', label: group.attributes['label'] || undefined,
      enabled: group.attributes['enabled'] !== 'false', main,
      gems: gems.map(gem => ({ ...gem, main: main && gem === selected })),
    };
  }).filter(group => group.gems.length);
}
