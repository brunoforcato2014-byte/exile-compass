import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import type { Build, BuildVariantSelection } from './model.js';
import { importBuild } from './importer.js';

export interface ResolvedBuildVariant {
  build: Build;
  selection: { itemSet: string; skillSet: string; passiveTree: string; configSet: string };
  xml: string;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: false, parseTagValue: false, parseAttributeValue: false });
const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', format: false, suppressBooleanAttributes: false });
const required = (value: string | undefined, label: string): string => { if (!value) throw new Error(`${label} selection is required`); return value; };
const list = (value: any): any[] => value == null ? [] : Array.isArray(value) ? value : [value];

export function resolveBuildVariant(build: Build, selected: BuildVariantSelection): ResolvedBuildVariant {
  const itemSet = required(selected.itemSet ?? build.selection.itemSet, 'itemSet');
  const skillSet = required(selected.skillSet ?? build.selection.skillSet, 'skillSet');
  const passiveTree = selected.passiveTree ?? build.selection.passiveTree ?? '1';
  const configSet = required(selected.configSet ?? selected.config ?? build.selection.configSet ?? build.selection.config, 'configSet');
  if (!build.itemSets.some(set => set.id === itemSet)) throw new Error(`Unknown itemSet: ${itemSet}`);
  if (!build.skillSets.some(set => set.id === skillSet)) throw new Error(`Unknown skillSet: ${skillSet}`);
  if (build.passiveTreeSpecs.length && !build.passiveTreeSpecs.some(spec => spec.id === passiveTree)) throw new Error(`Unknown passiveTree: ${passiveTree}`);
  if (!build.configSets.some(set => set.id === configSet)) throw new Error(`Unknown configSet: ${configSet}`);

  const document = parser.parse(build.rawXml);
  const root = document.PathOfBuilding;
  const items = list(root.Items)[0] ?? {};
  const skills = list(root.Skills)[0] ?? {};
  const config = list(root.Config)[0] ?? {};
  const tree = list(root.Tree)[0] ?? {};
  items['@_activeItemSet'] = itemSet;
  skills['@_activeSkillSet'] = skillSet;
  config['@_activeConfigSet'] = configSet;
  tree['@_activeSpec'] = passiveTree;
  const xml = builder.build(document);
  const resolved = importBuild(xml, 'xml');
  resolved.id = build.id;
  resolved.rawXml = build.rawXml;
  resolved.configs = resolved.configs.filter(config => config.id === configSet);
  return { build: resolved, selection: { itemSet, skillSet, passiveTree, configSet }, xml };
}




