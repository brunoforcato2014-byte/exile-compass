import { describe, expect, it } from 'vitest';
import { equipmentFor, fixedEquipmentFor, fixedFlasksFor, gemGroupsFor, groupRole } from './game-identity';
import { Build } from './models';

const node = (name: string, attributes: Record<string, string> = {}, children: any[] = [], text?: string) => ({ name, attributes, children, text });
const build: Build = {
  id: 'a', raw: node('PathOfBuilding', {}, [node('Build', { mainSocketGroup: '1' })]), itemCatalog: [
    { id: '1', name: 'First', raw: node('Item', {}, [], 'Rarity: UNIQUE\nFirst\nBase\nAdds 1 to 2 Fire Damage') },
    { id: '2', name: 'Second', raw: node('Item', {}, [], 'Rarity: RARE\nSecond\nBase\n+20 to maximum Life') },
  ],
  itemSets: [
    { id: '1', raw: node('ItemSet', {}, [node('Slot', { name: 'Helmet', itemId: '1' })]) },
    { id: '2', raw: node('ItemSet', {}, [node('Slot', { name: 'Helmet', itemId: '2' })]) },
  ],
  skillSets: [
    { id: '1', raw: node('SkillSet', {}, [node('Skill', { slot: 'Body Armour' }, [node('Gem', { nameSpec: 'Cyclone', gemId: 'SkillGemCyclone', level: '20' }), node('Gem', { nameSpec: 'Brutality', gemId: 'SupportGemBrutality', enabled: 'false' })])]) },
    { id: '2', raw: node('SkillSet', {}, [node('Skill', { slot: 'Boots' }, [node('Gem', { nameSpec: 'Leap Slam', gemId: 'SkillGemLeapSlam' })])]) },
  ],
};

describe('confirmed visual data', () => {
  it('uses the selected item set and real modifiers', () => {
    expect(equipmentFor(build, { itemSet: '2' })[0]).toMatchObject({ slot: 'Helmet', name: 'Second', rarity: 'RARE', modifiers: ['+20 to maximum Life'] });
  });
  it('preserves gem links, kinds, and disabled state from the selected set', () => {
    expect(gemGroupsFor(build, { skillSet: '1' })[0]).toMatchObject({ slot: 'Body Armour', main: true, gems: [{ name: 'Cyclone', kind: 'skill', level: '20', main: true }, { name: 'Brutality', kind: 'support', enabled: false, main: false }] });
    expect(gemGroupsFor(build, { skillSet: '2' })[0].slot).toBe('Boots');
  });
  it('does not treat the base name as a modifier for normal items', () => {
    const normal: Build = { ...build, itemCatalog: [{ id: '1', raw: node('Item', {}, [], 'Rarity: NORMAL\nCopper Sword\nAdds 1 to 2 Physical Damage') }] };
    expect(equipmentFor(normal, { itemSet: '1' })[0]).toMatchObject({ name: 'Copper Sword', base: 'Copper Sword', modifiers: ['Adds 1 to 2 Physical Damage'] });
  });
  it('extracts a flask base when PoB omits a separate base line', () => {
    const flask: Build = { ...build, itemCatalog: [{ id: '1', raw: node('Item', {}, [], 'Rarity: MAGIC\nAlchemist\'s Granite Flask of the Rainbow\nUnique ID: abc\nAdds 10 Armour') }] };
    expect(equipmentFor(flask, { itemSet: '1' })[0]).toMatchObject({ base: 'Granite Flask', modifiers: ['Adds 10 Armour'] });
  });
  it('keeps every fixed loadout slot visible when the selected variant has empty slots', () => {
    const slots = fixedEquipmentFor(build, { itemSet: '1' });
    expect(slots).toHaveLength(10);
    expect(slots.find(entry => entry.slot === 'Helmet')?.item?.name).toBe('First');
    expect(slots.find(entry => entry.slot === 'Ring 2')?.item).toBeUndefined();
    expect(fixedFlasksFor(build, { itemSet: '1' }).map(entry => entry.slot)).toEqual(['Flask 1', 'Flask 2', 'Flask 3', 'Flask 4', 'Flask 5']);
  });
  it('marks aura groups from gem names while keeping utility and main groups distinct', () => {
    expect(groupRole(gemGroupsFor(build, { skillSet: '1' })[0])).toBe('main');
    expect(groupRole({ slot: 'Boots', enabled: true, main: false, gems: [{ name: 'Purity of Elements', kind: 'skill', enabled: true, main: false }] })).toBe('aura');
    expect(groupRole({ slot: 'Gloves', enabled: true, main: false, gems: [{ name: 'Leap Slam', kind: 'skill', enabled: true, main: false }] })).toBe('utility');
  });
  it('selects the main active gem when supports precede it in the XML', () => {
    const withSupportFirst: Build = { ...build, skillSets: [{ id: '1', raw: node('SkillSet', {}, [node('Skill', { slot: 'Weapon 1', mainActiveSkill: '2' }, [node('Gem', { nameSpec: 'Shockwave', gemId: 'SupportGemShockwave' }), node('Gem', { nameSpec: 'Brutality', gemId: 'SupportGemBrutality' }), node('Gem', { nameSpec: 'Cyclone of Tumult', gemId: 'SkillGemCyclone' })])]) }] };
    const group = gemGroupsFor(withSupportFirst, { skillSet: '1' })[0];
    expect(group.gems.find(gem => gem.main)?.name).toBe('Cyclone of Tumult');
  });
});
