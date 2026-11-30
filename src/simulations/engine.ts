import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { importBuild } from '../builds/importer.js';
import { resolveBuildVariant } from '../builds/variants.js';
import { compareBuilds } from '../builds/compare.js';
import { runCalculation, type EngineOptions } from '../engine/runner.js';
import type { Build, BuildVariantSelection } from '../builds/model.js';

export type SimulationOperation =
  | { type: 'replaceItem'; slot: string; itemText?: string; itemId?: string }
  | { type: 'removeItem'; slot: string }
  | { type: 'replaceGem'; skillId?: string; gemId?: string; nameSpec?: string; replacement: Record<string, string | number | boolean> }
  | { type: 'changeGemLevel'; skillId?: string; gemId?: string; level: number }
  | { type: 'changeGemQuality'; skillId?: string; gemId?: string; quality: number }
  | { type: 'toggleGem'; skillId?: string; gemId?: string; enabled: boolean }
  | { type: 'allocatePassive'; nodeId: string }
  | { type: 'removePassive'; nodeId: string }
  | { type: 'changeMastery'; nodeId: string; effectId: string }
  | { type: 'socketJewel'; nodeId: string; itemId: string }
  | { type: 'removeJewel'; nodeId: string }
  | { type: 'changeConfig'; name: string; value: string | number | boolean }
  | { type: 'customMods'; value: string };

export interface SimulationRequest { buildId: string; selection?: BuildVariantSelection; operations: SimulationOperation[]; }
export interface SimulationResult {
  originalBuildId: string;
  variant: BuildVariantSelection;
  operations: SimulationOperation[];
  originalMetrics: Record<string, number>;
  simulatedMetrics: Record<string, number>;
  metricDifferences: Array<{ key: string; current?: number; simulated?: number; absolute?: number; percent?: number | null }>;
  structuralChanges: ReturnType<typeof compareBuilds>;
  alerts: string[];
  unmetRequirements: string[];
  xml: string;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: false, parseTagValue: false, parseAttributeValue: false });
const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', format: false, suppressBooleanAttributes: false });
const arr = (value: any): any[] => value == null ? [] : Array.isArray(value) ? value : [value];
const attr = (value: any, key: string): any => value?.[`@_${key}`];
const setAttr = (value: any, key: string, item: any): void => { value[`@_${key}`] = String(item); };
const findItemSlot = (set: any, slot: string) => arr(set?.Slot).find(item => attr(item, 'name') === slot);
const metricDiff = (a: Record<string, number>, b: Record<string, number>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => a[key] !== b[key]).map(key => ({ key, current: a[key], simulated: b[key], absolute: a[key] === undefined || b[key] === undefined ? undefined : b[key] - a[key], percent: a[key] === undefined || b[key] === undefined || a[key] === 0 ? null : ((b[key] - a[key]) / Math.abs(a[key])) * 100 }));

function findGem(root: any, operation: Extract<SimulationOperation, { type: 'replaceGem' | 'changeGemLevel' | 'changeGemQuality' | 'toggleGem' }>) {
  const skills = arr(root.Skills)[0];
  for (const set of arr(skills?.SkillSet)) for (const group of arr(set.Skill)) for (const gem of arr(group.Gem)) {
    if ((operation.skillId && attr(gem, 'skillId') === operation.skillId) || (operation.gemId && attr(gem, 'gemId') === operation.gemId) || ((operation as any).nameSpec && attr(gem, 'nameSpec') === (operation as any).nameSpec)) return gem;
  }
  throw new Error(`Gem not found for ${operation.type}`);
}

