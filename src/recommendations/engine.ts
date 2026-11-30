import { createHash } from 'node:crypto';
import { compareBuilds } from '../builds/compare.js';
import { importBuild } from '../builds/importer.js';
import { resolveBuildVariant } from '../builds/variants.js';
import { applySimulationOperations, type SimulationOperation } from '../simulations/engine.js';
import { runCalculation, type EngineOptions } from '../engine/runner.js';
import type { Build, BuildVariantSelection } from '../builds/model.js';

export type RecommendationObjective = 'balanced' | 'damage' | 'defense' | 'costEfficiency';
export interface RecommendationRequest { current: Build; target: Build; currentSelection?: BuildVariantSelection; targetSelection?: BuildVariantSelection; objective?: RecommendationObjective; budget?: number; prices?: Record<string, number>; slots?: string[]; maxCandidates?: number; combat?: Record<string, unknown>; weights?: Partial<Record<'damage'|'defense'|'accuracy'|'resistance'|'block', number>>; onProgress?: (processed:number,total:number)=>void; }
export interface Recommendation { id:string; slot:string; operations:SimulationOperation[]; price?:number; status:'valid'|'conditional'|'invalid'; score:number; justification:string; requirements:string[]; incompatibilities:string[]; dependencies:string[]; baseline:Record<string,number>; metrics:Record<string,number>; differences:Array<{key:string; absolute?:number; percent?:number|null}>; variant:BuildVariantSelection; }
export interface RecommendationResult { baseline:Record<string,number>; targetMetrics:Record<string,number>; recommendations:Recommendation[]; unpricedRecommendations:Recommendation[]; candidateCount:number; processedCandidates:number; baselineCalculations:number; cacheHits:number; engineVersion:string|null; elapsedMs:number; warnings:string[]; }

const metric = (m:Record<string,number>, key:string) => typeof m[key] === 'number' && Number.isFinite(m[key]) ? m[key] : undefined;
const slots = ['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Belt','Ring 1','Ring 2','Amulet','Flask 1','Flask 2','Flask 3','Flask 4','Flask 5'];
const hash = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function scoreRecommendation(before:Record<string,number>, after:Record<string,number>, objective:RecommendationObjective, weights:RecommendationRequest['weights'] = {}, price?:number): number {
  const delta = (key:string) => { const a=metric(before,key), b=metric(after,key); return a === undefined || b === undefined ? undefined : b-a; };
  const normalized = (key:string) => { const a=metric(before,key), b=metric(after,key); return a === undefined || b === undefined ? undefined : (b-a)/Math.max(Math.abs(a), 1); };
  const damage = normalized('CombinedDPS') ?? 0;
  const defense = normalized('TotalEHP') ?? 0;
  const life = normalized('Life') ?? 0;
  const resistance = ['FireResist','ColdResist','LightningResist','ChaosResist'].map(delta).filter((x): x is number => x !== undefined).reduce((sum,x)=>sum+x/100,0);
  const block = (delta('EffectiveBlockChance') ?? 0)/100;
  const accuracy = (delta('HitChance') ?? 0)/100;
  const w = { damage: weights.damage ?? 1, defense: weights.defense ?? 1, accuracy: weights.accuracy ?? .2, resistance: weights.resistance ?? .5, block: weights.block ?? .3 };
  if (objective === 'damage') return damage + accuracy * w.accuracy;
  if (objective === 'defense') return defense + life * .5 + resistance * w.resistance + block * w.block;
  if (objective === 'costEfficiency') return price && price > 0 ? (damage * w.damage + defense * w.defense + resistance * w.resistance) / price : 0;
  return damage * w.damage + defense * w.defense + life * .5 + resistance * w.resistance + block * w.block;
}
function difference(before:Record<string,number>, after:Record<string,number>) { return [...new Set([...Object.keys(before),...Object.keys(after)])].filter(key => before[key] !== after[key]).map(key => ({ key, absolute: before[key] === undefined || after[key] === undefined ? undefined : after[key] - before[key], percent: before[key] === undefined || after[key] === undefined || before[key] === 0 ? null : ((after[key]-before[key])/Math.abs(before[key]))*100 })); }

