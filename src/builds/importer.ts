import { inflateRawSync, inflateSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { Build, RawXmlNode, BuildItem, BuildGem, PassiveTree, CombatConfig, ItemSet, SkillSet, ConfigSet } from './model.js';

export const MAX_COMPRESSED_INPUT = 2_000_000;
export const MAX_XML_INPUT = 12_000_000;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: false,
  parseTagValue: false,
  cdataPropName: '__cdata',
});

const asArray = (value: any): any[] => value == null ? [] : Array.isArray(value) ? value : [value];
const attribute = (value: any, name: string): string | undefined => value?.[`@_${name}`];

function toRawNode(name: string, value: any): RawXmlNode {
  if (value === null || typeof value !== 'object') {
    return { name, attributes: {}, children: [], text: value == null ? undefined : String(value) };
  }
  const attributes: Record<string, string> = {};
  const children: RawXmlNode[] = [];
  let text: string | undefined;
  for (const [key, childValue] of Object.entries(value)) {
    if (key.startsWith('@_')) attributes[key.slice(2)] = String(childValue);
    else if (key === '#text' || key === '__cdata') text = String(childValue);
    else for (const child of asArray(childValue)) children.push(toRawNode(key, child));
  }
  return { name, attributes, children, text };
}

function decodePobCode(code: string): string {
  if (code.length > MAX_COMPRESSED_INPUT) throw new Error('Input exceeds compressed size limit');
  const normalized = code.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  let compressed: Buffer;
  try {
    compressed = Buffer.from(normalized, 'base64');
    if (!compressed.length) throw new Error('empty');
  } catch {
    throw new Error('Invalid Base64 PoB code');
  }
  for (const inflate of [inflateRawSync, inflateSync]) {
    try {
      const xml = inflate(compressed, { maxOutputLength: MAX_XML_INPUT + 1 }).toString('utf8');
      if (Buffer.byteLength(xml) > MAX_XML_INPUT) throw new Error('Decompressed XML exceeds size limit');
      return xml;
    } catch (error) {
      if (error instanceof Error && error.message.includes('exceeds size limit')) throw error;
    }
  }
  throw new Error('Invalid compressed PoB code');
}

function parseItemText(text: string) {
  const lines = text.replace(/&apos;/g, "'").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return {
    all: lines,
    prefixes: [],
    suffixes: [],
    implicits: [],
    enchantments: [],
  };
}

function makeItem(value: any, slot = ''): BuildItem {
  const text = String(value?.['#text'] ?? '');
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const sockets = lines.find(line => line.startsWith('Sockets:'))?.slice(8).trim();
  return {
    id: attribute(value, 'id'),
    slot,
    name: lines[1] ?? lines[0],
    baseName: lines[2],
    sockets: sockets ? sockets.split(/\s+/).filter(Boolean) : [],
    raw: toRawNode('Item', value),
    mods: parseItemText(text),
  };
}

function parseMasteries(value: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of value?.matchAll(/{(\d+),(\d+)}/g) ?? []) result[match[1]] = match[2];
  return result;
}

function makePassiveSpec(value: any, index: number, build: any): PassiveTree {
  const sockets: Record<string, string> = {};
  for (const socket of asArray(value?.Sockets?.Socket)) {
    const nodeId = attribute(socket, 'nodeId');
    const itemId = attribute(socket, 'itemId');
    if (nodeId && itemId && itemId !== '0') sockets[nodeId] = itemId;
  }
  return {
    id: String(index),
    name: attribute(value, 'title') ?? `Spec ${index}`,
    className: attribute(build, 'className'),
    ascendancy: attribute(build, 'ascendClassName'),
    nodes: String(attribute(value, 'nodes') ?? '').split(',').filter(Boolean),
    masteries: parseMasteries(attribute(value, 'masteryEffects')),
    sockets,
    raw: toRawNode('Spec', value),
  };
}