export function applySimulationOperations(xml: string, selection: BuildVariantSelection, operations: SimulationOperation[]): { xml: string; customMods: string } {
  const document = parser.parse(xml);
  const root = document.PathOfBuilding;
  const items = arr(root.Items)[0] ?? {};
  const itemSetId = selection.itemSet;
  const itemSet = arr(items.ItemSet).find(set => String(attr(set, 'id')) === itemSetId);
  if (!itemSet) throw new Error(`Item Set not found: ${itemSetId}`);
  let customMods = '';
  for (const operation of operations) {
    if (operation.type === 'replaceItem' || operation.type === 'removeItem') {
      const slot = findItemSlot(itemSet, operation.slot);
      if (!slot) throw new Error(`Equipment slot not found: ${operation.slot}`);
      if (operation.type === 'removeItem') { setAttr(slot, 'itemId', '0'); continue; }
      if (operation.itemId) {
        if (!arr(items.Item).some(item => String(attr(item, 'id')) === operation.itemId)) throw new Error(`Item not found: ${operation.itemId}`);
        setAttr(slot, 'itemId', operation.itemId);
      } else if (operation.itemText) {
        const ids = arr(items.Item).map(item => Number(attr(item, 'id')) || 0);
        const newId = String(Math.max(0, ...ids) + 1);
        arr(items.Item).push({ '@_id': newId, '#text': operation.itemText });
        setAttr(slot, 'itemId', newId);
      } else throw new Error('replaceItem requires itemId or itemText');
    } else if (operation.type === 'replaceGem') {
      const gem = findGem(root, operation);
      for (const [key, value] of Object.entries(operation.replacement)) setAttr(gem, key, value);
    } else if (operation.type === 'changeGemLevel' || operation.type === 'changeGemQuality' || operation.type === 'toggleGem') {
      const gem = findGem(root, operation);
      if (operation.type === 'changeGemLevel') setAttr(gem, 'level', operation.level);
      if (operation.type === 'changeGemQuality') setAttr(gem, 'quality', operation.quality);
      if (operation.type === 'toggleGem') setAttr(gem, 'enabled', operation.enabled);
    } else if (operation.type === 'allocatePassive' || operation.type === 'removePassive' || operation.type === 'changeMastery' || operation.type === 'socketJewel' || operation.type === 'removeJewel') {
      const tree = arr(root.Tree)[0] ?? {};
      const spec = arr(tree.Spec)[(Number(selection.passiveTree ?? 1) || 1) - 1];
      if (!spec) throw new Error(`Passive Tree Spec not found: ${selection.passiveTree}`);
      const nodes = new Set(String(attr(spec, 'nodes') ?? '').split(',').filter(Boolean));
      if (operation.type === 'allocatePassive') nodes.add(operation.nodeId);
      if (operation.type === 'removePassive') nodes.delete(operation.nodeId);
      if (operation.type === 'allocatePassive' || operation.type === 'removePassive') setAttr(spec, 'nodes', [...nodes].join(','));
      if (operation.type === 'changeMastery') { const effects = String(attr(spec, 'masteryEffects') ?? '').replace(new RegExp(`\\{${operation.nodeId},\\d+\\}`), `{${operation.nodeId},${operation.effectId}}`); setAttr(spec, 'masteryEffects', effects); }
      if (operation.type === 'socketJewel') { const sockets = spec.Sockets ?? (spec.Sockets = {}); const socket = arr(sockets.Socket).find(item => attr(item, 'nodeId') === operation.nodeId) ?? {}; setAttr(socket, 'nodeId', operation.nodeId); setAttr(socket, 'itemId', operation.itemId); sockets.Socket = [...arr(sockets.Socket).filter(item => item !== socket), socket]; }
      if (operation.type === 'removeJewel') { if (spec.Sockets) spec.Sockets.Socket = arr(spec.Sockets.Socket).filter(item => attr(item, 'nodeId') !== operation.nodeId); }
    } else if (operation.type === 'changeConfig') {
      const config = arr(root.Config)[0] ?? {};
      const set = arr(config.ConfigSet).find(item => String(attr(item, 'id')) === selection.configSet);
      const input = [...arr(set?.Input), ...arr(set?.Placeholder)].find(item => attr(item, 'name') === operation.name);
      if (!input) throw new Error(`Config value not found: ${operation.name}`);
      delete input['@_string']; delete input['@_number']; delete input['@_boolean'];
      const key = typeof operation.value === 'boolean' ? 'boolean' : typeof operation.value === 'number' ? 'number' : 'string'; setAttr(input, key, operation.value);
    } else if (operation.type === 'customMods') customMods = customMods ? `${customMods}\n${operation.value}` : operation.value;
  }
  return { xml: builder.build(document), customMods };
}

export async function simulateBuild(build: Build, request: Omit<SimulationRequest, 'buildId'>, engine: EngineOptions): Promise<SimulationResult> {
  const variant = resolveBuildVariant(build, request.selection ?? build.selection);
  const applied = applySimulationOperations(variant.xml, variant.selection, request.operations);
  const simulated = importBuild(applied.xml, 'xml');
  const [originalCalculation, simulatedCalculation] = await Promise.all([
    runCalculation({ xml: variant.xml, selections: variant.selection }, engine),
    runCalculation({ xml: applied.xml, selections: variant.selection, customMods: applied.customMods }, engine),
  ]);
  const structuralChanges = compareBuilds(variant.build, simulated);
  return {
    originalBuildId: build.id,
    variant: simulatedCalculation.selection ?? variant.selection,
    operations: request.operations,
    originalMetrics: originalCalculation.metrics,
    simulatedMetrics: simulatedCalculation.metrics,
    metricDifferences: metricDiff(originalCalculation.metrics, simulatedCalculation.metrics),
    structuralChanges,
    alerts: [...variant.build.warnings, ...simulated.warnings],
    unmetRequirements: [],
    xml: applied.xml,
  };
}