export async function recommendEquipment(request: RecommendationRequest, engine: EngineOptions): Promise<RecommendationResult> {
  const started = Date.now();
  const objective = request.objective ?? 'balanced';
  if (!['balanced','damage','defense','costEfficiency'].includes(objective)) throw new Error('Invalid recommendation objective');
  if (request.budget !== undefined && (!Number.isFinite(request.budget) || request.budget < 0)) throw new Error('Budget must be a non-negative number');
  if (request.maxCandidates !== undefined && (!Number.isInteger(request.maxCandidates) || request.maxCandidates < 1 || request.maxCandidates > 100)) throw new Error('maxCandidates must be an integer between 1 and 100');
  for (const [slot, price] of Object.entries(request.prices ?? {})) if (!Number.isFinite(price) || price < 0 || !slots.includes(slot)) throw new Error(`Invalid price for ${slot}`);
  for (const value of Object.values(request.weights ?? {})) if (!Number.isFinite(value) || value < 0) throw new Error('Weights must be non-negative numbers');
  const currentVariant = resolveBuildVariant(request.current, request.currentSelection ?? request.current.selection);
  const targetVariant = resolveBuildVariant(request.target, request.targetSelection ?? request.target.selection);
  const baseline = await runCalculation({ xml: currentVariant.xml, selections: currentVariant.selection, combat: request.combat }, engine);
  const targetCalculation = await runCalculation({ xml: targetVariant.xml, selections: targetVariant.selection, combat: request.combat }, engine);
  const candidates = targetVariant.build.items.filter(item => slots.includes(item.slot) && (!request.slots || request.slots.includes(item.slot))).filter(targetItem => currentVariant.build.items.find(item => item.slot === targetItem.slot)?.raw.text !== targetItem.raw.text).slice(0, request.maxCandidates ?? 20);
  const cache = new Map<string, Record<string,number>>(); let cacheHits = 0;
  const recommendations: Recommendation[] = []; let processedCandidates = 0;
  for (const targetItem of candidates) {
    const price = request.prices?.[targetItem.slot];
    const id = hash({ slot: targetItem.slot, item: targetItem.raw.text });
    if (price !== undefined && request.budget !== undefined && price > request.budget) continue;
    const operation: SimulationOperation = { type:'replaceItem', slot:targetItem.slot, itemText:targetItem.raw.text ?? '' };
    const applied = applySimulationOperations(currentVariant.xml, currentVariant.selection, [operation]);
    const key = hash({ xml: applied.xml, combat: request.combat, version: currentVariant.build.version });
    let metrics = cache.get(key);
    try { if (metrics) cacheHits++; else { const result = await runCalculation({ xml: applied.xml, selections: currentVariant.selection, combat: request.combat }, engine); metrics = result.metrics; cache.set(key, metrics); } } catch (error) { recommendations.push({ id, slot:targetItem.slot, operations:[operation], price, status:'invalid', score:Number.NEGATIVE_INFINITY, justification:'Falha ao calcular este candidato.', requirements:[], incompatibilities:[error instanceof Error ? error.message : String(error)], dependencies:[], baseline:baseline.metrics, metrics:{}, differences:[], variant:currentVariant.selection }); processedCandidates++; request.onProgress?.(processedCandidates, candidates.length); continue; }
    const structural = compareBuilds(currentVariant.build, importBuild(applied.xml,'xml'));
    const incompatibilities = structural.warnings;
    const requiredMetrics = ['CombinedDPS','TotalEHP','Life','MaximumHitTaken'];
    const unverifiable = requiredMetrics.some(key => metric(baseline.metrics,key) === undefined || metric(metrics!,key) === undefined);
    const status = incompatibilities.length || unverifiable ? 'conditional' : 'valid';
    recommendations.push({ id, slot:targetItem.slot, operations:[operation], price, status, score:scoreRecommendation(baseline.metrics,metrics,objective,request.weights,price), justification:`Substitui ${targetItem.slot} pelo equipamento da variante objetivo; CombinedDPS e defesa foram recalculados pelo PoB.`, requirements:[], incompatibilities, dependencies:[], baseline:baseline.metrics, metrics, differences:difference(baseline.metrics,metrics), variant:currentVariant.selection });
    processedCandidates++;
    request.onProgress?.(processedCandidates, candidates.length);
  }
  recommendations.sort((a,b) => b.score-a.score);
  const unpricedRecommendations = recommendations.filter(r => r.price === undefined);
  const priced = recommendations.filter(r => r.price !== undefined);
  return { baseline:baseline.metrics, targetMetrics:targetCalculation.metrics, recommendations:priced, unpricedRecommendations, candidateCount:candidates.length, processedCandidates, baselineCalculations:1, cacheHits, engineVersion:baseline.engine.version, elapsedMs:Date.now()-started, warnings:[] };
}