export function importBuild(input: string, source: 'pob-code' | 'xml' = 'xml'): Build {
  const xml = source === 'pob-code' ? decodePobCode(input) : input;
  if (Buffer.byteLength(xml) > MAX_XML_INPUT) throw new Error('XML exceeds size limit');
  const validation = XMLValidator.validate(xml);
  if (validation !== true) throw new Error(`Malformed XML: ${typeof validation === 'object' ? validation.err.msg : 'invalid document'}`);
  let document: any;
  try { document = parser.parse(xml); } catch { throw new Error('Malformed XML'); }
  const root = document?.PathOfBuilding;
  if (!root) throw new Error('Expected PathOfBuilding root');

  const buildSection = asArray(root.Build)[0] ?? {};
  const itemsSection = asArray(root.Items)[0] ?? {};
  const itemCatalog = asArray(itemsSection.Item).map(item => makeItem(item));
  const byItemId = new Map(itemCatalog.map(item => [item.id, item]));
  const itemSets: ItemSet[] = asArray(itemsSection.ItemSet).map(set => ({
    id: String(attribute(set, 'id') ?? ''), name: attribute(set, 'title'),
    items: asArray(set.Slot).map(slot => String(attribute(slot, 'itemId') ?? '')),
    raw: toRawNode('ItemSet', set),
  }));
  const activeItemSet = String(attribute(itemsSection, 'activeItemSet') ?? itemSets[0]?.id ?? '');

  const skillsSection = asArray(root.Skills)[0] ?? {};
  const skillSets: SkillSet[] = asArray(skillsSection.SkillSet).map(set => ({
    id: String(attribute(set, 'id') ?? ''), name: attribute(set, 'title'),
    skills: asArray(set.Skill).flatMap(group => asArray(group.Gem).map(gem => String(attribute(gem, 'gemId') ?? attribute(gem, 'skillId') ?? ''))),
    raw: toRawNode('SkillSet', set),
  }));
  const activeSkillSet = String(attribute(skillsSection, 'activeSkillSet') ?? skillSets[0]?.id ?? '');

  const configSection = asArray(root.Config)[0] ?? {};
  const configSets: ConfigSet[] = asArray(configSection.ConfigSet).map(set => ({
    id: String(attribute(set, 'id') ?? ''), name: attribute(set, 'title'),
    configs: [...asArray(set.Input), ...asArray(set.Placeholder)].map(input => String(attribute(input, 'name') ?? '')),
    raw: toRawNode('ConfigSet', set),
  }));
  const activeConfigSet = String(attribute(configSection, 'activeConfigSet') ?? configSets[0]?.id ?? '');
  const configs: CombatConfig[] = asArray(configSection.ConfigSet).map(set => ({
    id: String(attribute(set, 'id') ?? ''), name: attribute(set, 'title'),
    values: Object.fromEntries([...asArray(set.Input), ...asArray(set.Placeholder)].map(input => [String(attribute(input, 'name') ?? ''), String(attribute(input, 'string') ?? attribute(input, 'number') ?? attribute(input, 'boolean') ?? '')])),
    raw: toRawNode('ConfigSet', set),
  }));

  const treeSections = asArray(root.Tree);
  const treeSection = treeSections[0] ?? {};
  const specs = asArray(treeSection.Spec).map((spec, index) => makePassiveSpec(spec, index + 1, buildSection));
  const activeSpec = Number(attribute(treeSection, 'activeSpec')) || 1;
  const passiveTree = specs[activeSpec - 1] ?? specs[0] ?? makePassiveSpec({}, 1, buildSection);

  const activeItemSetData = itemSets.find(set => set.id === activeItemSet) ?? itemSets[0];
  const activeItemSlots = activeItemSetData ? asArray(itemsSection.ItemSet).find(set => String(attribute(set, 'id')) === activeItemSet)?.Slot : [];
  const items = (activeItemSetData?.items ?? []).map((itemId, index) => {
    const item = byItemId.get(itemId);
    if (!item || itemId === '0') return undefined;
    return { ...item, slot: String(attribute(asArray(activeItemSlots)[index], 'name') ?? `slot-${index}`) };
  }).filter((item): item is BuildItem => Boolean(item));

  const activeSkillSetData = asArray(skillsSection.SkillSet).find(set => String(attribute(set, 'id')) === activeSkillSet);
  const gems: BuildGem[] = [];
  for (const group of asArray(activeSkillSetData?.Skill)) for (const gem of asArray(group.Gem)) gems.push({
    id: attribute(gem, 'gemId'), skillId: attribute(gem, 'skillId'), name: attribute(gem, 'nameSpec'),
    level: Number(attribute(gem, 'level')) || undefined, quality: Number(attribute(gem, 'quality')) || undefined,
    enabled: attribute(gem, 'enabled') !== 'false', links: [String(attribute(group, 'slot') ?? ''), String(attribute(group, 'label') ?? '')], raw: toRawNode('Gem', gem),
  });

  return {
    id: randomUUID(), source, rawXml: xml, version: attribute(root, 'version') ?? attribute(buildSection, 'targetVersion'),
    className: attribute(buildSection, 'className'), ascendancy: attribute(buildSection, 'ascendClassName'), level: Number(attribute(buildSection, 'level')) || undefined,
    itemCatalog, items, jewels: items.filter(item => /jewel/i.test(item.slot)), flasks: items.filter(item => /flask/i.test(item.slot)), gems,
    passiveTree, passiveTreeSpecs: specs, configs, itemSets, skillSets, configSets,
    selection: { itemSet: activeItemSet, skillSet: activeSkillSet, passiveTree: String(activeSpec), config: activeConfigSet, configSet: activeConfigSet },
    raw: toRawNode('PathOfBuilding', root), warnings: [],
  };
}
